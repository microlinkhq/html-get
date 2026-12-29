'use strict'

const {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} = require('fs')
const { createServer } = require('http')
const { tmpdir } = require('os')
const { dirname, join, resolve: resolvePath } = require('path')
const { spawn, spawnSync } = require('child_process')
const { default: listen } = require('async-listen')
const test = require('ava').default

const { createPdf, isPdfFile, loadFixtures } = require('./helpers')

const DOWNLOAD_SCRIPT = resolvePath(__dirname, 'fixtures/download.sh')
const COMMAND_TIMEOUT_MS = 15000
const SAMPLE_PDF = createPdf([{ text: 'Sample fixture paper', size: 14 }])
const NON_UTF8_PREFIX = Buffer.from([0xff, 0xfe, 0x80, 0x81])
const HTML_CHALLENGE = Buffer.from(
  '<!DOCTYPE html><html><head><title>NBER: National Bureau of Economic Research</title></head><body>Challenge</body></html>'
)

const PROXY_ENV_KEYS = [
  'http_proxy',
  'https_proxy',
  'all_proxy',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY'
]

const createTempDir = (t, prefix = 'html-get-pdf-') => {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  t.teardown(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const startServer = async (t, handler) => {
  const server = createServer(handler)
  const origin = await listen(server, { host: '127.0.0.1', port: 0 })
  t.teardown(() => new Promise(resolve => server.close(resolve)))
  return origin
}

const reply = (status, body, headers) => (_, res) => {
  res.writeHead(status, headers)
  res.end(body)
}

const forbidden = reply(403)

const stubCommand = (dir, name, body) => {
  writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 })
  return { PATH: `${dir}:${process.env.PATH}` }
}

const readiness = dir => loadFixtures(dir).map(({ ready }) => ready)

const cleanEnv = extra => {
  const env = { ...process.env, NO_PROXY: '127.0.0.1,localhost', ...extra }
  for (const key of PROXY_ENV_KEYS) delete env[key]
  return env
}

const runDownload = (dir, { env, script = DOWNLOAD_SCRIPT, cwd, onSpawn } = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn('sh', [script, dir], {
      cwd,
      detached: true,
      env: cleanEnv(env),
      stdio: ['ignore', 'ignore', 'pipe']
    })

    onSpawn?.(child)

    let stderr = ''
    child.stderr.on('data', chunk => {
      stderr += chunk
    })

    const timer = setTimeout(() => {
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch (_) {}
      reject(new Error(`download.sh timed out after ${COMMAND_TIMEOUT_MS}ms`))
    }, COMMAND_TIMEOUT_MS)

    child.on('error', error => {
      clearTimeout(timer)
      reject(error)
    })

    child.on('close', code => {
      clearTimeout(timer)
      resolve({ code, stderr })
    })
  })

test('isPdfFile accepts real PDFs and rejects HTML, empty, missing, and late magic bytes', t => {
  const dir = createTempDir(t)
  const validPath = join(dir, 'valid.pdf')
  const junkPath = join(dir, 'junk.pdf')
  const nonUtf8Path = join(dir, 'non-utf8.pdf')
  const latePath = join(dir, 'late.pdf')
  const htmlPath = join(dir, 'html.pdf')
  const emptyPath = join(dir, 'empty.pdf')
  const subDir = join(dir, 'subdir')

  writeFileSync(validPath, SAMPLE_PDF)
  writeFileSync(junkPath, Buffer.concat([Buffer.from('\0\0\0'), SAMPLE_PDF]))
  writeFileSync(nonUtf8Path, Buffer.concat([NON_UTF8_PREFIX, SAMPLE_PDF]))
  writeFileSync(latePath, Buffer.concat([Buffer.alloc(1024, 0x20), SAMPLE_PDF]))
  writeFileSync(htmlPath, HTML_CHALLENGE)
  writeFileSync(emptyPath, Buffer.alloc(0))
  mkdirSync(subDir)

  t.true(isPdfFile(validPath))
  t.true(isPdfFile(junkPath))
  t.true(isPdfFile(nonUtf8Path))
  t.false(isPdfFile(latePath))
  t.false(isPdfFile(htmlPath))
  t.false(isPdfFile(emptyPath))
  t.false(isPdfFile(join(dir, 'missing.pdf')))
  t.false(isPdfFile(subDir))
})

