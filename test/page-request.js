'use strict'

const { getEventListeners, once } = require('events')
const { setImmediate } = require('timers/promises')
const { gzipSync } = require('zlib')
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

test('a custom calculateDelay that stops retrying keeps the http error and its body', async t => {
  let hits = 0
  const url = await runServer(t, (_, res) => {
    hits++
    res.writeHead(503).end('busy')
  })

  const error = await t.throwsAsync(
    pageRequest(String(url), { retry: { limit: 2, calculateDelay: () => 0 } }).response
  )

  t.is(error.name, 'HTTPError')
  t.is(error.response.body.toString(), 'busy')
  t.is(hits, 1)
})

test('afterResponse hooks see the body of a retried attempt', async t => {
  const state = { hits: 0 }
  const url = await runFlakyServer(t, state)
  const bodies = []

  await pageRequest(String(url), {
    retry: immediateRetry,
    hooks: {
      afterResponse: [
        response => {
          bodies.push(String(response.body))
          return response
        }
      ]
    }
  }).response

  t.deepEqual(bodies, [HTML, HTML])
})

test('a hook retry of a status got retries answers the retried response', async t => {
  const seen = []
  const url = await runServer(t, (req, res) => {
    seen.push(req.headers.authorization)
    res.statusCode = req.headers.authorization ? 200 : 429
    res.end('ok')
  })

  const res = await pageRequest(String(url), {
    retry: immediateRetry,
    hooks: {
      afterResponse: [
        (response, retry) =>
          response.statusCode === 429 ? retry({ headers: { authorization: 'fresh' } }) : response
      ]
    }
  }).response

  t.is(res.statusCode, 200)
  t.deepEqual(seen, [undefined, 'fresh'])
})

const retryOnce = options => (response, retry) =>
  response.statusCode === 401 ? retry(options) : response

const runGatedServer = (t, onRetry) =>
  runServer(t, (req, res) => {
    if (req.headers.authorization || req.url === '/open') return onRetry(req, res)
    res.writeHead(401).end()
  })

test('a hook retry can change the url and the timeout', async t => {
  const url = await runGatedServer(t, (_, res) => res.end('open'))

  const res = await pageRequest(String(url), {
    retry: 0,
    hooks: { afterResponse: [retryOnce({ url: String(new URL('/open', url)), timeout: 5000 })] }
  }).response

  t.is(res.body.toString(), 'open')
})

test('a hook retry can stop got throwing on its answer', async t => {
  const url = await runGatedServer(t, (_, res) => res.writeHead(403).end('denied'))

  const res = await pageRequest(String(url), {
    retry: 0,
    hooks: {
      afterResponse: [retryOnce({ headers: { authorization: 'x' }, throwHttpErrors: false })]
    }
  }).response

  t.is(res.statusCode, 403)
})

for (const preserveHooks of [true, false]) {
  test(`a hook retry with preserveHooks ${preserveHooks} runs the hooks accordingly`, async t => {
    const url = await runGatedServer(t, (_, res) => res.end('ok'))
    const seen = []

    await pageRequest(String(url), {
      retry: 0,
      hooks: {
        afterResponse: [
          (response, retry) => {
            seen.push(response.statusCode)
            return retryOnce({ headers: { authorization: 'x' }, preserveHooks })(response, retry)
          }
        ]
      }
    }).response

    t.deepEqual(seen, preserveHooks ? [401, 200] : [401])
  })
}

test('cancel closes the connection of a hook retry', async t => {
  let closed
  const url = await runGatedServer(t, (_, res) => {
    closed = once(res, 'close')
    req.cancel()
  })
  const req = pageRequest(String(url), {
    retry: 0,
    hooks: { afterResponse: [retryOnce({ headers: { authorization: 'x' } })] }
  })

  await t.throwsAsync(req.response, { message: 'The request was cancelled' })
  await closed
  t.pass()
})

test('an error thrown by a hook reaches beforeError', async t => {
  const url = await runServer(t, (_, res) => res.end('ok'))

  const error = await t.throwsAsync(
    pageRequest(String(url), {
      hooks: {
        afterResponse: [
          () => {
            throw new Error('boom')
          }
        ],
        beforeError: [
          error => {
            error.seenByHook = true
            return error
          }
        ]
      }
    }).response
  )

  t.is(error.message, 'boom')
  t.true(error.seenByHook)
})

