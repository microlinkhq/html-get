'use strict'

const { default: listen } = require('async-listen')
const { once } = require('events')
const http = require('http')
const net = require('net')
const zlib = require('zlib')

const { createChromeRequest, withChrome } = require('../src/chrome-request')
const { runServer, test } = require('./helpers')
const getHTML = require('..')

const GREASE = 0x0a0a
const GREASE_MASK = 0x0f0f
const HANDSHAKE_CIPHERS_OFFSET = 76
const DRAWN_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/99.0.0.0 Safari/537.36'
const NO_LOOKUP = () => {}

const load = (url, { gotOpts, headers, impit, ...opts } = {}) =>
  getHTML(url, {
    prerender: false,
    headers,
    impit,
    ...opts,
    gotOpts: {
      request: createChromeRequest(impit, headers),
      retry: 0,
      timeout: 5000,
      ...gotOpts
    }
  })

const failureOf = async (url, { gotOpts, ...opts } = {}) => {
  let failure
  const beforeError = error => {
    failure = error
    return error
  }
  await getHTML(url, {
    prerender: false,
    ...opts,
    gotOpts: { retry: 0, timeout: 5000, hooks: { beforeError: [beforeError] }, ...gotOpts }
  })
  return failure
}

const runPage = async (t, onRequest = () => {}) =>
  new URL(
    await runServer(t, (req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8')
      if (onRequest(req, res) !== false) res.end('<title>the page</title>')
    })
  ).toString()

const runTcp = async (t, onData) => {
  const server = net.createServer(socket => {
    socket.on('error', () => {})
    socket.once('data', data => onData(socket, data))
  })
  const url = new URL(await listen(server, { host: '127.0.0.1', port: 0 }))
  t.teardown(() => server.close())
  return url.port
}

const runHelloServer = async t => {
  const hellos = []
  const port = await runTcp(t, (socket, hello) => {
    hellos.push(hello)
    socket.destroy()
  })
  return { hellos, url: `https://127.0.0.1:${port}/` }
}

const runConnectProxy = async t => {
  const targets = []
  const server = http.createServer()
  server.on('connect', ({ url }, client) => {
    targets.push(url)
    const [host, port] = url.split(':')
    const upstream = net.connect({ host, port })
    for (const socket of [client, upstream]) socket.on('error', () => {})
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    upstream.pipe(client).pipe(upstream)
  })
  const url = await listen(server, { host: '127.0.0.1', port: 0 })
  t.teardown(() => server.close())
  return { targets, url: String(url) }
}

const isChromeHello = hello =>
  (hello.readUInt16BE(HANDSHAKE_CIPHERS_OFFSET + 2) & GREASE_MASK) === GREASE &&
  hello.includes('\x02h2\x08http/1.1')

test('an https page is opened the way Chrome opens it', async t => {
  const { hellos, url } = await runHelloServer(t)
  await failureOf(url)
  t.true(isChromeHello(hellos[0]))
})

test('the fetch next to a prerender opens it the same way', async t => {
  const { hellos, url } = await runHelloServer(t)
  await getHTML(url, {
    prerender: true,
    gotOpts: { retry: 0 },
    getBrowserless: async () => ({ evaluate: () => () => Promise.reject(new Error('no browser')) })
  })
  t.true(isChromeHello(hellos[0]))
})

for (const [name, opts] of Object.entries({
  '`impit: false`': { impit: false },
  'an agent of the caller': { headers: { 'User-Agent': 'my-crawler/1.0' } },
  'a got agent': { gotOpts: { agent: { https: new (require('https').Agent)() } } },
  'an option of the TLS connection': { gotOpts: { https: { rejectUnauthorized: false } } },
  'a lookup of the caller and no proxy': {
    gotOpts: { dnsLookup: (hostname, options, callback) => callback(null, '127.0.0.1', 4) }
  }
})) {
  test(`${name} leaves the page to Node`, async t => {
    const { hellos, url } = await runHelloServer(t)
    await failureOf(url, opts)
    t.is(hellos.length, 1)
    t.false(isChromeHello(hellos[0]))
  })
}

