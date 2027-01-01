'use strict'

const { createGzip, constants } = require('zlib')
const { Worker } = require('worker_threads')
const { randomUUID } = require('crypto')
const { once } = require('events')
const { getContentType, runServer, test } = require('./helpers')

const getHTML = require('../src')

const FETCH_TIMEOUT = 2000

const HEAD =
  '<!doctype html><html><head>' +
  '<title>Stalled post</title>' +
  '<meta property="og:description" content="The head arrived before the stall">' +
  '<meta property="og:image" content="https://example.com/cover.png">' +
  '</head><body><p>first paragraph'

const runStalledServer = (t, head, contentType = 'text/html; charset=utf-8') =>
  runServer(t, (_, res) => {
    if (contentType) res.setHeader('content-type', contentType)
    if (head) res.write(head)
    else res.flushHeaders()
  })

const runDroppedServer = (t, head = '', statusCode = 200) =>
  runServer(t, (_, res) => {
    res.statusCode = statusCode
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.flushHeaders()
    res.write(head, () => res.socket.destroy())
  })

const fetchWithRetryLimit = (url, limit) =>
  getHTML(String(url), {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT, retry: { limit } }
  })

const failedBrowserless = () => ({
  evaluate: () => async () => {
    throw new Error('empty response')
  }
})

test('fetch keeps the html read before the body stalls', async t => {
  const url = await runStalledServer(t, HEAD)

  const { html, statusCode, partial, stats } = await fetchWithRetryLimit(url, 0)

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 200)
  t.true(partial)
  t.true(html.includes('The head arrived before the stall'))
  t.true(html.includes('https://example.com/cover.png'))
})

test('fetch keeps the html of a compressed body that stalls', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.setHeader('content-encoding', 'gzip')
    const gzip = createGzip()
    gzip.pipe(res)
    gzip.write(HEAD)
    gzip.flush(constants.Z_SYNC_FLUSH)
  })

  const { html, partial } = await fetchWithRetryLimit(url, 0)

  t.true(partial)
  t.true(html.includes('The head arrived before the stall'))
  t.true(html.includes('https://example.com/cover.png'))
})

test('a failed prerender keeps the html its fetch read before the body stalled', async t => {
  const url = await runStalledServer(t, HEAD)

  const { html, statusCode, partial, stats } = await getHTML(String(url), {
    prerender: true,
    getBrowserless: failedBrowserless,
    gotOpts: { retry: { limit: 0 } },
    puppeteerOpts: { timeout: FETCH_TIMEOUT * 2 }
  })

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 200)
  t.true(partial)
  t.true(html.includes('The head arrived before the stall'))
  t.true(html.includes('https://example.com/cover.png'))
})

test('fetch answers an empty document when the body stalls before any byte', async t => {
  const url = await runStalledServer(t)

  const result = await fetchWithRetryLimit(url, 0)

  t.is(result.stats.mode, 'fetch')
  t.is(result.statusCode, 200)
  t.false('partial' in result)
  t.false(result.html.includes('og:description'))
})

test('a failed prerender answers an empty document when its fetch read no byte', async t => {
  const url = await runStalledServer(t)

  const result = await getHTML(String(url), {
    prerender: true,
    getBrowserless: failedBrowserless,
    gotOpts: { retry: { limit: 0 } },
    puppeteerOpts: { timeout: FETCH_TIMEOUT * 2 }
  })

  t.is(result.stats.mode, 'prerender')
  t.is(result.statusCode, 200)
  t.false('partial' in result)
  t.false(result.html.includes('og:description'))
})

const fetchMarkingEmptyCut = (url, gotOpts) =>
  getHTML(String(url), {
    prerender: false,
    emptyCutIsPartial: true,
    gotOpts: { timeout: FETCH_TIMEOUT, retry: { limit: 0 }, ...gotOpts }
  })

test('with emptyCutIsPartial, a body that stalls before any byte is partial', async t => {
  const url = await runStalledServer(t)

  const result = await fetchMarkingEmptyCut(url)

  t.is(result.stats.mode, 'fetch')
  t.is(result.statusCode, 200)
  t.true(result.partial)
  t.false(result.html.includes('og:description'))
})

test('with emptyCutIsPartial, a connection dropped before any byte is partial', async t => {
  const url = await runDroppedServer(t)

  const result = await fetchMarkingEmptyCut(url)

  t.is(result.statusCode, 200)
  t.true(result.partial)
})