test('an error thrown by beforeError replaces the http error', async t => {
  const url = await runServer(t, (_, res) => res.writeHead(403).end())

  await t.throwsAsync(
    pageRequest(String(url), {
      hooks: {
        beforeError: [
          () => {
            throw new Error('replaced')
          }
        ]
      }
    }).response,
    { message: 'replaced' }
  )
})

test('a followRedirect function that declines a redirect answers it', async t => {
  const url = await runServer(t, (_, res) => res.writeHead(302, { location: '/x' }).end('moved'))

  const res = await pageRequest(String(url), { followRedirect: () => false }).response

  t.is(res.statusCode, 302)
  t.is(res.body.toString(), 'moved')
})

test('a hook retry is cut at maxBodySize', async t => {
  const url = await runGatedServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(HTML + 'x'.repeat(MEGABYTE))
  })

  const result = await getHTML(String(url), {
    prerender: false,
    maxBodySize: 1024,
    gotOpts: {
      retry: 0,
      hooks: { afterResponse: [retryOnce({ headers: { authorization: 'x' } })] }
    }
  })

  t.is(result.statusCode, 200)
  t.true(Buffer.byteLength(result.html) < MEGABYTE)
})

test('a 304 is not an http error', async t => {
  const url = await runServer(t, (_, res) => res.writeHead(304).end())

  const res = await pageRequest(String(url), {}).response

  t.is(res.statusCode, 304)
})

test('a redirect that is not followed is not an http error', async t => {
  const url = await runServer(t, (_, res) => res.writeHead(302, { location: '/x' }).end())

  const res = await pageRequest(String(url), { followRedirect: false }).response

  t.is(res.statusCode, 302)
})

test('a hook retry that asks for http errors still runs the preserved hooks', async t => {
  const url = await runGatedServer(t, (_, res) => res.writeHead(403).end())
  const seen = []

  await t.throwsAsync(
    pageRequest(String(url), {
      retry: 0,
      hooks: {
        afterResponse: [
          (response, retry) => {
            seen.push(response.statusCode)
            const options = { headers: { authorization: 'x' }, throwHttpErrors: true }
            return retryOnce({ ...options, preserveHooks: true })(response, retry)
          }
        ]
      }
    }).response
  )

  t.deepEqual(seen, [401, 403])
})

test('a got retry after a hook retry does not apply the hook options again', async t => {
  const seen = []
  let hits = 0
  const url = await runServer(t, (req, res) => {
    seen.push(req.url)
    if (req.url === '/') return res.writeHead(401).end()
    if (req.url === '/a') return res.writeHead(302, { location: '/b' }).end()
    res.writeHead(++hits === 1 ? 503 : 200).end()
  })

  await pageRequest(String(url), {
    retry: { ...immediateRetry, limit: 2 },
    hooks: { afterResponse: [retryOnce({ url: String(new URL('/a', url)) })] }
  }).response

  t.deepEqual(seen, ['/', '/a', '/b', '/b'])
})

test('beforeError runs once for a network error', async t => {
  const url = await runServer(t, req => req.socket.destroy())
  let calls = 0

  await t.throwsAsync(
    pageRequest(String(url), {
      retry: 0,
      hooks: {
        beforeError: [
          error => {
            calls++
            return error
          }
        ]
      }
    }).response
  )

  t.is(calls, 1)
})

test('a stalled http error a hook retry does not throw on keeps what was read', async t => {
  const url = await runGatedServer(t, (_, res) => {
    res.writeHead(403, { 'content-type': 'text/html' })
    res.write(HTML)
  })

  const result = await getHTML(String(url), {
    prerender: false,
    gotOpts: {
      timeout: 1000,
      retry: 0,
      hooks: {
        afterResponse: [
          retryOnce({ headers: { authorization: 'x' }, throwHttpErrors: false, timeout: 500 })
        ]
      }
    }
  })

  t.true(result.partial)
  t.is(result.statusCode, 403)
})

test('a hook retry drops the authorization header on another origin', async t => {
  let authorization = 'unreached'
  const other = await runServer(t, (req, res) => {
    authorization = req.headers.authorization
    res.end('ok')
  })
  const url = await runServer(t, (_, res) => res.writeHead(401).end())

  await pageRequest(String(url), {
    retry: 0,
    headers: { authorization: 'secret' },
    hooks: { afterResponse: [retryOnce({ url: String(other) })] }
  }).response

  t.is(authorization, undefined)
})

