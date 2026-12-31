'use strict'

const cheerio = require('cheerio')
const path = require('path')
const fs = require('fs')
const os = require('os')

const { getBrowserContext, runServer, test } = require('./helpers')
const { getOfficeFormat, isOfficeUrl } = require('../src/office')
const getHTML = require('..')

const CONTENT_TYPE = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  rtf: 'application/rtf',
  epub: 'application/epub+zip'
}

// intentionally excluded: OLE binaries (.doc/.xls/.ppt) and ODF
// spreadsheet/presentation (.ods/.odp) need a headless LibreOffice that Pandoc
// alone can't provide
const UNSUPPORTED = {
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation'
}

const officeFixture = name => fs.readFileSync(path.join(__dirname, 'fixtures', 'office', name))

// --- unit: format detection ---

test('getOfficeFormat resolves by content-type', t => {
  t.is(getOfficeFormat({ contentType: CONTENT_TYPE.docx }), 'docx')
  t.is(getOfficeFormat({ contentType: CONTENT_TYPE.xlsx }), 'xlsx')
  t.is(getOfficeFormat({ contentType: CONTENT_TYPE.pptx }), 'pptx')
  t.is(getOfficeFormat({ contentType: 'application/epub+zip' }), 'epub')
  t.is(getOfficeFormat({ contentType: 'text/html' }), undefined)
})

test('getOfficeFormat falls back to the url extension', t => {
  t.is(getOfficeFormat({ url: 'https://x.com/a.docx' }), 'docx')
  t.is(
    getOfficeFormat({
      contentType: 'application/octet-stream',
      url: 'https://x.com/a.xlsx?v=1'
    }),
    'xlsx'
  )
  t.is(getOfficeFormat({ url: 'https://x.com/page' }), undefined)
  t.is(getOfficeFormat({ url: 'https://example.com' }), undefined)
})

test('an explicit web content-type is not overridden by the url extension', t => {
  // HTML/media served at a .docx vanity URL stays a web page, not an office doc
  t.is(getOfficeFormat({ contentType: 'text/html', url: 'https://x.com/a.docx' }), undefined)
  t.is(getOfficeFormat({ contentType: 'image/png', url: 'https://x.com/a.xlsx' }), undefined)
})

test('a mislabeled binary content-type still resolves by extension', t => {
  // a .docx wrongly served as application/pdf is an office doc, not a PDF
  t.is(
    getOfficeFormat({
      contentType: 'application/pdf',
      url: 'https://x.com/a.docx'
    }),
    'docx'
  )
})

test('getOfficeFormat tries each url candidate in order', t => {
  // extension only on the original url survives a redirect to an extensionless target
  t.is(
    getOfficeFormat({
      contentType: 'application/octet-stream',
      url: ['https://cdn.com/download', 'https://x.com/a.docx']
    }),
    'docx'
  )
})

test('isOfficeUrl matches only office extensions', t => {
  t.true(isOfficeUrl('https://x.com/a.docx'))
  t.true(isOfficeUrl('https://x.com/a.PPTX'))
  t.true(isOfficeUrl('https://x.com/a.epub#chapter'))
  t.false(isOfficeUrl('https://x.com/a.pdf'))
  t.false(isOfficeUrl('https://example.com/'))
})

test('detection tolerates a URL object as input', t => {
  // getHTML may receive a WHATWG URL instance, not a string
  t.is(getOfficeFormat({ url: new URL('https://x.com/a.docx') }), 'docx')
  t.true(isOfficeUrl(new URL('https://x.com/a.pptx')))
  t.false(isOfficeUrl(new URL('https://x.com/page')))
})

test('legacy and unsupported formats are not detected', t => {
  // excluded both by content-type and by extension
  for (const [ext, contentType] of Object.entries(UNSUPPORTED)) {
    t.false(isOfficeUrl(`https://x.com/a.${ext}`), ext)
    t.is(getOfficeFormat({ url: `https://x.com/a.${ext}` }), undefined, ext)
    t.is(
      getOfficeFormat({ contentType, url: `https://x.com/a.${ext}` }),
      undefined,
      `${ext} via content-type`
    )
  }
})

// --- integration: fetch + convert through the pipeline ---

const serveOffice = (t, file, contentType) =>
  runServer(t, (_, res) => {
    res.setHeader('content-type', contentType)
    res.end(officeFixture(file))
  })