test('loadFixtures checks each fixture independently even when 1.pdf is missing or HTML', t => {
  const dir = createTempDir(t)
  t.deepEqual(loadFixtures(dir), [])

  const urls = [
    'https://www.nber.org/system/files/working_papers/w28110/w28110.pdf',
    'https://arxiv.org/pdf/1706.03762v7',
    'https://www.stat.berkeley.edu/~breiman/randomforest2001.pdf'
  ]
  writeFileSync(join(dir, 'urls.txt'), `${urls[0]}\r\n\r\n${urls[1]}\n${urls[2]}\n`)
  writeFileSync(join(dir, '2.pdf'), SAMPLE_PDF)

  t.deepEqual(
    loadFixtures(dir).map(({ url, ready }) => ({ url, ready })),
    [
      { url: urls[0], ready: false },
      { url: urls[1], ready: true },
      { url: urls[2], ready: false }
    ]
  )

  writeFileSync(join(dir, '1.pdf'), HTML_CHALLENGE)
  t.deepEqual(readiness(dir), [false, true, false])
})

test('download.sh saves real PDFs, skips HTML/errors/truncated, cleans stale HTML, and keeps cached PDFs', async t => {
  const html = reply(200, HTML_CHALLENGE, { 'content-type': 'text/html' })
  const pdf = body => reply(200, body, { 'content-type': 'application/pdf' })
  const redirect = path => (req, res) => reply(301, '', { location: `${origin}${path}` })(req, res)
  const truncated = (req, res) => {
    res.writeHead(200, { 'content-length': String(SAMPLE_PDF.length + 500) })
    res.write(SAMPLE_PDF.subarray(0, 16))
    res.destroy()
  }
  const routes = {
    '/challenge.pdf': html,
    '/paper.pdf': pdf(SAMPLE_PDF),
    '/redirect-html.pdf': redirect('landing'),
    '/landing': html,
    '/forbidden.pdf': forbidden,
    '/redirect-pdf.pdf': redirect('paper.pdf'),
    '/non-utf8-pdf.pdf': pdf(Buffer.concat([NON_UTF8_PREFIX, SAMPLE_PDF])),
    '/truncated.pdf': truncated
  }
  const origin = await startServer(t, (req, res) => routes[req.url](req, res))

  const dir = createTempDir(t, 'html-get pdf ')
  const urls = [
    `${origin}challenge.pdf`,
    `${origin}paper.pdf`,
    `${origin}redirect-html.pdf`,
    `${origin}forbidden.pdf`,
    `${origin}redirect-pdf.pdf`,
    `${origin}non-utf8-pdf.pdf`,
    `${origin}forbidden.pdf`,
    `${origin}challenge.pdf`,
    `${origin}truncated.pdf`
  ]
  writeFileSync(join(dir, 'urls.txt'), `${urls[0]}\r\n\r\n${urls.slice(1).join('\r\n')}\r\n`)
  writeFileSync(join(dir, '7.pdf'), HTML_CHALLENGE)
  writeFileSync(join(dir, '8.pdf'), SAMPLE_PDF)

  const { code, stderr } = await runDownload(dir, { env: { LC_ALL: 'en_US.UTF-8' } })

  t.is(code, 0, stderr)
  t.false(existsSync(join(dir, '1.pdf')))
  t.true(isPdfFile(join(dir, '2.pdf')))
  t.false(existsSync(join(dir, '3.pdf')))
  t.false(existsSync(join(dir, '4.pdf')))
  t.true(isPdfFile(join(dir, '5.pdf')))
  t.true(isPdfFile(join(dir, '6.pdf')))
  t.false(existsSync(join(dir, '7.pdf')))
  t.true(isPdfFile(join(dir, '8.pdf')))
  t.false(existsSync(join(dir, '9.pdf')))
  t.deepEqual(readFileSync(join(dir, '8.pdf')), SAMPLE_PDF)
  t.regex(stderr, /keep 8\.pdf \(cached; not a PDF\)/)
  t.notRegex(stderr, /(keep|skip) 2\.pdf/)
  t.regex(stderr, /Ready 4\/9 PDFs \(5 missing\)/)

  t.deepEqual(readiness(dir), [false, true, false, false, true, true, false, true, false])
})