test('with emptyCutIsPartial, a stalled html body that cannot be decoded is partial', async t => {
  const url = await runStalledServer(t, HEAD, 'text/html; charset=x-unknown-charset')

  const result = await fetchMarkingEmptyCut(url)

  t.is(result.statusCode, 200)
  t.true(result.partial)
  t.false(result.html.includes('The head arrived before the stall'))
})

test('with emptyCutIsPartial, a failed prerender whose fetch read no byte is partial', async t => {
  const url = await runStalledServer(t)

  const result = await getHTML(String(url), {
    prerender: true,
    emptyCutIsPartial: true,
    getBrowserless: failedBrowserless,
    gotOpts: { retry: { limit: 0 } },
    puppeteerOpts: { timeout: FETCH_TIMEOUT * 2 }
  })

  t.is(result.stats.mode, 'prerender')
  t.is(result.statusCode, 200)
  t.true(result.partial)
})

test('with emptyCutIsPartial, a rendered error page wins over a fetch that read no byte', async t => {
  const url = await runStalledServer(t)
  const blocked = {
    headers: {},
    html: '<html><head><title>Blocked</title></head><body></body></html>',
    mode: 'prerender',
    redirects: [],
    statusCode: 403,
    url: String(url)
  }

  const result = await getHTML(String(url), {
    prerender: true,
    emptyCutIsPartial: true,
    getBrowserless: () => ({ evaluate: () => async () => blocked }),
    gotOpts: { retry: { limit: 0 } },
    puppeteerOpts: { timeout: FETCH_TIMEOUT * 2 }
  })

  t.is(result.stats.mode, 'prerender')
  t.is(result.statusCode, 403)
  t.false('partial' in result)
  t.true(result.html.includes('Blocked'))
})

test('with emptyCutIsPartial, a complete empty page is not partial', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end()
  })

  const result = await fetchMarkingEmptyCut(url)

  t.is(result.statusCode, 200)
  t.false('partial' in result)
})

test('with emptyCutIsPartial, a response that stalls before its headers is not partial', async t => {
  const url = await runServer(t, () => {})

  const result = await fetchMarkingEmptyCut(url)

  t.is(result.statusCode, undefined)
  t.false('partial' in result)
})

test('with emptyCutIsPartial, a retry that stalls before its headers is not partial', async t => {
  let attempt = 0
  const url = await runServer(t, (_, res) => {
    if (++attempt > 1) return
    res.setHeader('content-type', 'text/html')
    res.flushHeaders()
  })

  const result = await fetchMarkingEmptyCut(url, { retry: { limit: 1 } })

  t.is(attempt, 2)
  t.is(result.statusCode, undefined)
  t.false('partial' in result)
})

test('with emptyCutIsPartial, a stalled body that is not html is not partial', async t => {
  const url = await runStalledServer(t, undefined, 'text/plain')

  const result = await fetchMarkingEmptyCut(url)

  t.is(result.statusCode, 200)
  t.false('partial' in result)
})

test('with emptyCutIsPartial, an http error dropped before any byte is not partial', async t => {
  const url = await runDroppedServer(t, '', 403)

  const result = await fetchMarkingEmptyCut(url)

  t.is(result.statusCode, 403)
  t.false('partial' in result)
})

test('with emptyCutIsPartial, an http error got does not throw on is partial when cut before any byte', async t => {
  const url = await runDroppedServer(t, '', 404)

  const result = await fetchMarkingEmptyCut(url, { throwHttpErrors: false })

  t.is(result.statusCode, 404)
  t.true(result.partial)
})

test('a complete response is not marked as partial', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(`${HEAD}</p></body></html>`)
  })

  const result = await fetchWithRetryLimit(url, 0)

  t.is(result.statusCode, 200)
  t.false('partial' in result)
  t.true(result.html.includes('The head arrived before the stall'))
})

test('fetch keeps the html read before a stalled xhtml body', async t => {
  const url = await runStalledServer(t, HEAD, 'application/xhtml+xml')

  const { html, partial } = await fetchWithRetryLimit(url, 0)

  t.true(partial)
  t.true(html.includes('The head arrived before the stall'))
})

for (const contentType of ['application/pdf', 'text/plain', null]) {
  test(`fetch drops a stalled body that is not html (${contentType})`, async t => {
    const url = await runStalledServer(t, HEAD, contentType)

    const result = await fetchWithRetryLimit(url, 0)

    t.is(result.statusCode, 200)
    t.false('partial' in result)
    t.false(result.html.includes('The head arrived before the stall'))
  })
}