test('a hook can retry without changing any option', async t => {
  let hits = 0
  const url = await runServer(t, (_, res) => {
    res.statusCode = ++hits === 1 ? 401 : 200
    res.end()
  })

  const res = await pageRequest(String(url), {
    retry: 0,
    hooks: {
      afterResponse: [(response, retry) => (response.statusCode === 401 ? retry() : response)]
    }
  }).response

  t.is(res.statusCode, 200)
})

test('cancel is safe when got refuses the options', async t => {
  const req = pageRequest('https://example.com', { url: 'https://example.com' })

  t.notThrows(() => req.cancel())
  await t.throwsAsync(req.response)
})

for (const statusCode of [503, 200]) {
  test(`throwHttpErrors false retries a ${statusCode} as got does`, async t => {
    let hits = 0
    const url = await runServer(t, (_, res) => {
      hits++
      res.writeHead(statusCode).end('busy')
    })

    const res = await pageRequest(String(url), {
      throwHttpErrors: false,
      retry: { ...immediateRetry, limit: 2 },
      hooks: {
        beforeError: [
          () => {
            throw new Error('unexpected')
          }
        ]
      }
    }).response

    t.is(res.statusCode, statusCode)
    t.is(res.body.toString(), 'busy')
    t.is(hits, statusCode === 503 ? 3 : 1)
  })
}

test('a signal aborts while a hook is pending', async t => {
  const url = await runServer(t, (_, res) => res.end('ok'))
  const controller = new AbortController()

  await t.throwsAsync(
    pageRequest(String(url), {
      signal: controller.signal,
      hooks: {
        afterResponse: [
          () => {
            controller.abort()
            return new Promise(() => {})
          }
        ]
      }
    }).response,
    { name: 'AbortError' }
  )
})

test('a signal aborts while got waits to retry', async t => {
  t.timeout(5000)
  const url = await runServer(t, (_, res) => res.writeHead(503).end())
  const controller = new AbortController()
  const request = pageRequest(String(url), {
    signal: controller.signal,
    retry: { limit: 1, calculateDelay: ({ computedValue }) => computedValue && 30000 }
  })
  request.on('response', () => setTimeout(() => controller.abort(), 100))

  await t.throwsAsync(request.response, { name: 'AbortError' })
})

test('a signal does not abort the retry it was watching before', async t => {
  const state = { hits: 0 }
  const url = await runFlakyServer(t, state)
  const { signal } = new AbortController()

  await pageRequest(String(url), { signal, retry: immediateRetry }).response
  await setImmediate()

  t.is(getEventListeners(signal, 'abort').length, 0)
})

for (const how of ['abort', 'cancel']) {
  test(`no further hook runs after ${how}`, async t => {
    const url = await runServer(t, (_, res) => res.end('ok'))
    const controller = new AbortController()
    let later = 0
    const request = pageRequest(String(url), {
      signal: controller.signal,
      hooks: {
        afterResponse: [
          response => {
            how === 'abort' ? controller.abort() : request.cancel()
            return response
          },
          response => {
            later++
            return response
          }
        ]
      }
    })

    await t.throwsAsync(request.response)
    await setImmediate()
    t.is(later, 0)
  })
}

test('a redirect a hook builds is judged by the followRedirect function', async t => {
  const url = await runServer(t, (_, res) => res.end('ok'))

  const res = await pageRequest(String(url), {
    followRedirect: () => false,
    hooks: { afterResponse: [({ request }) => ({ statusCode: 302, request })] }
  }).response

  t.is(res.statusCode, 302)
})

test('a hook retry with another signal is watched on that signal', async t => {
  const url = await runGatedServer(t, (_, res) => res.end('ok'))
  const first = new AbortController()
  const { signal } = new AbortController()

  const res = await pageRequest(String(url), {
    signal: first.signal,
    retry: 0,
    hooks: {
      afterResponse: [
        (response, retry) => {
          if (response.statusCode === 200) {
            first.abort()
            return response
          }
          return retry({ headers: { authorization: 'x' }, signal, preserveHooks: true })
        }
      ]
    }
  }).response

  t.is(res.statusCode, 200)
})