test('download.sh handles empty and missing urls.txt and exits non-zero when all fail', async t => {
  const origin = await startServer(t, (req, res) =>
    (req.url === '/challenge.pdf' ? reply(200, HTML_CHALLENGE) : forbidden)(req, res)
  )

  const absentResult = await runDownload(join(createTempDir(t), 'absent'))
  t.not(absentResult.code, 0)
  t.regex(absentResult.stderr, /^directory not found: .*absent$/m)

  const missingDir = createTempDir(t)
  const missingResult = await runDownload(missingDir)
  t.not(missingResult.code, 0)
  t.regex(missingResult.stderr, /urls\.txt not found/)

  const emptyDir = createTempDir(t)
  writeFileSync(join(emptyDir, 'urls.txt'), '\n\r\n')
  const emptyResult = await runDownload(emptyDir)
  t.is(emptyResult.code, 0, emptyResult.stderr)
  t.regex(emptyResult.stderr, /Ready 0\/0 PDFs \(0 missing\)/)

  const failDir = createTempDir(t)
  writeFileSync(join(failDir, 'urls.txt'), `${origin}challenge.pdf\n${origin}blocked.pdf\n`)
  const failResult = await runDownload(failDir)
  t.not(failResult.code, 0)
  t.false(existsSync(join(failDir, '1.pdf')))
  t.false(existsSync(join(failDir, '2.pdf')))
  t.regex(failResult.stderr, /Ready 0\/2 PDFs \(2 missing\)/)
  t.notRegex(failResult.stderr, /^head:/m)
})

const leftovers = dir => readdirSync(dir).filter(name => name.startsWith('.download.'))

const pdfWithMagicAt = offset => Buffer.concat([Buffer.alloc(offset, 0x20), SAMPLE_PDF])

test('download.sh and loadFixtures agree on the last byte where %PDF may start', async t => {
  const origin = await startServer(t, (req, res) =>
    reply(200, pdfWithMagicAt(req.url === '/last.pdf' ? 1020 : 1021))(req, res)
  )
  const dir = createTempDir(t)
  writeFileSync(join(dir, 'urls.txt'), `${origin}last.pdf\n${origin}late.pdf\n`)

  const { code, stderr } = await runDownload(dir)

  t.is(code, 0, stderr)
  t.deepEqual([existsSync(join(dir, '1.pdf')), existsSync(join(dir, '2.pdf'))], [true, false])
  t.deepEqual(readiness(dir), [true, false])
})

test('download.sh reads urls.txt as loadFixtures does and requests each URL literally', async t => {
  const requested = []
  const origin = await startServer(t, (req, res) => {
    requested.push(req.url)
    reply(200, SAMPLE_PDF)(req, res)
  })
  const dir = createTempDir(t)
  writeFileSync(
    join(dir, 'urls.txt'),
    `\ufeff${origin}bom.pdf\n\f\n\v\n\u00a0\n  ${origin}glob.pdf?v=[1-2]{a,b}  \n${origin}last.pdf`
  )

  const { code, stderr } = await runDownload(dir)

  t.is(code, 0, stderr)
  t.deepEqual(requested.sort(), ['/bom.pdf', '/glob.pdf?v=[1-2]{a,b}', '/last.pdf'])
  t.deepEqual(readiness(dir), [true, true, true])
})

test('download.sh retries a dropped connection and reports why a download failed', async t => {
  let attempts = 0
  const origin = await startServer(t, (req, res) => {
    if (req.url === '/flaky.pdf') {
      if (++attempts === 1) return req.socket.destroy()
      return reply(200, SAMPLE_PDF)(req, res)
    }
    forbidden(req, res)
  })
  const dir = createTempDir(t)
  writeFileSync(join(dir, 'urls.txt'), `${origin}flaky.pdf\n${origin}forbidden.pdf\n`)

  const { code, stderr } = await runDownload(dir)

  t.is(code, 0, stderr)
  t.true(isPdfFile(join(dir, '1.pdf')))
  t.regex(stderr, /^skip 2\.pdf \(download failed; curl: \(22\).*403\): .*forbidden\.pdf$/m)
  t.notRegex(stderr, /^curl:/m)
})

