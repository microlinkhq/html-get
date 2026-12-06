'use strict'

const { createGzip, gzipSync } = require('zlib')
const { runServer, test } = require('./helpers')

const getHTML = require('../src')

const MB = 1024 * 1024
const MAX_BODY_SIZE = 4 * MB
const FILE_SIZE = 300 * MB
const CHUNK = Buffer.alloc(64 * 1024, 'm')
const SOCKET_SLACK = 16 * MB

const streamFile = (res, size, sent) => {
  let written = 0
  const writeMore = () => {
    while (written < size) {
      written += CHUNK.length
      sent.bytes = written
      if (!res.write(CHUNK)) return res.once('drain', writeMore)
    }
    res.end()
  }
  res.on('close', () => res.removeAllListeners('drain'))
  writeMore()
}

const runFileServer = (t, { contentType, size = FILE_SIZE, withLength = true }) => {
  const sent = { bytes: 0 }
  const url = runServer(t, (_, res) => {
    res.setHeader('content-type', contentType)
    if (withLength) res.setHeader('content-length', size)
    streamFile(res, size, sent)
  })
  return { url, sent }
}

const fetchWithLimit = (url, opts) =>
  getHTML(String(url), { prerender: false, maxBodySize: MAX_BODY_SIZE, ...opts })

test('a file whose content-length is over the limit is not read', async t => {
  const { url, sent } = runFileServer(t, { contentType: 'video/mp4' })

  const { headers, statusCode, url: answeredUrl, stats } = await fetchWithLimit(await url)

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 200)
  t.is(headers['content-type'], 'video/mp4')
  t.is(Number(headers['content-length']), FILE_SIZE)
  t.is(answeredUrl, String(await url))
  t.true(sent.bytes < SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
})

test('a file without content-length stops once the body passes the limit', async t => {
  const { url, sent } = runFileServer(t, { contentType: 'video/mp4', withLength: false })

  const { headers, statusCode } = await fetchWithLimit(await url)

  t.is(statusCode, 200)
  t.is(headers['content-type'], 'video/mp4')
  t.true(sent.bytes < MAX_BODY_SIZE + SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
})

test('the limit counts decoded bytes, so a compressed page cannot pass it', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.setHeader('content-encoding', 'gzip')
    const gzip = createGzip()
    gzip.pipe(res)
    gzip.write('<html><head><title>Bomb</title></head><body>')
    streamFile(gzip, MAX_BODY_SIZE * 4, { bytes: 0 })
  })

  const { html, statusCode, partial } = await fetchWithLimit(url)

  t.is(statusCode, 200)
  t.true(partial)
  t.true(html.length < MAX_BODY_SIZE * 2, `html is ${html.length} characters`)
})

test('an html page over the limit keeps what was read', async t => {
  const head =
    '<!doctype html><html><head><title>Big table</title>' +
    '<meta property="og:description" content="Read before the limit"></head><body>'
  const row = '<p>' + 'x'.repeat(1000) + '</p>'
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.write(head)
    for (let i = 0; i < (MAX_BODY_SIZE * 2) / row.length; i++) res.write(row)
    res.end('</body></html>')
  })

  const { html, statusCode, partial } = await fetchWithLimit(url)

  t.is(statusCode, 200)
  t.true(partial)
  t.true(html.includes('Read before the limit'))
})

test('an html page under the limit is read whole', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.end('<html><head><title>Small</title></head><body>whole page</body></html>')
  })

  const { html, partial } = await fetchWithLimit(url)

  t.is(partial, undefined)
  t.true(html.includes('whole page'))
})

test('a pdf over the body limit is still read, because it is converted', async t => {
  const { url, sent } = runFileServer(t, {
    contentType: 'application/pdf',
    size: MAX_BODY_SIZE * 2
  })

  const { statusCode } = await fetchWithLimit(await url, { mutool: false })

  t.is(statusCode, 200)
  t.is(sent.bytes, MAX_BODY_SIZE * 2)
})

test('without maxBodySize the body is read whole, as before', async t => {
  const size = MAX_BODY_SIZE * 2
  const { url, sent } = runFileServer(t, { contentType: 'application/octet-stream', size })

  const { statusCode } = await getHTML(String(await url), { prerender: false })

  t.is(statusCode, 200)
  t.is(sent.bytes, size)
})

test('the fetch prerender runs alongside the browser is limited too', async t => {
  const { url, sent } = runFileServer(t, { contentType: 'video/mp4' })
  const failedBrowserless = () => ({
    evaluate: () => async () => {
      throw new Error('empty response')
    }
  })

  const { statusCode, headers } = await getHTML(String(await url), {
    prerender: true,
    getBrowserless: async () => failedBrowserless(),
    maxBodySize: MAX_BODY_SIZE
  })

  t.is(statusCode, 200)
  t.is(headers['content-type'], 'video/mp4')
  t.true(sent.bytes < SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
})

test('a pdf over the document limit is not read', async t => {
  const { url, sent } = runFileServer(t, { contentType: 'application/pdf' })

  const { statusCode, headers } = await fetchWithLimit(await url, {
    mutool: false,
    maxDocumentSize: MAX_BODY_SIZE * 2
  })

  t.is(statusCode, 200)
  t.is(headers['content-type'], 'application/pdf')
  t.true(sent.bytes < SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
})

test('an office extension in the url gets the document limit, not none', async t => {
  const { url, sent } = runFileServer(t, {
    contentType: 'application/octet-stream',
    withLength: false
  })

  const { statusCode } = await fetchWithLimit(new URL('/notes.docx', await url), {
    pandoc: false,
    maxDocumentSize: MAX_BODY_SIZE * 2
  })

  t.is(statusCode, 200)
  t.true(sent.bytes < MAX_BODY_SIZE * 2 + SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
})

test('a compressed page is measured decoded, not by its content-length', async t => {
  const head = '<html><head><title>Dense</title></head><body>'
  const tail = '<p>last paragraph</p></body></html>'
  const page = Buffer.concat([
    Buffer.from(head),
    Buffer.alloc(MAX_BODY_SIZE - 100 - head.length - tail.length, 'a'),
    Buffer.from(tail)
  ])
  const compressed = gzipSync(page, { level: 0 })
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.setHeader('content-encoding', 'gzip')
    res.setHeader('content-length', compressed.length)
    res.end(compressed)
  })

  t.true(compressed.length > MAX_BODY_SIZE)
  const { html, partial } = await fetchWithLimit(url)

  t.is(partial, undefined)
  t.true(html.includes('last paragraph'))
})
