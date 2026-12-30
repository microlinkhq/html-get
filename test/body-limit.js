'use strict'

const { createGzip, gzipSync } = require('zlib')
const { load } = require('cheerio')
const htmlEncode = require('html-encode')
const { getBrowserContext, runServer, test } = require('./helpers')

const getHTML = require('../src')

const MB = 1024 * 1024
const MAX_BODY_SIZE = 4 * MB
const FILE_SIZE = 300 * MB
const CHUNK = Buffer.alloc(64 * 1024, 'm')
const SOCKET_SLACK = 16 * MB
const OVER_SOCKET_SLACK = 2 * SOCKET_SLACK
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const convertedPandoc = async () => '<p>converted office document</p>'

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

const runFileServer = (
  t,
  { contentType, size = FILE_SIZE, withLength = true, headers = {}, redirects = {} }
) => {
  const sent = { bytes: 0 }
  const url = runServer(t, (req, res) => {
    const location = redirects[req.url]
    if (location) {
      res.writeHead(302, { location })
      return res.end()
    }
    res.setHeader('content-type', contentType)
    if (withLength) res.setHeader('content-length', size)
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
    streamFile(res, size, sent)
  })
  return { url, sent }
}

const fetchWithLimit = (url, opts) =>
  getHTML(String(url), { prerender: false, maxBodySize: MAX_BODY_SIZE, ...opts })

test.serial('a file whose content-length is over the limit is not read', async t => {
  const { url, sent } = runFileServer(t, { contentType: 'video/mp4' })

  const {
    headers,
    statusCode,
    partial,
    url: answeredUrl,
    stats
  } = await fetchWithLimit(await url, { maxBodySize: OVER_SOCKET_SLACK })

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 200)
  t.true(partial)
  t.is(headers['content-type'], 'video/mp4')
  t.is(Number(headers['content-length']), FILE_SIZE)
  t.is(answeredUrl, String(await url))
  t.true(sent.bytes < SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
})

for (const encoding of ['identity', 'Identity']) {
  test.serial(
    `a content-length under content-encoding ${encoding} counts decoded bytes`,
    async t => {
      const { url, sent } = runFileServer(t, {
        contentType: 'video/mp4',
        headers: { 'content-encoding': encoding }
      })

      const { statusCode } = await fetchWithLimit(await url, { maxBodySize: OVER_SOCKET_SLACK })

      t.is(statusCode, 200)
      t.true(sent.bytes < SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
    }
  )
}

test.serial(
  'an html page over the limit in an unknown charset answers an empty document',
  async t => {
    const { url } = runFileServer(t, {
      contentType: 'text/html; charset=x-unknown-charset',
      withLength: false
    })

    const { statusCode, partial } = await fetchWithLimit(await url)

    t.is(statusCode, 200)
    t.true(partial)
  }
)

const refusedCases = [
  { contentType: 'application/xml', withLength: true },
  { contentType: 'application/xml', withLength: false },
  { contentType: 'application/json', withLength: true },
  { contentType: 'application/json', withLength: false },
  { contentType: 'text/html; charset=utf-8', withLength: true }
]

for (const { contentType, withLength } of refusedCases) {
  const length = withLength ? 'with' : 'without'
  test.serial(
    `${contentType} over the limit ${length} content-length is partial and empty`,
    async t => {
      const { url } = runFileServer(t, { contentType, withLength, size: MAX_BODY_SIZE * 2 })

      const { html, statusCode, partial } = await fetchWithLimit(await url)

      t.is(statusCode, 200)
      t.true(partial)
      t.is(load(html)('body').text(), '')
    }
  )
}

test.serial('an html page of exactly the limit is read whole', async t => {
  const head = '<html><head><title>Exact</title></head><body>'
  const tail = '<p>last paragraph</p></body></html>'
  const page = Buffer.concat([
    Buffer.from(head),
    Buffer.alloc(MAX_BODY_SIZE - head.length - tail.length, 'a'),
    Buffer.from(tail)
  ])
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.setHeader('content-length', page.length)
    res.end(page)
  })

  t.is(page.length, MAX_BODY_SIZE)
  const { html, partial } = await fetchWithLimit(url)

  t.is(partial, undefined)
  t.true(html.includes('last paragraph'))
})