test('download.sh stages downloads beside the fixtures and runs from its own directory', async t => {
  const dir = createTempDir(t)
  let staged
  const origin = await startServer(t, (req, res) => {
    staged = leftovers(dir).length
    reply(200, SAMPLE_PDF)(req, res)
  })
  writeFileSync(join(dir, 'urls.txt'), `${origin}paper.pdf\n`)

  const { code, stderr } = await runDownload(dir, {
    script: 'download.sh',
    cwd: dirname(DOWNLOAD_SCRIPT)
  })

  t.is(code, 0, stderr)
  t.is(staged, 1)
  t.deepEqual(leftovers(dir), [])
})

for (const signal of ['SIGHUP', 'SIGINT', 'SIGTERM']) {
  test(`download.sh removes its staging directory on ${signal}`, async t => {
    const dir = createTempDir(t)
    let child
    let signaled = false
    const origin = await startServer(t, () => {
      signaled = true
      process.kill(-child.pid, signal)
    })
    writeFileSync(join(dir, 'urls.txt'), `${origin}hang.pdf\n`)

    const { code } = await runDownload(dir, {
      onSpawn: spawned => {
        child = spawned
      }
    })

    t.true(signaled)
    t.not(code, 0)
    t.deepEqual(leftovers(dir), [])
  })
}

test('download.sh stops promptly and cleans staging on a PID-only SIGINT', async t => {
  const dir = createTempDir(t)
  let child
  let signaled = false
  const origin = await startServer(t, () => {
    if (!signaled) {
      signaled = true
      process.kill(child.pid, 'SIGINT')
    }
  })
  const urls = Array.from({ length: 6 }, (_, index) => `${origin}hang-${index + 1}.pdf`)
  writeFileSync(join(dir, 'urls.txt'), `${urls.join('\n')}\n`)

  const startedAt = Date.now()
  const { code } = await runDownload(dir, {
    onSpawn: spawned => {
      child = spawned
    }
  })

  t.true(signaled)
  t.is(code, 130)
  t.true(Date.now() - startedAt < 5000)
  t.deepEqual(leftovers(dir), [])
})

const CERTIFICATE_ERROR = [
  'curl: (60) SSL certificate problem: self-signed certificate',
  'More details here: https://curl.se/docs/sslcerts.html',
  '',
  'how to fix it, please visit the web page mentioned above.'
]

for (const [name, printed, reported] of [
  ['the curl error over the advice after it', CERTIFICATE_ERROR, CERTIFICATE_ERROR[0]],
  [
    'the last line when curl prints no error',
    ['loading', 'Segmentation fault'],
    'Segmentation fault'
  ],
  ['the shell error when curl cannot start', ['sh: 1: curl: not found'], 'sh: 1: curl: not found']
]) {
  test(`download.sh reports ${name}`, async t => {
    const dir = createTempDir(t)
    const lines = printed.map(line => `'${line}'`).join(' ')
    const env = stubCommand(dir, 'curl', `printf '%s\\n' ${lines} >&2\nexit 60`)
    writeFileSync(join(dir, 'urls.txt'), 'https://example.com/paper.pdf\n')

    const { stderr } = await runDownload(dir, { env })

    t.true(stderr.includes(`skip 1.pdf (download failed; ${reported}): https://example.com/`))
  })
}

test('a staging directory left by a killed download stays out of git', t => {
  const { status } = spawnSync('git', ['check-ignore', '-q', '.download.abc123/urls'], {
    cwd: dirname(DOWNLOAD_SCRIPT)
  })

  t.is(status, 0)
})

