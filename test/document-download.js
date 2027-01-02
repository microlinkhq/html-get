'use strict'

const { createGzip, constants, zstdCompressSync } = require('zlib')
const http = require('http')
const fs = require('fs')

const { runServer, test } = require('./helpers')
const getHTML = require('..')

const PDF = 'application/pdf'
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const FETCH_TIMEOUT = 400
const CHUNK_INTERVAL = 50
const SLOW_DOWNLOAD_CHUNKS = 20
const LONG_TIMEOUT = 60000
const SOON = 10000

const CHUNKS = Array.from(
  { length: SLOW_DOWNLOAD_CHUNKS },
  (_, index) => `${index === 0 ? '%PDF-1.4' : ''} chunk-${index}`
)
const WHOLE_BODY = CHUNKS.join('')

const trickle = (res, { chunks = CHUNKS, interval = CHUNK_INTERVAL, onEnd } = {}) => {
  const pending = [...chunks]
  res.write(pending.shift())
  const timer = setInterval(() => {
    if (pending.length > 0) return res.write(pending.shift())
    clearInterval(timer)
    if (onEnd) onEnd(res)
    else res.end()
  }, interval)
  res.on('close', () => clearInterval(timer))
}

const PAST_EVERY_TIMEOUT = Array.from({ length: (SOON * 1.5) / CHUNK_INTERVAL }, () => '%PDF-1.4')

const trickleForLong = res => trickle(res, { chunks: PAST_EVERY_TIMEOUT })

const serve = async (t, contentType, send = trickle) => {
  const requests = []
  const url = await runServer(t, (req, res) => {
    requests.push(req.url)
    res.setHeader('content-type', contentType)
    send(res, requests.length, req)
  })
  return { url: String(url), requests }
}

const recordErrors = errors => ({
  beforeError: [
    error => {
      errors.push(error)
      return error
    }
  ]
})

const download = async (url, { gotOpts, ...opts } = {}) => {
  let body
  const started = Date.now()
  const result = await getHTML(url, {
    prerender: false,
    documentTimeout: LONG_TIMEOUT,
    documentStallTimeout: LONG_TIMEOUT,
    gotOpts: { timeout: FETCH_TIMEOUT, retry: { limit: 0 }, ...gotOpts },
    mutool: async args => {
      body = fs.readFileSync(args.split(' ').at(-1), 'utf8')
      return { stdout: '<p>converted</p>' }
    },
    pandoc: async (format, filepath) => {
      body = fs.readFileSync(filepath, 'utf8')
      return '<p>converted</p>'
    },
    ...opts
  })
  return { ...result, body, elapsed: Date.now() - started }
}

test('a pdf slower than the fetch timeout is read whole', async t => {
  const { url } = await serve(t, PDF)
  const { body, html, statusCode, elapsed } = await download(url)
  t.true(elapsed > FETCH_TIMEOUT)
  t.is(statusCode, 200)
  t.is(body, WHOLE_BODY)
  t.true(html.includes('converted'))
})

test('an office document slower than the fetch timeout is read whole', async t => {
  const { url } = await serve(t, XLSX)
  const { body, html } = await download(url)
  t.is(body, WHOLE_BODY)
  t.true(html.includes('converted'))
})

test('a compressed pdf slower than the fetch timeout is read whole', async t => {
  const { url } = await serve(t, PDF, res => {
    res.setHeader('content-encoding', 'gzip')
    const gzip = createGzip({ flush: constants.Z_SYNC_FLUSH })
    gzip.pipe(res)
    trickle(gzip)
  })
  t.is((await download(url)).body, WHOLE_BODY)
})

test('a compressed pdf that keeps sending is not stalled while its decoder is silent', async t => {
  const body = `%PDF-1.4 ${Array.from({ length: 3000 }, (_, index) => index * 7919).join(' ')}`
  const packed = zstdCompressSync(body)
  const size = Math.ceil(packed.length / SLOW_DOWNLOAD_CHUNKS)
  const chunks = CHUNKS.map((_, index) => packed.subarray(index * size, (index + 1) * size))
  const { url } = await serve(t, PDF, res => {
    res.setHeader('content-encoding', 'zstd')
    trickle(res, { chunks })
  })
  const result = await download(url, { documentStallTimeout: FETCH_TIMEOUT })
  t.is(result.body, body)
})

test('a slow pdf behind a redirect is read whole', async t => {
  const { url } = await serve(t, PDF, (res, _, req) => {
    if (req.url === '/file.pdf') return trickle(res)
    res.writeHead(302, { location: '/file.pdf' })
    res.end()
  })
  t.is((await download(url)).body, WHOLE_BODY)
})