test.serial('a file without content-length stops once the body passes the limit', async t => {
  const { url, sent } = runFileServer(t, { contentType: 'video/mp4', withLength: false })

  const { headers, statusCode } = await fetchWithLimit(await url)

  t.is(statusCode, 200)
  t.is(headers['content-type'], 'video/mp4')
  t.true(sent.bytes < MAX_BODY_SIZE + SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
})

test.serial('the limit counts decoded bytes, so a compressed page cannot pass it', async t => {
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

test.serial('an html page over the limit keeps what was read', async t => {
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

test.serial('an html page under the limit is read whole', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.end('<html><head><title>Small</title></head><body>whole page</body></html>')
  })

  const { html, partial } = await fetchWithLimit(url)

  t.is(partial, undefined)
  t.true(html.includes('whole page'))
})

test.serial('a pdf over the body limit is still read, because it is converted', async t => {
  const { url, sent } = runFileServer(t, {
    contentType: 'application/pdf',
    size: MAX_BODY_SIZE * 2
  })

  const { statusCode } = await fetchWithLimit(await url, { mutool: false })

  t.is(statusCode, 200)
  t.is(sent.bytes, MAX_BODY_SIZE * 2)
})

test.serial(
  'a pdf whose content-type starts with a byte-order mark gets the document limit',
  async t => {
    const { url, sent } = runFileServer(t, {
      contentType: '\u00ef\u00bb\u00bfapplication/pdf',
      size: MAX_BODY_SIZE * 2
    })

    const { statusCode } = await fetchWithLimit(await url, {
      mutool: false,
      maxDocumentSize: MAX_BODY_SIZE * 4
    })

    t.is(statusCode, 200)
    t.is(sent.bytes, MAX_BODY_SIZE * 2)
  }
)

test.serial('without maxBodySize the body is read whole, as before', async t => {
  const size = MAX_BODY_SIZE * 2
  const { url, sent } = runFileServer(t, { contentType: 'application/octet-stream', size })

  const { statusCode } = await getHTML(String(await url), { prerender: false })

  t.is(statusCode, 200)
  t.is(sent.bytes, size)
})

for (const limit of [Infinity, -Infinity, NaN]) {
  test.serial(`a limit of ${limit} reads the body whole`, async t => {
    const size = MAX_BODY_SIZE * 2
    const { url, sent } = runFileServer(t, { contentType: 'application/octet-stream', size })

    const { statusCode } = await fetchWithLimit(await url, { maxBodySize: limit })

    t.is(statusCode, 200)
    t.is(sent.bytes, size)
  })
}

const failedBrowserless = () => ({
  evaluate: () => async () => {
    throw new Error('empty response')
  }
})

test.serial(
  'an office document under prerender gets the body limit, since its fetch converts nothing',
  async t => {
    const { url, sent } = runFileServer(t, { contentType: DOCX })

    const { statusCode } = await getHTML(String(new URL('/download', await url)), {
      prerender: true,
      getBrowserless: async () => failedBrowserless(),
      maxBodySize: MAX_BODY_SIZE
    })

    t.is(statusCode, 200)
    t.true(sent.bytes < SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
  }
)

test.serial('the fetch prerender runs alongside the browser is limited too', async t => {
  const { url, sent } = runFileServer(t, { contentType: 'video/mp4' })

  const { statusCode, headers, stats, partial } = await getHTML(String(await url), {
    prerender: true,
    getBrowserless: async () => failedBrowserless(),
    maxBodySize: MAX_BODY_SIZE
  })

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 200)
  t.true(partial)
  t.is(headers['content-type'], 'video/mp4')
  t.true(sent.bytes < SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
})

test.serial('a pdf over the document limit is not read', async t => {
  const { url, sent } = runFileServer(t, { contentType: 'application/pdf' })

  const { statusCode, headers, partial } = await fetchWithLimit(await url, {
    mutool: false,
    maxDocumentSize: MAX_BODY_SIZE * 2
  })

  t.is(statusCode, 200)
  t.true(partial)
  t.is(headers['content-type'], 'application/pdf')
  t.true(sent.bytes < SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
})

const officeCases = [
  {
    name: 'an office extension in the url',
    contentType: 'application/octet-stream',
    path: '/notes.docx'
  },
  { name: 'an office content-type', contentType: DOCX, path: '/notes' },
  {
    name: 'an office extension in the url that redirects',
    contentType: 'application/octet-stream',
    path: '/notes.docx',
    redirects: { '/notes.docx': '/download' }
  },
  {
    name: 'a redirect to an office extension',
    contentType: 'application/octet-stream',
    path: '/download',
    redirects: { '/download': '/notes.docx' }
  }
]

for (const { name, contentType, path, redirects } of officeCases) {
  test.serial(`${name} over the body limit is still read, because it is converted`, async t => {
    const size = MAX_BODY_SIZE * 2
    const { url, sent } = runFileServer(t, { contentType, size, redirects })

    const { html, statusCode } = await fetchWithLimit(new URL(path, await url), {
      pandoc: convertedPandoc
    })

    t.is(statusCode, 200)
    t.is(sent.bytes, size)
    t.true(html.includes('converted office document'))
  })
}

test.serial('an office document with the default pandoc gets the document limit', async t => {
  const size = MAX_BODY_SIZE * 2
  const { url, sent } = runFileServer(t, { contentType: 'application/octet-stream', size })

  const { statusCode } = await fetchWithLimit(new URL('/notes.docx', await url))

  t.is(statusCode, 200)
  t.is(sent.bytes, size)
})

test.serial(
  'an office document with pandoc turned off gets the body limit, since it is not converted',
  async t => {
    const { url, sent } = runFileServer(t, { contentType: 'application/octet-stream' })

    const { statusCode } = await fetchWithLimit(new URL('/notes.docx', await url), {
      pandoc: false
    })

    t.is(statusCode, 200)
    t.true(sent.bytes < SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
  }
)

test.serial(
  'an html page at an office extension gets the body limit, since it is a page',
  async t => {
    const { url, sent } = runFileServer(t, {
      contentType: 'text/html; charset=utf-8',
      withLength: false
    })

    const { partial } = await fetchWithLimit(new URL('/notes.docx', await url), {
      pandoc: convertedPandoc
    })

    t.true(partial)
    t.true(sent.bytes < MAX_BODY_SIZE + SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
  }
)

test.serial('an office document over the document limit is not read', async t => {
  const { url, sent } = runFileServer(t, {
    contentType: 'application/octet-stream',
    withLength: false
  })

  const { statusCode, partial } = await fetchWithLimit(new URL('/notes.docx', await url), {
    pandoc: convertedPandoc,
    maxDocumentSize: MAX_BODY_SIZE * 2
  })

  t.is(statusCode, 200)
  t.true(partial)
  t.true(sent.bytes < MAX_BODY_SIZE * 2 + SOCKET_SLACK, `server sent ${sent.bytes} bytes`)
})

test.serial('a compressed page is measured decoded, not by its content-length', async t => {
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

test.serial(
  'an html page cut after got retried it answers the status of the attempt it read',
  async t => {
    let hits = 0
    const url = await runServer(t, (_, res) => {
      hits++
      if (hits === 1) {
        res.writeHead(503, { 'content-type': 'text/plain', 'x-attempt': 'first' })
        return res.end('busy')
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-attempt': 'second' })
      res.write('<html><head><title>Retried</title></head><body>')
      res.end('x'.repeat(MAX_BODY_SIZE * 2) + '</body></html>')
    })

    const { html, statusCode, headers, partial } = await fetchWithLimit(url, {
      gotOpts: {
        retry: {
          limit: 1,
          statusCodes: [503],
          calculateDelay: ({ attemptCount }) => (attemptCount <= 1 ? 1 : 0)
        }
      }
    })

    t.is(hits, 2)
    t.true(partial)
    t.is(statusCode, 200)
    t.is(headers['x-attempt'], 'second')
    t.true(html.includes('<title>Retried</title>'))
  }
)

const RENDERED_LIMIT = MB / 4

const runGrowingPage = async (t, { text, statusCode = 200 }) => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = statusCode
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.end(
      `<!doctype html><title>grows</title><body><script>document.body.append(${text})</script></body>`
    )
  })
  return getHTML(String(url), {
    prerender: true,
    maxBodySize: RENDERED_LIMIT,
    getBrowserless: () => getBrowserContext(t)
  })
}

test.serial('a rendered page over the body limit answers the fetched one', async t => {
  const { html, stats, statusCode } = await runGrowingPage(t, {
    text: `'a'.repeat(${RENDERED_LIMIT})`
  })

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 200)
  t.true(html.includes('repeat'))
  t.true(html.length < RENDERED_LIMIT)
})

test.serial('the rendered page limit counts bytes, as the fetched one does', async t => {
  const { stats } = await runGrowingPage(t, {
    text: `'é'.repeat(${RENDERED_LIMIT / 2})`
  })

  t.is(stats.mode, 'fetch')
})

test.serial('a rendered page within the body limit is answered', async t => {
  const { html, stats } = await runGrowingPage(t, { text: "'grown'.repeat(100)" })

  t.is(stats.mode, 'prerender')
  t.true(html.includes('grown'.repeat(100)))
})

test.serial('a rendered error page over the body limit is not answered', async t => {
  const { html, stats, statusCode, partial } = await runGrowingPage(t, {
    text: `'a'.repeat(${RENDERED_LIMIT})`,
    statusCode: 403
  })

  t.is(stats.mode, 'prerender')
  t.is(statusCode, 403)
  t.false(html.includes('aaaa'))
  t.true(partial)
})

const FETCHED_PAGE = '<!doctype html><title>fetched</title><body><x-app></x-app></body>'
const RENDERED_PAGE = '<!doctype html><title>rendered</title><body><x-app>grown</x-app></body>'

const runRenderedPage = async (t, { statusCode = 200, get = getHTML, ...opts }) => {
  const url = await runServer(t, (_, res) => {
    res.writeHead(statusCode, { 'content-type': 'text/html; charset=utf-8' })
    res.end(FETCHED_PAGE)
  })
  const renders = { count: 0 }
  const result = await get(String(url), {
    prerender: true,
    getBrowserless: async () => ({
      evaluate: () => async () => {
        renders.count++
        return {
          headers: { 'content-type': 'text/html; charset=utf-8' },
          html: RENDERED_PAGE,
          mode: 'prerender',
          url: String(url),
          statusCode,
          redirects: []
        }
      }
    }),
    ...opts
  })
  return { ...result, renders }
}

test.serial('a rendered page of exactly the body limit is answered', async t => {
  const { html, stats, partial } = await runRenderedPage(t, {
    maxBodySize: Buffer.byteLength(RENDERED_PAGE)
  })

  t.is(stats.mode, 'prerender')
  t.is(partial, undefined)
  t.true(html.includes('grown'))
})

for (const limit of [undefined, Infinity, -Infinity, NaN]) {
  test.serial(`a limit of ${limit} answers the rendered page`, async t => {
    const { html, stats } = await runRenderedPage(t, { maxBodySize: limit })

    t.is(stats.mode, 'prerender')
    t.true(html.includes('grown'))
  })
}

test.serial('a rendered page over the body limit is not loaded a second time', async t => {
  const { html, stats, renders } = await runRenderedPage(t, {
    maxBodySize: Buffer.byteLength(RENDERED_PAGE) - 1
  })

  t.is(stats.mode, 'fetch')
  t.true(stats.shadowDOM)
  t.true(html.includes('<title>fetched</title>'))
  t.is(renders.count, 1)
})

test.serial('a rendered 404 over the body limit is not answered with the fetched one', async t => {
  const { html, stats, statusCode, partial } = await runRenderedPage(t, {
    statusCode: 404,
    maxBodySize: Buffer.byteLength(RENDERED_PAGE) - 1
  })

  t.is(stats.mode, 'prerender')
  t.is(statusCode, 404)
  t.true(partial)
  t.is(load(html)('body').text(), '')
  t.false(html.includes('fetched'))
})

test.serial('getContent holds the rendered page to the body limit too', async t => {
  const { html, mode, partial } = await runRenderedPage(t, {
    statusCode: 404,
    get: (url, opts) =>
      getHTML.getContent(url, 'prerender', { ...opts, toEncode: htmlEncode('utf-8') }),
    maxBodySize: Buffer.byteLength(RENDERED_PAGE) - 1
  })

  t.is(mode, 'prerender')
  t.is(html, '')
  t.true(partial)
})