test('an http page is left to Node', async t => {
  const seen = []
  const url = await runPage(t, req => {
    seen.push(req.headers)
  })
  const { statusCode } = await getHTML(url, { prerender: false })
  t.is(statusCode, 200)
  t.is(seen[0]['sec-ch-ua'], undefined)
})

test('every option that changes the request keeps it on got', t => {
  const isChrome = (impit, gotOpts) => Boolean(withChrome(impit, gotOpts).request)
  const lookups = { dnsLookup: NO_LOOKUP, dnsCache: true, dnsLookupIpVersion: 4 }
  const getProxyUrl = () => 'http://127.0.0.1:1'
  t.true(isChrome(undefined, {}))
  t.true(isChrome({ getProxyUrl }, lookups))
  for (const [name, value] of Object.entries(lookups)) {
    t.false(isChrome(undefined, { [name]: value }), name)
  }
  for (const [name, value] of Object.entries({
    agent: {},
    body: 'a',
    createConnection: () => {},
    form: {},
    http2: true,
    https: {},
    json: {},
    localAddress: '127.0.0.1',
    method: 'POST'
  })) {
    t.false(isChrome({ getProxyUrl }, { [name]: value }), name)
  }
  const request = () => {}
  t.is(withChrome({ getProxyUrl }, { request }).request, request)
})

test('a hop a hook gave an agent is left to Node', t => {
  const { request } = withChrome(undefined, {})
  t.is(request(new URL('https://example.com'), { agent: {}, headers: {} }), undefined)
})

test('every connection goes through the proxy of `getProxyUrl`', async t => {
  const { hellos, url } = await runHelloServer(t)
  const proxy = await runConnectProxy(t)
  await failureOf(url, {
    impit: { getProxyUrl: async () => proxy.url },
    gotOpts: { dnsLookup: (hostname, options, callback) => callback(null, '127.0.0.1', 4) }
  })
  t.deepEqual(proxy.targets, [new URL(url).host])
  t.true(isChromeHello(hellos[0]))
})

for (const [name, getProxyUrl] of [
  ['returns nothing', () => undefined],
  ['fails', () => Promise.reject(new Error('no proxy'))]
]) {
  test(`a page is never asked for when \`getProxyUrl\` ${name}`, async t => {
    const { hellos, url } = await runHelloServer(t)
    const failure = await failureOf(url, { impit: { getProxyUrl } })
    t.truthy(failure)
    t.is(hellos.length, 0)
  })
}

test('the agent and headers are the ones of one Chrome', async t => {
  const seen = []
  const url = await runPage(t, req => {
    seen.push(req.headers)
  })
  const { html, statusCode } = await load(url, { headers: { 'x-custom': 'yes' } })
  const [headers] = seen
  const [, major] = headers['user-agent'].match(/Chrome\/(\d+)\./)

  t.is(statusCode, 200)
  t.true(html.includes('the page'))
  t.true(headers['sec-ch-ua'].includes(`"Google Chrome";v="${major}"`))
  t.is(headers['accept-language'], 'en-US,en;q=0.9')
  t.is(headers['x-custom'], 'yes')
})

test('a header of the caller wins, unless `omitHeaders` names it', async t => {
  const seen = []
  const url = await runPage(t, req => {
    seen.push(req.headers)
  })
  const headers = { 'Accept-Language': 'es', 'user-agent': DRAWN_AGENT, dnt: '1' }
  await load(url, { headers, impit: { omitHeaders: ['User-Agent', 'dnt'] } })

  t.is(seen[0]['accept-language'], 'es')
  t.is(seen[0].dnt, undefined)
  t.not(seen[0]['user-agent'], DRAWN_AGENT)
})

