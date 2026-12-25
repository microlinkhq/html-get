'use strict'

const { once } = require('events')
const { runServer, test } = require('./helpers')

const pageRequest = require('../src/page-request')
const getHTML = require('../src')

const MEGABYTE = 1024 * 1024
const HTML = '<!doctype html><title>.</title>'

const immediateRetry = { limit: 1, calculateDelay: ({ computedValue }) => computedValue && 1 }

const runFlakyServer = (t, state) =>
  runServer(t, (_, res) => {
    res.statusCode = ++state.hits === 1 ? 503 : 200
    res.setHeader('content-type', 'text/html')
    res.end(HTML)
  })

test('afterResponse hooks see every attempt once', async t => {
  const state = { hits: 0 }
  const url = await runFlakyServer(t, state)
  const seen = []

  const res = await pageRequest(String(url), {
    retry: immediateRetry,
    hooks: {
      afterResponse: [
        response => {
          seen.push(response.statusCode)
          return response
        }
      ]
    }
  }).response

  t.is(res.statusCode, 200)
  t.is(res.body.toString(), HTML)
  t.deepEqual(seen, [503, 200])
  t.is(state.hits, 2)
})

test('an afterResponse hook can retry with other options', async t => {
  const seen = []
  const url = await runServer(t, (req, res) => {
    seen.push(req.headers.authorization)
    res.statusCode = req.headers.authorization ? 200 : 401
    res.end('ok')
  })

  const res = await pageRequest(String(url), {
    retry: 0,
    hooks: {
      afterResponse: [
        (response, retry) =>
          response.statusCode === 401 ? retry({ headers: { authorization: 'fresh' } }) : response
      ]
    }
  }).response

  t.is(res.statusCode, 200)
  t.deepEqual(seen, [undefined, 'fresh'])
})

test('an http error reaches beforeError with the body the hooks saw', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 403
    res.end('denied')
  })
  const order = []

  const error = await t.throwsAsync(
    pageRequest(String(url), {
      retry: 0,
      hooks: {
        afterResponse: [
          response => {
            order.push(`afterResponse ${response.body}`)
            return response
          }
        ],
        beforeError: [
          error => {
            order.push(`beforeError ${error.response.body}`)
            return error
          }
        ]
      }
    }).response
  )

  t.is(error.response.statusCode, 403)
  t.deepEqual(order, ['afterResponse denied', 'beforeError denied'])
})

test('a retry-after past the limit answers the error without retrying', async t => {
  let hits = 0
  const url = await runServer(t, (_, res) => {
    hits++
    res.writeHead(503, { 'retry-after': '3600' }).end('busy')
  })

  const error = await t.throwsAsync(pageRequest(String(url), { retry: 1, timeout: 2000 }).response)

  t.is(hits, 1)
  t.is(error.response.body.toString(), 'busy')
})

test('cancel closes the connection', async t => {
  let closed
  const url = await runServer(t, (_, res) => {
    closed = once(res, 'close')
    res.write(HTML)
  })
  const req = pageRequest(String(url), { retry: 0 })
  req.on('response', () => req.cancel())

  await t.throwsAsync(req.response, { message: 'The request was cancelled' })
  await closed
  t.pass()
})

test('invalid options reject', async t => {
  await t.throwsAsync(pageRequest('https://example.com', { timeout: 'soon' }).response)
})

for (const statusCode of [200, 403]) {
  test(`a 100MB ${statusCode} is cut at maxBodySize`, async t => {
    const chunk = Buffer.alloc(64 * 1024, 'x')
    let sent = 0
    const url = await runServer(t, async (_, res) => {
      res.statusCode = statusCode
      res.setHeader('content-type', 'text/html')
      while (!res.destroyed && sent < 100 * MEGABYTE) {
        sent += chunk.length
        if (!res.write(chunk)) await Promise.race([once(res, 'drain'), once(res, 'close')])
      }
      res.end()
    })

    const result = await getHTML(String(url), {
      prerender: false,
      maxBodySize: MEGABYTE,
      gotOpts: { retry: { limit: 0 } }
    })

    t.is(result.statusCode, statusCode)
    t.true(sent < 20 * MEGABYTE, `server sent ${sent} bytes`)
  })
}