const convert = async (t, { file, contentType, opts } = {}) => {
  const baseUrl = await serveOffice(t, file, contentType)
  // keep the office extension on the path so `getMode` routes to fetch
  const targetUrl = `${baseUrl}${file}`
  return getHTML(targetUrl, {
    getBrowserless: () => getBrowserContext(t),
    ...opts
  })
}

test.serial('docx is converted to HTML', async t => {
  const { html, stats } = await convert(t, {
    file: 'sample.docx',
    contentType: CONTENT_TYPE.docx
  })
  const $ = cheerio.load(html)
  t.is(stats.mode, 'fetch')
  t.true($('h1').first().text().includes('Lorem ipsum'))
})

test.serial('xlsx becomes an HTML table', async t => {
  const { html } = await convert(t, {
    file: 'sample.xlsx',
    contentType: CONTENT_TYPE.xlsx
  })
  const $ = cheerio.load(html)
  t.true($('table').length > 0)
  t.true($.text().includes('Dulce'))
})

test.serial('pptx is converted to HTML', async t => {
  const { html } = await convert(t, {
    file: 'sample.pptx',
    contentType: CONTENT_TYPE.pptx
  })
  t.true(cheerio.load(html).text().includes('Slide One'))
})

test.serial('odt is converted to HTML', async t => {
  const { html } = await convert(t, {
    file: 'sample.odt',
    contentType: CONTENT_TYPE.odt
  })
  t.true(cheerio.load(html).text().includes('Lorem ipsum'))
})

test.serial('rtf is converted to HTML', async t => {
  const { html } = await convert(t, {
    file: 'sample.rtf',
    contentType: CONTENT_TYPE.rtf
  })
  t.true(cheerio.load(html).text().includes('Lorem ipsum'))
})

test.serial('epub is converted to HTML', async t => {
  const { html } = await convert(t, {
    file: 'sample.epub',
    contentType: CONTENT_TYPE.epub
  })
  t.true(cheerio.load(html).text().includes('Lorem ipsum'))
})

test.serial('detects format by extension when content-type is generic', async t => {
  const { html, stats } = await convert(t, {
    file: 'sample.docx',
    contentType: 'application/octet-stream'
  })
  t.is(stats.mode, 'fetch')
  t.true(cheerio.load(html).text().includes('Lorem ipsum'))
})

test.serial('extension fallback uses the final url after a redirect', async t => {
  // octet-stream + extension only on the redirected URL: detection must look at
  // res.url, not the original request url
  const base = await runServer(t, (req, res) => {
    if (req.url.endsWith('.docx')) {
      res.setHeader('content-type', 'application/octet-stream')
      return res.end(officeFixture('sample.docx'))
    }
    res.writeHead(302, { location: '/redirected.docx' })
    res.end()
  })

  const { html, stats } = await getHTML(`${base}download`, {
    prerender: false
  })
  t.is(stats.mode, 'fetch')
  t.true(cheerio.load(html).text().includes('Lorem ipsum'))
})

test.serial('extension fallback survives redirect to an extensionless target', async t => {
  // original url has the .docx extension, redirect target is extensionless
  // octet-stream: detection must fall back to the original request url
  const base = await runServer(t, (req, res) => {
    if (req.url.includes('download')) {
      res.setHeader('content-type', 'application/octet-stream')
      return res.end(officeFixture('sample.docx'))
    }
    res.writeHead(302, { location: '/download' })
    res.end()
  })

  const { html, stats } = await getHTML(`${base}sample.docx`, {
    getBrowserless: () => getBrowserContext(t)
  })
  t.is(stats.mode, 'fetch')
  t.true(cheerio.load(html).text().includes('Lorem ipsum'))
})

test.serial('office file mislabeled as application/pdf is converted by pandoc', async t => {
  const { html, stats } = await convert(t, {
    file: 'sample.docx',
    contentType: 'application/pdf'
  })
  t.is(stats.mode, 'fetch')
  t.true(cheerio.load(html).text().includes('Lorem ipsum'))
})

test.serial('detects format by content-type when the url has no extension', async t => {
  const baseUrl = await serveOffice(t, 'sample.docx', CONTENT_TYPE.docx)
  // no extension on the url: fetch mode is forced, content-type drives detection
  const { html } = await getHTML(baseUrl.toString(), { prerender: false })
  t.true(cheerio.load(html).text().includes('Lorem ipsum'))
})