test('a retried fetch keeps only the html of its last attempt', async t => {
  let attempt = 0
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.write(`${HEAD}<span>attempt ${++attempt}</span>`)
  })

  const { html, partial } = await fetchWithRetryLimit(url, 1)

  t.is(attempt, 2)
  t.true(partial)
  t.true(html.includes('attempt 2'))
  t.false(html.includes('attempt 1'))
})

test('a retry that stalls before its headers drops the html of the attempt before it', async t => {
  let attempt = 0
  const url = await runServer(t, (_, res) => {
    if (++attempt > 1) return
    res.setHeader('content-type', 'text/html')
    res.write(HEAD)
  })

  const result = await fetchWithRetryLimit(url, 1)

  t.is(attempt, 2)
  t.is(result.statusCode, undefined)
  t.false('partial' in result)
  t.false(result.html.includes('The head arrived before the stall'))
})

const runStalledErrorServer = t =>
  runServer(t, (_, res) => {
    res.statusCode = 404
    res.setHeader('content-type', 'text/html')
    res.write(HEAD)
  })

test('fetch drops the html of a stalled http error, as it does for a complete one', async t => {
  const url = await runStalledErrorServer(t)

  const result = await fetchWithRetryLimit(url, 0)

  t.is(result.statusCode, 404)
  t.false('partial' in result)
  t.false('errorHtml' in result)
  t.false(result.html.includes('The head arrived before the stall'))
})

test('fetch has no error html for an http error dropped before its body ended', async t => {
  const url = await runDroppedServer(t, HEAD, 403)

  const result = await fetchWithRetryLimit(url, 0)

  t.is(result.statusCode, 403)
  t.false('partial' in result)
  t.false('errorHtml' in result)
  t.false(result.html.includes('The head arrived before the stall'))
})

test('fetch keeps the html of a stalled http error when got does not throw on it', async t => {
  const url = await runStalledErrorServer(t)

  const { html, statusCode, partial } = await getHTML(String(url), {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT, retry: { limit: 0 }, throwHttpErrors: false }
  })

  t.is(statusCode, 404)
  t.true(partial)
  t.true(html.includes('The head arrived before the stall'))
})

test('fetch keeps the html read before the connection drops', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.write(HEAD, () => setTimeout(() => res.socket.destroy(), 50))
  })

  const { html, statusCode, partial } = await fetchWithRetryLimit(url, 0)

  t.is(statusCode, 200)
  t.true(partial)
  t.true(html.includes('The head arrived before the stall'))
})

test('fetch drops the html of a complete response that fails for another reason', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(HEAD)
  })

  const result = await getHTML(String(url), {
    prerender: false,
    gotOpts: {
      timeout: FETCH_TIMEOUT,
      retry: { limit: 0 },
      hooks: {
        afterResponse: [
          () => {
            throw new Error('rejected by a hook')
          }
        ]
      }
    }
  })

  t.is(result.statusCode, 200)
  t.false('partial' in result)
  t.false(result.html.includes('The head arrived before the stall'))
})

test('a retry that redirects to a stall drops the html of the attempt before it', async t => {
  let attempt = 0
  const url = await runServer(t, (req, res) => {
    if (++attempt === 1) {
      res.setHeader('content-type', 'text/html')
      return res.write(HEAD)
    }
    if (req.url === '/') {
      res.statusCode = 302
      res.setHeader('location', '/stall')
      res.end()
    }
  })

  const result = await fetchWithRetryLimit(url, 1)

  t.is(attempt, 3)
  t.is(result.statusCode, undefined)
  t.false('partial' in result)
  t.false(result.html.includes('The head arrived before the stall'))
})

test('fetch answers an empty document when the stalled html cannot be decoded', async t => {
  const url = await runStalledServer(t, HEAD, 'text/html; charset=x-unknown-charset')

  const result = await fetchWithRetryLimit(url, 0)

  t.is(result.statusCode, 200)
  t.false('partial' in result)
  t.false(result.html.includes('The head arrived before the stall'))
})

test('fetch answers an empty document when an async decoder rejects the stalled html', async t => {
  const url = await runDroppedServer(t, HEAD)

  const result = await getHTML.getContent(String(url), 'fetch', {
    gotOpts: { timeout: FETCH_TIMEOUT, retry: { limit: 0 } },
    toEncode: async () => {
      throw new Error('cannot decode')
    }
  })

  t.is(result.statusCode, 200)
  t.false('partial' in result)
  t.false(result.$.html().includes('The head arrived before the stall'))
})