test('a header a hook adds is sent', async t => {
  const seen = []
  const url = await runPage(t, req => {
    seen.push(req.headers)
  })
  const addToken = options => {
    options.headers['x-token'] = 'abc'
  }
  await load(url, { gotOpts: { hooks: { beforeRequest: [addToken] } } })
  t.is(seen[0]['x-token'], 'abc')
})

test('a header about the connection never reaches the site', async t => {
  const seen = []
  const url = await runPage(t, req => {
    seen.push(req.headers)
  })
  const { statusCode } = await load(url, {
    headers: { host: 'other.test', 'keep-alive': '1', upgrade: 'websocket' }
  })
  t.is(statusCode, 200)
  t.is(seen[0].host, new URL(url).host)
  t.is(seen[0].upgrade, undefined)
  t.is(seen[0]['keep-alive'], undefined)
})

test('a cookie of one response is not sent with the next request', async t => {
  const seen = []
  const url = await runPage(t, (req, res) => {
    seen.push(req.headers.cookie)
    res.setHeader('set-cookie', ['a=1', 'b=2; Expires=Wed, 01 Jan 2031 00:00:00 GMT'])
  })
  const { headers } = await load(url)
  await load(url)
  t.deepEqual(headers['set-cookie'], ['a=1', 'b=2; Expires=Wed, 01 Jan 2031 00:00:00 GMT'])
  t.deepEqual(seen, [undefined, undefined])
})

test('the credentials in the url are sent as its authorization', async t => {
  const seen = []
  const url = await runPage(t, req => {
    seen.push(req.headers)
  })
  const withCredentials = Object.assign(new URL(url), { username: 'bob', password: 'secret' })
  await load(withCredentials.toString())
  t.is(seen[0].authorization, `Basic ${Buffer.from('bob:secret').toString('base64')}`)
})

test('got follows the redirects, one hop at a time', async t => {
  const url = await runPage(t, (req, res) => {
    const next = { '/': '/second', '/second': '/last' }[req.url]
    if (!next) return
    res.statusCode = 302
    res.setHeader('location', next)
  })
  const hops = []
  const {
    redirects,
    statusCode,
    url: landed
  } = await load(url, {
    gotOpts: { hooks: { beforeRedirect: [({ url }) => hops.push(url.pathname)] } }
  })
  t.is(statusCode, 200)
  t.is(landed, `${url}last`)
  t.deepEqual(hops, ['/second', '/last'])
  t.deepEqual(redirects, [
    { statusCode: 302, url },
    { statusCode: 302, url: `${url}second` }
  ])
})

for (const [encoding, compress] of [
  ['gzip', zlib.gzipSync],
  ['br', zlib.brotliCompressSync],
  ['zstd', zlib.zstdCompressSync]
]) {
  test(`a ${encoding} body is read once and keeps its headers`, async t => {
    const body = compress('<title>señal</title>')
    const url = await runPage(t, (_, res) => {
      res.setHeader('content-encoding', encoding)
      res.setHeader('content-length', body.length)
      res.end(body)
      return false
    })
    const { headers, html } = await load(url)
    t.true(html.includes('<title>señal</title>'))
    t.is(headers['content-encoding'], encoding)
    t.is(headers['content-length'], String(body.length))
  })
}

test('a page in another charset is decoded', async t => {
  const url = await runPage(t, (_, res) => {
    res.setHeader('content-type', 'text/html; charset=iso-8859-1')
    res.end(Buffer.from('<title>señal</title>', 'latin1'))
    return false
  })
  const { html } = await load(url)
  t.true(html.includes('<title>señal</title>'))
})

test('an HTTP error keeps its status and body', async t => {
  const url = await runPage(t, (_, res) => {
    res.statusCode = 403
  })
  const { errorHtml, html, statusCode } = await load(url)
  t.is(statusCode, 403)
  t.false(html.includes('the page'))
  t.true(errorHtml.includes('the page'))
})

test('a page that never answers is given up on time and its connection closed', async t => {
  const closed = Promise.withResolvers()
  const url = await runPage(t, (_, res) => {
    res.on('close', closed.resolve)
    return false
  })
  const { statusCode } = await load(url, { gotOpts: { timeout: 500 } })
  t.is(statusCode, undefined)
  await closed.promise
})