test.serial('falls back when pandoc returns empty output', async t => {
  const { html } = await convert(t, {
    file: 'sample.docx',
    contentType: CONTENT_TYPE.docx,
    opts: {
      pandoc: async () => ''
    }
  })
  t.false(cheerio.load(html).text().includes('Lorem ipsum'))
  t.false(html.includes('name="generator" content="pandoc"'))
  t.true(html.length > 0)
})

test.serial('falls back when pandoc does not support the format', async t => {
  const { html } = await convert(t, {
    file: 'sample.xlsx',
    contentType: CONTENT_TYPE.xlsx,
    opts: {
      pandoc: async format => {
        t.is(format, 'xlsx')
      }
    }
  })
  t.false(html.includes('name="generator" content="pandoc"'))
  t.true(html.length > 0)
})

test.serial('defaultPandoc skips formats the installed pandoc cannot read', async t => {
  // exercises the real `--list-input-formats` probe, which the mock-injection
  // tests above bypass
  const pandoc = getHTML.defaultPandoc()
  if (!pandoc) return t.pass('pandoc not installed in this environment')

  const file = path.join(__dirname, 'fixtures', 'office', 'sample.docx')

  // a supported format is converted
  const html = await pandoc('docx', file)
  t.true(typeof html === 'string' && html.includes('Lorem ipsum'))

  // a format the installed pandoc cannot read (legacy OLE .doc) is skipped,
  // returning undefined instead of empty/garbage output, and never throws
  t.is(await pandoc('doc', file), undefined)
})

test.serial('defaultPandoc probes the binary once', async t => {
  // memoized: repeated calls return the same runner rather than re-spawning
  t.is(getHTML.defaultPandoc(), getHTML.defaultPandoc())
})

for (const [bin, accessor] of [
  ['pandoc', 'getPandocPath'],
  ['mutool', 'getMutoolPath']
]) {
  test.serial(`${accessor} exposes the resolved ${bin} path`, t => {
    let expected
    try {
      expected = require('child_process')
        .execFileSync('which', [bin], { stdio: ['pipe', 'pipe', 'ignore'] })
        .toString()
        .trim()
    } catch (_) {} // binary not installed -> undefined, must match
    t.is(getHTML[accessor](), expected)
  })
}

test.serial('a broken pandoc probe disables conversion instead of throwing', t => {
  // pandoc is on PATH but `--list-input-formats` fails: the probe must swallow
  // it and disable conversion, not throw out of the default-parameter evaluation
  // and break every getHTML call
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pandoc-probe-'))
  fs.writeFileSync(path.join(dir, 'pandoc'), '#!/bin/sh\nexit 1\n', {
    mode: 0o755
  })

  const originalPath = process.env.PATH
  process.env.PATH = dir + path.delimiter + originalPath

  // fresh module so memoizeOne re-probes with the broken pandoc on PATH
  delete require.cache[require.resolve('..')]
  const fresh = require('..')

  try {
    t.is(fresh.defaultPandoc(), undefined)
  } finally {
    process.env.PATH = originalPath
    delete require.cache[require.resolve('..')]
  }
})

const PROBE_CALL = '--sandbox --list-input-formats'

const callLines = log => log.split('\n').filter(Boolean)

const probeCount = log => callLines(log).filter(line => line === PROBE_CALL).length

const fakePandocWithVersion = version => calls =>
  `#!/usr/bin/env node
const fs = require('fs')
const args = process.argv.slice(2)
fs.appendFileSync(${JSON.stringify(calls)}, args.join(' ') + String.fromCharCode(10))
if (args.includes('--list-input-formats')) {
  process.stdout.write('docx\\n')
  process.exit(0)
}
if (args.includes('--version')) {
  process.stdout.write(${JSON.stringify(version)} + String.fromCharCode(10))
  process.exit(0)
}
process.stdout.write('<html><body>converted by fake pandoc</body></html>\\n')
`

const fakePandocScript = fakePandocWithVersion('pandoc 3.6')