const getStalledContent = (url, toEncode) =>
  getHTML.getContent(String(url), 'fetch', {
    gotOpts: { timeout: FETCH_TIMEOUT, retry: { limit: 0 } },
    toEncode
  })

test('a decoder that fills an empty body does not make a stall before any byte partial', async t => {
  const url = await runDroppedServer(t)

  const result = await getStalledContent(url, () => '<html><title>from the decoder</title></html>')

  t.is(result.statusCode, 200)
  t.false('partial' in result)
})

test('a decoder that rejects without an error answers an empty document', async t => {
  const url = await runDroppedServer(t, HEAD)

  // eslint-disable-next-line prefer-promise-reject-errors
  const result = await getStalledContent(url, () => Promise.reject())

  t.is(result.statusCode, 200)
  t.false('partial' in result)
})

const FLOODING_COMPRESSED_SERVER = `
const { createServer } = require('http')
const zlib = require('zlib')
const { parentPort, workerData } = require('worker_threads')
const COMPRESSORS = {
  gzip: () => [zlib.createGzip(), zlib.constants.Z_SYNC_FLUSH],
  deflate: () => [zlib.createDeflate(), zlib.constants.Z_SYNC_FLUSH],
  br: () => [zlib.createBrotliCompress(), zlib.constants.BROTLI_OPERATION_FLUSH]
}
const server = createServer((_, res) => {
  res.setHeader('content-type', workerData.contentType)
  res.setHeader('content-encoding', workerData.encoding)
  const [compressor, flushKind] = COMPRESSORS[workerData.encoding]()
  compressor.pipe(res)
  compressor.write(workerData.head)
  const flood = setInterval(() => {
    compressor.write(workerData.flood)
    compressor.flush(flushKind)
  }, 5)
  res.on('close', () => clearInterval(flood))
}).listen(0, '127.0.0.1', () => parentPort.postMessage(server.address().port))
`

const UTF8_FLOOD = '<p>' + 'flooded paragraph '.repeat(2000) + '</p>'

const runFloodingCompressedServer = async (
  t,
  { encoding, head = HEAD, contentType = 'text/html; charset=utf-8', flood = UTF8_FLOOD }
) => {
  const worker = new Worker(FLOODING_COMPRESSED_SERVER, {
    eval: true,
    workerData: { head, encoding, contentType, flood }
  })
  t.teardown(() => worker.terminate())
  const [port] = await once(worker, 'message')
  return `http://127.0.0.1:${port}`
}

test('the flooding server listens on the IPv4 loopback only', async t => {
  const marker = `text/html; charset=utf-8; id=${randomUUID()}`
  const url = await runFloodingCompressedServer(t, { encoding: 'gzip', contentType: marker })
  const { hostname, port } = new URL(url)

  t.is(hostname, '127.0.0.1')
  t.is(await getContentType('127.0.0.1', port), marker)
  t.not(await getContentType('::1', port), marker)
})

const STALL = 500

const stallAcrossTimeout = () =>
  setTimeout(() => {
    const end = Date.now() + STALL
    while (Date.now() < end);
  }, FETCH_TIMEOUT - STALL / 2)

for (const encoding of ['gzip', 'deflate', 'br']) {
  test(`fetch keeps the html of a ${encoding} body whose timeout fires with decoded output still queued`, async t => {
    const url = await runFloodingCompressedServer(t, { encoding })
    stallAcrossTimeout()

    const { html, statusCode, partial } = await fetchWithRetryLimit(url, 0)

    t.is(statusCode, 200)
    t.true(partial)
    t.true(html.includes('The head arrived before the stall'))
  })
}

const SHIFT_JIS_NIHONGO = [0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea]
const SHIFT_JIS_ALIGNED_HEAD = HEAD + ' '

test('fetch keeps a shift_jis body whose timeout fires with decoded output still queued free of replacement characters', async t => {
  t.is(SHIFT_JIS_ALIGNED_HEAD.length % 2, 0)
  const url = await runFloodingCompressedServer(t, {
    encoding: 'gzip',
    head: SHIFT_JIS_ALIGNED_HEAD,
    contentType: 'text/html; charset=shift_jis',
    flood: Buffer.from(Array(4000).fill(SHIFT_JIS_NIHONGO).flat())
  })
  stallAcrossTimeout()

  const { html, statusCode, partial } = await fetchWithRetryLimit(url, 0)

  t.is(statusCode, 200)
  t.true(partial)
  t.true(html.includes('The head arrived before the stall'))
  t.true(html.includes('日本語'))
  t.false(html.includes('\uFFFD'))
})
