'use strict'

const { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } = require('fs')
const { createServer } = require('http')
const { tmpdir } = require('os')
const { join, resolve: resolvePath } = require('path')
const { spawn } = require('child_process')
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

const cleanEnv = extra => {
  const env = { ...process.env, NO_PROXY: '127.0.0.1,localhost', ...extra }
  for (const key of PROXY_ENV_KEYS) delete env[key]
  return env
}

const runDownload = (dir, { env } = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn('sh', [DOWNLOAD_SCRIPT, dir], {
      detached: true,
      env: cleanEnv(env),
      stdio: ['ignore', 'pipe', 'pipe']
    })

    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => {
      stdout += chunk
    })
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
      resolve({ code, stdout, stderr })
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

  const missingFirst = loadFixtures(dir)
  t.deepEqual(
    missingFirst.map(({ url, ready }) => ({ url, ready })),
    [
      { url: urls[0], ready: false },
      { url: urls[1], ready: true },
      { url: urls[2], ready: false }
    ]
  )

  writeFileSync(join(dir, '1.pdf'), HTML_CHALLENGE)
  const htmlFirst = loadFixtures(dir)
  t.deepEqual(
    htmlFirst.map(({ url, ready }) => ({ url, ready })),
    [
      { url: urls[0], ready: false },
      { url: urls[1], ready: true },
      { url: urls[2], ready: false }
    ]
  )
})

test('download.sh saves real PDFs, skips HTML/errors/truncated, cleans stale HTML, and keeps cached PDFs', async t => {
  const origin = await startServer(t, (req, res) => {
    if (req.url === '/challenge.pdf') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(HTML_CHALLENGE)
      return
    }
    if (req.url === '/paper.pdf') {
      res.writeHead(200, { 'content-type': 'application/pdf' })
      res.end(SAMPLE_PDF)
      return
    }
    if (req.url === '/redirect-html.pdf') {
      res.writeHead(301, { location: `${origin}landing` })
      res.end()
      return
    }
    if (req.url === '/landing') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(HTML_CHALLENGE)
      return
    }
    if (req.url === '/forbidden.pdf') {
      res.writeHead(403, { 'content-type': 'text/html' })
      res.end('Forbidden')
      return
    }
    if (req.url === '/redirect-pdf.pdf') {
      res.writeHead(301, { location: `${origin}paper.pdf` })
      res.end()
      return
    }
    if (req.url === '/non-utf8-pdf.pdf') {
      res.writeHead(200, { 'content-type': 'application/pdf' })
      res.end(Buffer.concat([NON_UTF8_PREFIX, SAMPLE_PDF]))
      return
    }
    if (req.url === '/truncated.pdf') {
      res.writeHead(200, {
        'content-type': 'application/pdf',
        'content-length': String(SAMPLE_PDF.length + 500)
      })
      res.write(SAMPLE_PDF.subarray(0, 16))
      res.destroy()
      return
    }
    res.writeHead(404)
    res.end('Not found')
  })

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
  t.regex(stderr, /Ready 4\/9 PDFs \(5 missing\)/)

  t.deepEqual(
    loadFixtures(dir).map(({ ready }) => ready),
    [false, true, false, false, true, true, false, true, false]
  )
})

test('download.sh handles empty and missing urls.txt and exits non-zero when all fail', async t => {
  const origin = await startServer(t, (req, res) => {
    if (req.url === '/challenge.pdf') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(HTML_CHALLENGE)
      return
    }
    res.writeHead(403)
    res.end('Forbidden')
  })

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
})