test('a canceled fetch closes its connection', async t => {
  const asked = Promise.withResolvers()
  const closed = Promise.withResolvers()
  const url = await runPage(t, (_, res) => {
    res.on('close', closed.resolve)
    asked.resolve()
    return false
  })
  const promise = load(url)
  await asked.promise
  promise.cancel()
  await t.throwsAsync(promise)
  await closed.promise
})

test('a body that stalls keeps what was read', async t => {
  const url = await runPage(t, (_, res) => {
    res.write('<title>the head</title>')
    return false
  })
  const { html, partial } = await load(url, { gotOpts: { timeout: 1000 } })
  t.true(partial)
  t.true(html.includes('the head'))
})

test('a body cut by the server keeps what was read', async t => {
  const url = await runPage(t, (_, res) => {
    res.write('<title>the head</title>', () => setTimeout(() => res.destroy(), 100))
    return false
  })
  const { html, partial } = await load(url)
  t.true(partial)
  t.true(html.includes('the head'))
})

test('a body over the limit is cut and its connection closed', async t => {
  const closed = Promise.withResolvers()
  const url = await runPage(t, (_, res) => {
    res.on('close', closed.resolve)
    const chunk = Buffer.alloc(64 * 1024, 'a')
    const fill = () => {
      while (!res.destroyed && res.write(chunk));
    }
    res.on('drain', fill)
    fill()
    return false
  })
  const { partial } = await load(url, { maxBodySize: 1024 * 1024 })
  t.true(partial)
  await closed.promise
})

test('a body announced over the limit is not read', async t => {
  const url = await runPage(t, (_, res) => {
    res.setHeader('content-length', 2 * 1024 * 1024)
    res.write('<title>the head</title>')
    return false
  })
  const { headers, html, statusCode } = await load(url, { maxBodySize: 1024 * 1024 })
  t.is(statusCode, 200)
  t.is(headers['content-length'], String(2 * 1024 * 1024))
  t.false(html.includes('the head'))
})

test('a request that is given up destroys the response it was reading', async t => {
  const url = await runPage(t, (_, res) => {
    res.write('<title>the head</title>')
    return false
  })
  const request = createChromeRequest()(new URL(url), { headers: {} })
  request.end()
  const [response] = await once(request, 'response')
  request.destroy()
  t.true(response.destroyed)
})

test('a host that does not resolve fails with the error of the lookup', async t => {
  const refuse = (hostname, options, callback) =>
    callback(Object.assign(new Error(`refused ${hostname}`), { code: 'EREFUSED' }))
  const refusing = http.createServer()
  refusing.on('connect', (_, client) => client.end('HTTP/1.1 403 Forbidden\r\n\r\n'))
  const refusingUrl = await listen(refusing, { host: '127.0.0.1', port: 0 })
  t.teardown(() => refusing.close())

  const failure = await failureOf('https://private.test/', {
    impit: { getProxyUrl: () => refusingUrl },
    gotOpts: { dnsLookup: refuse }
  })
  t.is(failure.code, 'EREFUSED')
})

test('a connection the server resets is retried', async t => {
  let attempts = 0
  const port = await runTcp(t, socket => {
    attempts++
    socket.resetAndDestroy()
  })
  const failure = await failureOf(`https://127.0.0.1:${port}/`, {
    gotOpts: { retry: { limit: 1, backoffLimit: 1 } }
  })
  t.is(failure.code, 'ECONNRESET')
  t.is(attempts, 2)
})

test('an error never names the query of the url', async t => {
  const port = await runTcp(t, socket => socket.resetAndDestroy())
  const url = `http://127.0.0.1:${port}/?token=secret`
  const failure = await failureOf(url, { gotOpts: { request: createChromeRequest() } })
  t.is(failure.code, 'ECONNRESET')
  t.false(failure.message.includes('secret'))
})
