'use strict'

const { mkdtemp, readFile, rm, writeFile } = require('fs/promises')
const { execFileSync } = require('child_process')
const { pathToFileURL } = require('url')
const { randomUUID } = require('crypto')
const { crc32 } = require('zlib')
const $ = require('tinyspawn')
const path = require('path')
const os = require('os')

const { runServer, test } = require('./helpers')
const { OFFICE_FORMATS } = require('../src/office')
const getHTML = require('..')

const contentTypeOf = format => OFFICE_FORMATS[format].contentTypes[0]

const FORMAT_PANDOC_CANNOT_WRITE = 'xlsx'

const IMAGE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR42mM4ISJCEmIY1TCqYfhqAABMoPABZ/jG5AAAAABJRU5ErkJggg==',
  'base64'
)

const ZIP_VERSION = 20

const record = (fields, ...tail) => {
  const buffer = Buffer.alloc(fields.reduce((size, [bytes]) => size + bytes, 0))
  fields.reduce((offset, [bytes, value]) => buffer.writeUIntLE(value, offset, bytes), 0)
  return Buffer.concat([buffer, ...tail])
}

const storedZip = files => {
  const entries = []
  const directory = []
  let offset = 0
  for (const [filepath, content] of Object.entries(files)) {
    const name = Buffer.from(filepath)
    const data = Buffer.from(content)
    const description = [
      [2, ZIP_VERSION],
      [2, 0],
      [2, 0],
      [4, 0],
      [4, crc32(data)],
      [4, data.length],
      [4, data.length],
      [2, name.length],
      [2, 0]
    ]
    const entry = record([[4, 0x04034b50], ...description], name, data)
    directory.push(
      record(
        [
          [4, 0x02014b50],
          [2, ZIP_VERSION],
          ...description,
          [2, 0],
          [2, 0],
          [2, 0],
          [4, 0],
          [4, offset]
        ],
        name
      )
    )
    entries.push(entry)
    offset += entry.length
  }
  const central = Buffer.concat(directory)
  const end = record([
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, directory.length],
    [2, directory.length],
    [4, central.length],
    [4, offset],
    [2, 0]
  ])
  return Buffer.concat([...entries, central, end])
}

const CONTAINER_XML =
  '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'

const PACKAGE_OPF =
  '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">book</dc:identifier><dc:title>book</dc:title><dc:language>en</dc:language></metadata><manifest><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/></spine></package>'

const epub = body =>
  storedZip({
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': CONTAINER_XML,
    'content.opf': PACKAGE_OPF,
    'chapter.xhtml': `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>book</title></head><body><p>hello</p>${body}</body></html>`
  })

const temporalDirectory = async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'office-sandbox-'))
  t.teardown(() => rm(dir, { recursive: true, force: true }))
  return dir
}

const documentWithImage = async (t, format) => {
  const dir = await temporalDirectory(t)
  const output = `document.${format}`
  await writeFile(path.join(dir, 'figure.png'), IMAGE)
  await writeFile(path.join(dir, 'document.md'), 'hello\n\n![figure](figure.png)\n')
  await $(getHTML.getPandocPath(), ['document.md', '--standalone', '--output', output], {
    cwd: dir
  })
  return readFile(path.join(dir, output))
}

const convert = async (t, { format, body }) => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', contentTypeOf(format))
    res.end(body)
  })
  const { html } = await getHTML(`${url}document.${format}`, { prerender: false })
  return html
}

const holds = (html, marker) =>
  html.includes(marker) || html.includes(Buffer.from(marker).toString('base64'))

for (const [label, toSource] of [
  ['an absolute path', file => file],
  ['a file URL', file => pathToFileURL(file).href]
]) {
  test(`an EPUB does not embed a local file it names by ${label}`, async t => {
    const marker = `marker${randomUUID().replaceAll('-', '')}`
    const file = path.join(await temporalDirectory(t), 'marker.txt')
    await writeFile(file, marker)
    const source = toSource(file)

    const body = epub(`<iframe src="${source}"></iframe><img src="${source}"/>`)
    const html = await convert(t, { format: 'epub', body })

    t.true(html.includes('hello'))
    t.false(holds(html, marker))
  })
}

test('an EPUB does not embed a URL it names', async t => {
  const marker = `marker${randomUUID().replaceAll('-', '')}`
  const requests = []
  const url = await runServer(t, (req, res) => {
    requests.push(req.url)
    res.end(marker)
  })

  const body = epub(`<iframe src="${url}frame"></iframe><img src="${url}image"/>`)
  const html = await convert(t, { format: 'epub', body })

  t.true(html.includes('hello'))
  t.false(holds(html, marker))
  t.deepEqual(requests, [])
})

const WRITABLE_FORMATS = Object.keys(OFFICE_FORMATS).filter(
  format => format !== FORMAT_PANDOC_CANNOT_WRITE
)

const pandocWords = flag => execFileSync(getHTML.getPandocPath(), [flag]).toString().split(/\s+/)

const [, pandocVersion] = pandocWords('--version')
const sandboxesEmbedding = pandocVersion.localeCompare('3.6', 'en', { numeric: true }) >= 0
const readableFormats = pandocWords('--list-input-formats')

for (const format of WRITABLE_FORMATS) {
  const embedding = sandboxesEmbedding && readableFormats.includes(format) ? test : test.skip

  embedding(`a document in ${format.toUpperCase()} embeds its own images`, async t => {
    const html = await convert(t, { format, body: await documentWithImage(t, format) })

    t.true(html.includes('hello'))
    t.true(html.includes(`data:image/png;base64,${IMAGE.toString('base64')}`))
  })
}