const withFakePandoc = async (source, fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pandoc-lazy-'))
  const calls = path.join(dir, 'calls')
  fs.writeFileSync(path.join(dir, 'pandoc'), source(calls), { mode: 0o755 })
  const originalPath = process.env.PATH
  process.env.PATH = `${dir}${path.delimiter}${originalPath}`
  const entry = require.resolve('..')
  delete require.cache[entry]
  try {
    const fresh = require('..')
    const readCalls = () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8') : '')
    await fn(fresh, readCalls)
  } finally {
    process.env.PATH = originalPath
    delete require.cache[entry]
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test.serial('the default pandoc is probed on the first office document, not before', async t => {
  await withFakePandoc(fakePandocScript, async (fresh, readCalls) => {
    const htmlUrl = await runServer(t, (_, res) => {
      res.setHeader('content-type', 'text/html')
      res.end('<html><body>plain page</body></html>')
    })
    const plain = await fresh(htmlUrl.toString(), { prerender: false })
    t.true(plain.html.includes('plain page'))
    t.is(readCalls(), '')

    const baseUrl = await serveOffice(t, 'sample.docx', CONTENT_TYPE.docx)
    const first = fresh(`${baseUrl}sample.docx`, { prerender: false })
    const second = fresh(`${baseUrl}sample.docx`, { prerender: false })
    const [office, again] = await Promise.all([first, second])
    t.true(office.html.includes('converted by fake pandoc'))
    t.true(again.html.includes('converted by fake pandoc'))
    t.is(probeCount(readCalls()), 1)

    const third = await fresh(`${baseUrl}sample.docx`, { prerender: false })
    t.true(third.html.includes('converted by fake pandoc'))
    t.is(probeCount(readCalls()), 1)
    t.true(callLines(readCalls()).every(line => line.startsWith('--sandbox ')))
  })
})

test.serial('the pandoc accessor runs the binary in its sandbox', async t => {
  await withFakePandoc(fakePandocScript, async (fresh, readCalls) => {
    const pandoc = fresh.defaultPandoc()
    await pandoc('docx', path.join(__dirname, 'fixtures', 'office', 'sample.docx'))

    const lines = callLines(readCalls())
    t.is(lines.length, 3)
    t.true(lines.every(line => line.startsWith('--sandbox ')))
  })
})

for (const [version, embeds] of [
  ['pandoc 2.19.2', false],
  ['pandoc 3.5', false],
  ['pandoc 3.6', true],
  ['pandoc 3.6.4', true],
  ['pandoc 3.10.1', true],
  ['pandoc.exe 3.10.1', true],
  ['pandoc 4.0', true],
  ['unknown', false]
]) {
  test.serial(`resources are ${embeds ? '' : 'not '}embedded by \`${version}\``, async t => {
    await withFakePandoc(fakePandocWithVersion(version), async (fresh, readCalls) => {
      const embedded = () =>
        callLines(readCalls())
          .filter(line => line.includes('--from=docx'))
          .map(line => line.includes(' --embed-resources '))

      const baseUrl = await serveOffice(t, 'sample.docx', CONTENT_TYPE.docx)
      await fresh(`${baseUrl}sample.docx`, { prerender: false })
      const pandoc = fresh.defaultPandoc()
      await pandoc('docx', path.join(__dirname, 'fixtures', 'office', 'sample.docx'))

      t.deepEqual(embedded(), [embeds, embeds])
    })
  })
}

test.serial('an explicit pandoc does not probe the default binary', async t => {
  await withFakePandoc(fakePandocScript, async (fresh, readCalls) => {
    const baseUrl = await serveOffice(t, 'sample.docx', CONTENT_TYPE.docx)
    const custom = await fresh(`${baseUrl}sample.docx`, {
      prerender: false,
      pandoc: async () => '<html><body>from caller</body></html>'
    })
    t.true(custom.html.includes('from caller'))
    t.false(custom.html.includes('converted by fake pandoc'))
    t.is(readCalls(), '')

    const disabled = await fresh(`${baseUrl}sample.docx`, {
      prerender: false,
      pandoc: false
    })
    t.false(disabled.html.includes('from caller'))
    t.false(disabled.html.includes('converted by fake pandoc'))
    t.false(cheerio.load(disabled.html).text().includes('Lorem ipsum'))
    t.is(readCalls(), '')
  })
})

test.serial('a broken default pandoc probe leaves the office bytes in place', async t => {
  await withFakePandoc(
    () => '#!/bin/sh\nexit 1\n',
    async fresh => {
      const baseUrl = await serveOffice(t, 'sample.docx', CONTENT_TYPE.docx)
      const { html } = await fresh(`${baseUrl}sample.docx`, { prerender: false })
      t.true(html.length > 0)
      t.false(html.includes('converted by fake pandoc'))
      t.false(cheerio.load(html).text().includes('Lorem ipsum'))
    }
  )
})

test.serial('a missing pandoc does not spawn a probe', async t => {
  const tinyspawnPath = require.resolve('tinyspawn')
  const realSpawn = require(tinyspawnPath)
  let spawns = 0
  require.cache[tinyspawnPath].exports = (...args) => {
    spawns++
    return realSpawn(...args)
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pandoc-missing-'))
  const originalPath = process.env.PATH
  const entry = require.resolve('..')
  process.env.PATH = dir
  delete require.cache[entry]

  try {
    const fresh = require('..')
    const baseUrl = await serveOffice(t, 'sample.docx', CONTENT_TYPE.docx)
    const { html } = await fresh(`${baseUrl}sample.docx`, { prerender: false })
    t.is(spawns, 0)
    t.true(html.length > 0)
    t.false(cheerio.load(html).text().includes('Lorem ipsum'))
  } finally {
    process.env.PATH = originalPath
    require.cache[tinyspawnPath].exports = realSpawn
    delete require.cache[entry]
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test.serial('a pdf-labeled office file uses mutool when pandoc is disabled', async t => {
  let calls = 0
  const baseUrl = await serveOffice(t, 'sample.docx', 'application/pdf')
  const { html } = await getHTML(`${baseUrl}sample.docx`, {
    prerender: false,
    pandoc: false,
    mutool: async () => {
      calls++
      return { stdout: '<html><body>from mutool</body></html>' }
    }
  })
  t.is(calls, 1)
  t.true(html.includes('from mutool'))
})

test.serial('pandoc disabled does not send an office document through mutool', async t => {
  let mutoolCalls = 0
  let temporalFiles = 0
  const baseUrl = await serveOffice(t, 'sample.docx', CONTENT_TYPE.docx)
  const { html } = await getHTML(`${baseUrl}sample.docx`, {
    prerender: false,
    pandoc: false,
    getTemporalFile: () => {
      temporalFiles++
      return { path: path.join(os.tmpdir(), 'html-get-not-pandoc.docx') }
    },
    mutool: async () => {
      mutoolCalls++
      return { stdout: '<html><body>from mutool</body></html>' }
    }
  })
  t.is(mutoolCalls, 0)
  t.is(temporalFiles, 0)
  t.false(html.includes('from mutool'))
  t.false(cheerio.load(html).text().includes('Lorem ipsum'))
})

test.serial('disable if `pandoc` is not installed', async t => {
  const { html } = await convert(t, {
    file: 'sample.docx',
    contentType: CONTENT_TYPE.docx,
    opts: { pandoc: false }
  })
  // without pandoc the binary bytes are never turned into readable HTML
  t.false(cheerio.load(html).text().includes('Lorem ipsum'))
})

test.serial('unsupported office formats pass through without conversion or crashing', async t => {
  // real demo files for legacy (.doc/.xls/.ppt) and ODF sheet/presentation
  // (.ods/.odp): Pandoc can't read them, so they must be left untouched, not
  // fed to pandoc and not throw
  for (const [ext, contentType] of Object.entries(UNSUPPORTED)) {
    const baseUrl = await serveOffice(t, `sample.${ext}`, contentType)
    const { html, stats } = await getHTML(`${baseUrl}sample.${ext}`, {
      prerender: false
    })
    t.is(stats.mode, 'fetch', ext)
    t.is(typeof html, 'string', ext)
    // pandoc's standalone output carries this marker; its absence proves the
    // file was never converted
    t.false(html.includes('name="generator" content="pandoc"'), ext)
  }
})

test.serial('the office file is removed once it is converted', async t => {
  const baseUrl = await serveOffice(t, 'sample.docx', CONTENT_TYPE.docx)
  const filepath = path.join(os.tmpdir(), `html-get-office-${process.pid}.docx`)
  let written
  const { html } = await getHTML(`${baseUrl}sample.docx`, {
    prerender: false,
    getTemporalFile: () => ({ path: filepath }),
    pandoc: async (format, input) => {
      written = fs.existsSync(input)
      return '<html><body>converted</body></html>'
    }
  })
  t.true(html.includes('converted'))
  t.true(written)
  t.false(fs.existsSync(filepath))
})