test('download.sh keeps a PDF that another run saves while it discards a stale file', async t => {
  const origin = await startServer(t, forbidden)
  const dir = createTempDir(t)
  const saved = join(dir, 'other-run')
  const env = stubCommand(
    dir,
    'head',
    `/usr/bin/head "$@"\ncase "$4" in */1.pdf) [ ! -f '${saved}' ] || mv '${saved}' "$4" ;; esac`
  )
  writeFileSync(join(dir, 'urls.txt'), `${origin}paper.pdf\n`)
  writeFileSync(join(dir, '1.pdf'), HTML_CHALLENGE)
  writeFileSync(saved, SAMPLE_PDF)

  const { code, stderr } = await runDownload(dir, { env })

  t.is(code, 0, stderr)
  t.deepEqual(readFileSync(join(dir, '1.pdf')), SAMPLE_PDF)
})

test('download.sh leaves a directory named like a fixture alone on failure and success', async t => {
  const origin = await startServer(t, (req, res) =>
    (req.url === '/ok.pdf'
      ? reply(200, SAMPLE_PDF, { 'content-type': 'application/pdf' })
      : forbidden)(req, res)
  )
  const dir = createTempDir(t)
  mkdirSync(join(dir, '1.pdf'))
  writeFileSync(join(dir, '1.pdf', 'notes'), 'keep')
  mkdirSync(join(dir, '2.pdf'))
  writeFileSync(join(dir, '2.pdf', 'notes'), 'keep')
  writeFileSync(join(dir, 'urls.txt'), `${origin}fail.pdf\n${origin}ok.pdf\n`)

  const { code, stderr } = await runDownload(dir)

  t.not(code, 0)
  t.true(existsSync(join(dir, '1.pdf', 'notes')))
  t.false(existsSync(join(dir, '1.pdf', '1.pdf')))
  t.true(existsSync(join(dir, '2.pdf', 'notes')))
  t.false(existsSync(join(dir, '2.pdf', '2.pdf')))
  t.regex(stderr, /skip 2\.pdf \(destination is a directory\)/)
})

const LN_BIN = spawnSync('sh', ['-c', 'command -v ln'], { encoding: 'utf8' }).stdout.trim()