test('the signal of a hook retry aborts its pending hook', async t => {
  const url = await runGatedServer(t, (_, res) => res.end('ok'))
  const second = new AbortController()

  await t.throwsAsync(
    pageRequest(String(url), {
      signal: new AbortController().signal,
      retry: 0,
      hooks: {
        afterResponse: [
          (response, retry) => {
            if (response.statusCode !== 200) {
              const headers = { authorization: 'x' }
              return retry({ headers, signal: second.signal, preserveHooks: true })
            }
            setImmediate().then(() => second.abort())
            return new Promise(() => {})
          }
        ]
      }
    }).response,
    { name: 'AbortError' }
  )
})

test('a hook retry the hook gives up on leaves no options behind', async t => {
  const seen = []
  const url = await runServer(t, (req, res) => {
    seen.push(req.headers.authorization)
    res.writeHead(seen.length === 1 ? 503 : 200).end()
  })

  await pageRequest(String(url), {
    retry: immediateRetry,
    hooks: {
      afterResponse: [
        (response, retry) =>
          response.statusCode === 503
            ? retry({ headers: { authorization: 'abandoned' } }).catch(() => response)
            : response
      ]
    }
  }).response

  t.deepEqual(seen, [undefined, undefined])
})

test('a cached response is answered', async t => {
  const url = await runServer(t, (_, res) => {
    res.writeHead(200, { 'cache-control': 'max-age=60' }).end(HTML)
  })
  const opts = { cache: new Map() }

  await pageRequest(String(url), opts).response
  const res = await pageRequest(String(url), opts).response

  t.true(res.isFromCache)
  t.is(res.body.toString(), HTML)
})

test('the hook retry that gets through applies its own options', async t => {
  const seen = []
  const url = await runGatedServer(t, (req, res) => {
    seen.push(req.headers.authorization)
    res.end('ok')
  })

  await pageRequest(String(url), {
    retry: 0,
    hooks: {
      afterResponse: [
        async (response, retry) => {
          if (response.statusCode !== 401) return response
          const first = await retry({ headers: { authorization: 'a' } }).catch(error => error)
          await retry({ headers: { authorization: 'b' } }).catch(() => {})
          throw first
        }
      ]
    }
  }).response

  t.deepEqual(seen, ['a'])
})

test('a hook retry with options that are not an object rejects', async t => {
  t.timeout(5000)
  const url = await runServer(t, (_, res) => res.end('ok'))

  await t.throwsAsync(
    pageRequest(String(url), { hooks: { afterResponse: [(_, retry) => retry(null)] } }).response
  )
})

test('a followRedirect function is asked once', async t => {
  const url = await runServer(t, (_, res) => res.writeHead(302, { location: '/x' }).end())
  let calls = 0

  const res = await pageRequest(String(url), { followRedirect: () => ++calls > 1 }).response

  t.is(res.statusCode, 302)
  t.is(calls, 1)
})

test('a redirect got would follow but has no location is an http error', async t => {
  const url = await runServer(t, (_, res) => res.writeHead(302).end())

  await t.throwsAsync(pageRequest(String(url), { followRedirect: () => true }).response, {
    name: 'HTTPError'
  })
})

test('a settled request leaves no abort listener on its signal', async t => {
  const url = await runServer(t, (_, res) => res.end('ok'))
  const { signal } = new AbortController()

  await pageRequest(String(url), { signal }).response
  await setImmediate()

  t.is(getEventListeners(signal, 'abort').length, 0)
})

test('a decompressed response keeps its encoding and length headers', async t => {
  const body = gzipSync(HTML)
  const url = await runServer(t, (_, res) => {
    res.writeHead(200, { 'Content-Encoding': 'gzip', 'Content-Length': body.length })
    res.end(body)
  })

  const res = await pageRequest(String(url), {}).response

  t.is(res.body.toString(), HTML)
  t.is(res.headers['content-encoding'], 'gzip')
  t.is(res.headers['content-length'], String(body.length))
})

test('a chunked response gets no length or encoding header', async t => {
  const url = await runServer(t, (_, res) => {
    res.write(HTML)
    res.end()
  })

  const res = await pageRequest(String(url), {}).response

  t.false('content-length' in res.headers)
  t.false('content-encoding' in res.headers)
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