test('a pdf that stalls is cut after the stall timeout', async t => {
  const { url } = await serve(t, PDF, res => trickle(res, { onEnd: () => {} }))
  const { body, statusCode, elapsed } = await download(url, { documentStallTimeout: 500 })
  t.is(body, undefined)
  t.is(statusCode, 200)
  t.true(elapsed >= CHUNK_INTERVAL * SLOW_DOWNLOAD_CHUNKS)
  t.true(elapsed < SOON)
})

test('a pdf too slow for the document timeout is cut at the document timeout', async t => {
  const { url } = await serve(t, PDF, trickleForLong)
  const { body, elapsed } = await download(url, { documentTimeout: FETCH_TIMEOUT * 3 })
  t.is(body, undefined)
  t.true(elapsed >= FETCH_TIMEOUT * 3)
  t.true(elapsed < SOON)
})

test('a slow pdf is read whole again from the cache of got', async t => {
  const { url, requests } = await serve(t, PDF, res => {
    res.setHeader('cache-control', 'max-age=600')
    trickle(res)
  })
  const gotOpts = { cache: new Map() }
  t.is((await download(url, { gotOpts })).body, WHOLE_BODY)
  t.is((await download(url, { gotOpts })).body, WHOLE_BODY)
  t.is(requests.length, 1)
})

test('the time a hook takes does not lengthen the download', async t => {
  const { url } = await serve(t, PDF, trickleForLong)
  const hookTime = 1500
  const { elapsed } = await download(url, {
    documentTimeout: hookTime + FETCH_TIMEOUT * 2,
    gotOpts: {
      hooks: { beforeRequest: [() => new Promise(resolve => setTimeout(resolve, hookTime))] }
    }
  })
  t.true(elapsed < hookTime * 2)
})

test('a stall timeout never shortens the fetch timeout', async t => {
  const { url } = await serve(t, PDF, res =>
    trickle(res, { chunks: ['%PDF-1.4', ' end'], interval: 500 })
  )
  const { body } = await download(url, {
    documentStallTimeout: 50,
    gotOpts: { timeout: SOON }
  })
  t.is(body, '%PDF-1.4 end')
})

test('a pdf that stalls early is cut at the fetch timeout, and its error says so', async t => {
  const { url } = await serve(t, PDF, res => res.write('%PDF-1.4'))
  const errors = []
  const { elapsed } = await download(url, {
    documentStallTimeout: 50,
    gotOpts: { hooks: recordErrors(errors) }
  })
  t.true(elapsed < SOON)
  t.deepEqual(
    errors.map(({ message }) => message),
    [`Timeout awaiting 'request' for ${FETCH_TIMEOUT}ms`]
  )
})

test('without a stall timeout a slow pdf is cut at the fetch timeout', async t => {
  const { url } = await serve(t, PDF)
  const { body } = await download(url, { documentStallTimeout: undefined })
  t.is(body, undefined)
})

test('a page that is not a document is cut at the fetch timeout', async t => {
  const { url } = await serve(t, 'text/html', trickleForLong)
  const { partial, elapsed } = await download(url)
  t.true(partial)
  t.true(elapsed < SOON)
})

test('a pdf that sends no headers is cut at the fetch timeout', async t => {
  const { url } = await serve(t, PDF, () => {})
  const { statusCode, elapsed } = await download(url)
  t.is(statusCode, undefined)
  t.true(elapsed < SOON)
})

test('an http error that is a pdf is cut at the fetch timeout', async t => {
  const { url } = await serve(t, PDF, res => {
    res.statusCode = 404
    trickleForLong(res)
  })
  const { elapsed } = await download(url)
  t.true(elapsed < SOON)
})

test('a retry waits for its headers no longer than the fetch timeout', async t => {
  const { url, requests } = await serve(t, PDF, (res, attempt) => {
    if (attempt === 1) res.write('%PDF-1.4', () => res.socket.destroy())
  })
  const { elapsed } = await download(url, { gotOpts: { retry: { limit: 1 } } })
  t.is(requests.length, 2)
  t.true(elapsed < SOON)
})

test('retries of a dropped pdf end at the document timeout', async t => {
  const { url, requests } = await serve(t, PDF, (res, attempt) => {
    if (attempt > 1) return
    res.write('%PDF-1.4')
    setTimeout(() => res.socket.destroy(), 1500)
  })
  const { elapsed } = await download(url, {
    documentTimeout: 2200,
    gotOpts: { timeout: 2000, retry: { limit: 2, backoffLimit: 1, noise: 0 } }
  })
  t.is(requests.length, 2)
  t.true(elapsed < 3000)
})

test('a dropped pdf is read by its retry', async t => {
  const { url, requests } = await serve(t, PDF, (res, attempt) => {
    if (attempt === 1) res.write('%PDF-1.4', () => res.socket.destroy())
    else trickle(res)
  })
  const { body } = await download(url, { gotOpts: { retry: { limit: 1 } } })
  t.is(requests.length, 2)
  t.is(body, WHOLE_BODY)
})