const waitForFile = async filePath => {
  const deadline = Date.now() + 5000
  while (!existsSync(filePath)) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${filePath}`)
    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

test('download.sh recovers an abandoned fixture lock without taking a live worker lock', async t => {
  const origin = await startServer(t, reply(200, SAMPLE_PDF, { 'content-type': 'application/pdf' }))
  const dir = createTempDir(t)
  writeFileSync(join(dir, 'urls.txt'), `${origin}paper.pdf\n`)

  const deadPid = spawnSync('sh', ['-c', 'echo $$'], { encoding: 'utf8' }).stdout.trim()
  writeFileSync(join(dir, '.download.lock.1'), `${deadPid}\n`)

  const recovered = await runDownload(dir)
  t.is(recovered.code, 0, recovered.stderr)
  t.true(isPdfFile(join(dir, '1.pdf')))
  t.false(existsSync(join(dir, '.download.lock.1')))

  rmSync(join(dir, '1.pdf'))
  const liveLock = join(dir, '.download.lock.1')
  const sawAttempt = join(dir, 'saw-lock-attempt')
  const stubDir = createTempDir(t)
  const env = stubCommand(
    stubDir,
    'ln',
    `if '${LN_BIN}' "$@"; then exit 0; fi\ntouch '${sawAttempt}'\nexit 1`
  )
  writeFileSync(liveLock, `${process.pid}\n`)

  const waitPromise = runDownload(dir, { env })
  await waitForFile(sawAttempt)
  await new Promise(resolve => setTimeout(resolve, 200))

  const lockOwnerBeforeRelease = existsSync(liveLock) ? readFileSync(liveLock, 'utf8').trim() : null
  const promotedBeforeRelease = existsSync(join(dir, '1.pdf'))
  rmSync(liveLock, { force: true })

  const waited = await waitPromise
  t.is(lockOwnerBeforeRelease, String(process.pid))
  t.false(promotedBeforeRelease)
  t.is(waited.code, 0, waited.stderr)
  t.true(isPdfFile(join(dir, '1.pdf')))
  t.false(existsSync(liveLock))
})

test('download.sh recovers an abandoned reclaim link without taking a live reclaimer lock', async t => {
  const origin = await startServer(t, reply(200, SAMPLE_PDF, { 'content-type': 'application/pdf' }))
  const dir = createTempDir(t)
  writeFileSync(join(dir, 'urls.txt'), `${origin}paper.pdf\n`)

  const deadPid = spawnSync('sh', ['-c', 'echo $$'], { encoding: 'utf8' }).stdout.trim()
  const deadReclaimer = spawnSync('sh', ['-c', 'echo $$'], { encoding: 'utf8' }).stdout.trim()
  const lockPath = join(dir, '.download.lock.1')
  const reclaimPath = join(dir, `.download.lock.1.reclaim.${deadPid}`)
  writeFileSync(lockPath, `${deadPid}\n`)
  writeFileSync(reclaimPath, `${deadReclaimer}\n`)

  const recovered = await runDownload(dir)
  t.is(recovered.code, 0, recovered.stderr)
  t.true(isPdfFile(join(dir, '1.pdf')))
  t.false(existsSync(lockPath))
  t.false(existsSync(reclaimPath))

  rmSync(join(dir, '1.pdf'))
  const sawReclaimAttempt = join(dir, 'saw-reclaim-attempt')
  const stubDir = createTempDir(t)
  const env = stubCommand(
    stubDir,
    'ln',
    `if '${LN_BIN}' "$@"; then exit 0; fi\ncase "$3" in *.reclaim.*) touch '${sawReclaimAttempt}' ;; esac\nexit 1`
  )
  writeFileSync(lockPath, `${deadPid}\n`)
  writeFileSync(reclaimPath, `${process.pid}\n`)

  const waitPromise = runDownload(dir, { env })
  await waitForFile(sawReclaimAttempt)
  await new Promise(resolve => setTimeout(resolve, 200))

  const reclaimerBeforeRelease = existsSync(reclaimPath)
    ? readFileSync(reclaimPath, 'utf8').trim()
    : null
  const promotedBeforeRelease = existsSync(join(dir, '1.pdf'))
  rmSync(reclaimPath, { force: true })

  const waited = await waitPromise
  t.is(reclaimerBeforeRelease, String(process.pid))
  t.false(promotedBeforeRelease)
  t.is(waited.code, 0, waited.stderr)
  t.true(isPdfFile(join(dir, '1.pdf')))
  t.false(existsSync(lockPath))
  t.false(existsSync(reclaimPath))
})

test('download.sh cleans up its fixture lock if interrupted right after acquisition', async t => {
  const origin = await startServer(t, reply(200, SAMPLE_PDF, { 'content-type': 'application/pdf' }))
  const dir = createTempDir(t)
  const stubDir = createTempDir(t)
  const env = stubCommand(stubDir, 'ln', `'${LN_BIN}' "$@"\nkill -TERM "$PPID"`)
  writeFileSync(join(dir, 'urls.txt'), `${origin}paper.pdf\n`)

  const interrupted = await runDownload(dir, { env })
  t.not(interrupted.code, 0)
  t.false(existsSync(join(dir, '.download.lock.1')))

  const retry = await runDownload(dir)
  t.is(retry.code, 0, retry.stderr)
  t.true(isPdfFile(join(dir, '1.pdf')))
})

test('download.sh worker exits without running curl when stop marker already exists', t => {
  const dir = createTempDir(t)
  const tmpDir = join(dir, '.download.stoptest')
  mkdirSync(tmpDir)
  writeFileSync(join(tmpDir, 'stop'), '')
  const stubDir = createTempDir(t)
  const ranMarker = join(dir, 'curl-ran')
  const env = stubCommand(stubDir, 'curl', `touch '${ranMarker}'\nexit 0`)

  const result = spawnSync(
    'sh',
    [DOWNLOAD_SCRIPT, '--fetch', dir, tmpDir, '1', 'https://example.com/paper.pdf'],
    { env: cleanEnv(env) }
  )

  t.is(result.status, 143)
  t.false(existsSync(ranMarker))
})