test('a pdf cut at the document timeout is not asked for again', async t => {
  const { url, requests } = await serve(t, PDF, trickleForLong)
  const errors = []
  const { statusCode } = await download(url, {
    documentTimeout: FETCH_TIMEOUT * 2,
    gotOpts: { retry: { limit: 2 }, hooks: recordErrors(errors) }
  })
  t.is(requests.length, 1)
  t.is(statusCode, 200)
  t.deepEqual(
    errors.map(({ code }) => code),
    ['ETIMEDOUT']
  )
})

test('a slow connection setup does not shorten the stall timeout', async t => {
  const { url } = await serve(t, PDF)
  const setupTime = 600
  const request = async (...args) => {
    await new Promise(resolve => setTimeout(resolve, setupTime))
    return http.request(...args)
  }
  const { body } = await download(url, {
    documentStallTimeout: setupTime / 2,
    gotOpts: { request, timeout: setupTime + FETCH_TIMEOUT }
  })
  t.is(body, WHOLE_BODY)
})

for (const [name, headers, retry] of [
  ['its backoff', {}, { limit: 1, backoffLimit: SOON * 2, calculateDelay: () => SOON * 2 }],
  ['its retry-after header', { 'retry-after': '1' }, { limit: 1 }]
]) {
  test(`a stalled pdf does not wait for ${name} past the document timeout`, async t => {
    const documentStallTimeout = 1500
    const documentTimeout = 2000
    const { url, requests } = await serve(t, PDF, res => {
      for (const [header, value] of Object.entries(headers)) res.setHeader(header, value)
      res.write('%PDF-1.4')
    })
    const errors = []
    const { elapsed } = await download(url, {
      documentTimeout,
      documentStallTimeout,
      gotOpts: { retry, hooks: recordErrors(errors) }
    })
    t.deepEqual(
      errors.map(({ code }) => code),
      ['ETIMEDOUT']
    )
    t.is(requests.length, 1)
    t.true(elapsed < documentTimeout + FETCH_TIMEOUT)
  })
}

test('no retry starts when its hooks end past the document timeout', async t => {
  const { url, requests } = await serve(t, PDF, res => {
    res.write('%PDF-1.4', () => res.socket.destroy())
  })
  const documentTimeout = 2500
  const errors = []
  await download(url, {
    documentTimeout,
    gotOpts: {
      retry: { limit: 1, backoffLimit: 1, noise: 0 },
      hooks: {
        ...recordErrors(errors),
        beforeRetry: [() => new Promise(resolve => setTimeout(resolve, documentTimeout))]
      }
    }
  })
  t.is(requests.length, 1)
  t.deepEqual(
    errors.map(({ code }) => code),
    ['ECONNRESET']
  )
})

test('a pdf whose first byte comes after the fetch timeout is read whole', async t => {
  const { url } = await serve(t, PDF, res => {
    res.flushHeaders()
    setTimeout(() => trickle(res), FETCH_TIMEOUT * 2)
  })
  t.is((await download(url)).body, WHOLE_BODY)
})

test('without a longer document timeout a retry is the one of got', async t => {
  const { url, requests } = await serve(t, PDF, (res, attempt) => {
    if (attempt === 1) res.write('%PDF-1.4', () => res.socket.destroy())
    else res.end(WHOLE_BODY)
  })
  const { body } = await download(url, {
    documentTimeout: undefined,
    gotOpts: { retry: { limit: 1 } }
  })
  t.is(requests.length, 2)
  t.is(body, WHOLE_BODY)
})

test('the hooks of a retry count within the document timeout', async t => {
  const { url, requests } = await serve(t, PDF, res => {
    res.write('%PDF-1.4', () => res.socket.destroy())
  })
  const documentTimeout = 2500
  let calls = 0
  await download(url, {
    documentTimeout,
    gotOpts: {
      retry: { limit: 1, backoffLimit: 1, noise: 0 },
      hooks: {
        beforeRequest: [
          async () => {
            if (++calls > 1) await new Promise(resolve => setTimeout(resolve, documentTimeout))
          }
        ]
      }
    }
  })
  t.is(requests.length, 1)
})

test('without a lengthened download the hooks of a retry do not count', async t => {
  const { url, requests } = await serve(t, PDF, (res, attempt) => {
    if (attempt === 1) res.write('%PDF-1.4', () => res.socket.destroy())
    else res.end(WHOLE_BODY)
  })
  let calls = 0
  const { body } = await download(url, {
    documentTimeout: undefined,
    gotOpts: {
      retry: { limit: 1, backoffLimit: 1, noise: 0 },
      hooks: {
        beforeRequest: [
          async () => {
            if (++calls > 1) await new Promise(resolve => setTimeout(resolve, FETCH_TIMEOUT * 2))
          }
        ]
      }
    }
  })
  t.is(requests.length, 2)
  t.is(body, WHOLE_BODY)
})
