'use strict'

const { getBrowserContext, runServer, prettyHtml, test } = require('./helpers')
const getHTML = require('..')

const PRERENDER_TIMEOUT = 30000

;[false, true].forEach(prerender => {
  const mode = prerender ? 'prerender' : 'fetch'
  test(`${mode} » as string`, async t => {
    const url = await runServer(t, (_, res) => res.end('<!doctype html><title>.</title>'))
    const { html } = await getHTML(url.toString(), {
      getBrowserless: () => getBrowserContext(t),
      prerender,
      puppeteerOpts: { adblock: false, animations: true }
    })

    t.is(
      prettyHtml(html),
      prettyHtml(`<!DOCTYPE html>
    <html>
      <head>
        <title>.</title>
        <link rel="canonical" href="${url.toString()}">
      </head>
      <body></body>
    </html>`)
    )
  })

  test(`${mode} » as WHATWG URL object`, async t => {
    const url = await runServer(t, (_, res) => res.end('<!doctype html><title>.</title>'))
    const { html } = await getHTML(url, {
      getBrowserless: () => getBrowserContext(t),
      prerender,
      puppeteerOpts: { adblock: false, animations: true }
    })

    t.is(
      prettyHtml(html),
      prettyHtml(`<!DOCTYPE html>
    <html>
      <head>
        <title>.</title>
        <link rel="canonical" href="${url.toString()}">
      </head>
      <body></body>
    </html>`)
    )
  })

  const runRedirectServer = t =>
    runServer(t, (req, res) => {
      const location = {
        '/one': '/two',
        '/two': '/target',
        '/own': '/target#own',
        '/empty': '/target#',
        '/empty-then-none': '/empty-mid#',
        '/empty-mid': '/target',
        '/blocked': '/denied'
      }[req.url]
      if (location) {
        res.statusCode = 302
        res.setHeader('location', location)
        return res.end()
      }
      if (req.url === '/denied') res.statusCode = 403
      res.setHeader('content-type', 'text/html')
      res.end('<!doctype html><title>.</title>')
    })

  const getFragmentResult = (t, url) =>
    getHTML(url, {
      getBrowserless: () => getBrowserContext(t),
      prerender,
      puppeteerOpts: { adblock: false, animations: true, timeout: PRERENDER_TIMEOUT }
    })

  test(`${mode} » keep the fragment`, async t => {
    const server = await runRedirectServer(t)
    const url = new URL('/target?a=1#hello', server).toString()
    const { url: resultUrl, html } = await getFragmentResult(t, url)
    t.is(resultUrl, url)
    t.true(html.includes(`<link rel="canonical" href="${url}">`))
  })

  test(`${mode} » a redirect without fragment inherits it`, async t => {
    const server = await runRedirectServer(t)
    const { url, redirects } = await getFragmentResult(t, new URL('/one#hello', server).toString())
    t.is(url, new URL('/target#hello', server).toString())
    t.deepEqual(redirects, [
      { statusCode: 302, url: new URL('/one#hello', server).toString() },
      { statusCode: 302, url: new URL('/two#hello', server).toString() }
    ])
  })

  test(`${mode} » a redirect to an error page reports the url that answered`, async t => {
    const server = await runRedirectServer(t)
    const { url, statusCode, redirects, html } = await getFragmentResult(
      t,
      new URL('/blocked', server).toString()
    )
    if (prerender) t.true(html.includes('<title>.</title>'))
    t.is(statusCode, 403)
    t.is(url, new URL('/denied', server).toString())
    t.deepEqual(redirects, [{ statusCode: 302, url: new URL('/blocked', server).toString() }])
  })

  if (prerender) {
    test('prerender » a browser failure reports the url that answered', async t => {
      const server = await runRedirectServer(t)
      const { url, statusCode, stats, redirects } = await getHTML(
        new URL('/blocked', server).toString(),
        {
          prerender: true,
          getBrowserless: () => {
            throw new Error('browser down')
          }
        }
      )
      t.is(stats.mode, 'prerender')
      t.is(statusCode, 403)
      t.is(url, new URL('/denied', server).toString())
      t.deepEqual(redirects, [{ statusCode: 302, url: new URL('/blocked', server).toString() }])
    })
  }

  test(`${mode} » a redirect with its own fragment replaces it`, async t => {
    const server = await runRedirectServer(t)
    const { url } = await getFragmentResult(t, new URL('/own#hello', server).toString())
    t.is(url, new URL('/target#own', server).toString())
  })

  test(`${mode} » a redirect with an empty fragment drops it`, async t => {
    const server = await runRedirectServer(t)
    const { url } = await getFragmentResult(t, new URL('/empty#hello', server).toString())
    t.is(url, new URL('/target#', server).toString())
    const { url: nextHopUrl } = await getFragmentResult(
      t,
      new URL('/empty-then-none#hello', server).toString()
    )
    t.is(nextHopUrl, new URL('/target', server).toString())
  })

  test(`${mode} » a redirect without any fragment stays without it`, async t => {
    const server = await runRedirectServer(t)
    const { url } = await getFragmentResult(t, new URL('/one', server).toString())
    t.is(url, new URL('/target', server).toString())
  })
})

test('fetch » user `beforeRedirect` hooks still run after inheriting the fragment', async t => {
  const server = await runServer(t, (req, res) => {
    if (req.url === '/one') {
      res.statusCode = 302
      res.setHeader('location', '/target')
      return res.end()
    }
    res.end('<!doctype html><title>.</title>')
  })
  const seen = []
  const { url } = await getHTML(new URL('/one#hello', server).toString(), {
    prerender: false,
    gotOpts: { hooks: { beforeRedirect: [options => seen.push(options.url.toString())] } }
  })
  const target = new URL('/target#hello', server).toString()
  t.is(url, target)
  t.deepEqual(seen, [target])
})

test('fetch » a falsy `beforeRedirect` hook is ignored', async t => {
  const server = await runServer(t, (req, res) => {
    if (req.url === '/one') {
      res.statusCode = 302
      res.setHeader('location', '/target')
      return res.end()
    }
    res.end('<!doctype html><title>.</title>')
  })
  const { url, statusCode } = await getHTML(new URL('/one#hello', server).toString(), {
    prerender: false,
    gotOpts: { hooks: { beforeRedirect: false } }
  })
  t.is(url, new URL('/target#hello', server).toString())
  t.is(statusCode, 200)
})

test('fetch » other got hooks still run', async t => {
  let attempts = 0
  const server = await runServer(t, (req, res) => {
    if (req.url === '/one') {
      res.statusCode = 302
      res.setHeader('location', '/flaky')
      return res.end()
    }
    if (req.url === '/flaky') {
      attempts++
      if (attempts === 1) {
        res.statusCode = 500
        return res.end('no')
      }
      res.setHeader('content-type', 'text/html')
      return res.end('<!doctype html><title>.</title>')
    }
    if (req.url === '/fail') {
      res.statusCode = 500
      return res.end('no')
    }
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>.</title>')
  })

  const seen = []
  const { url } = await getHTML(new URL('/one#hello', server).toString(), {
    prerender: false,
    gotOpts: {
      hooks: {
        init: [
          () => {
            seen.push('init')
          }
        ],
        beforeRequest: [
          () => {
            seen.push('beforeRequest')
          }
        ],
        beforeRetry: [
          () => {
            seen.push('beforeRetry')
          }
        ],
        afterResponse: [
          response => {
            seen.push('afterResponse')
            return response
          }
        ]
      }
    }
  })
  t.is(url, new URL('/flaky#hello', server).toString())
  t.true(seen.includes('init'))
  t.true(seen.includes('beforeRequest'))
  t.true(seen.includes('beforeRetry'))
  t.true(seen.includes('afterResponse'))

  const errors = []
  const failed = await getHTML(new URL('/fail', server).toString(), {
    prerender: false,
    gotOpts: {
      retry: { limit: 0 },
      hooks: {
        beforeError: [
          error => {
            errors.push(error.response.statusCode)
            return error
          }
        ]
      }
    }
  })
  t.is(failed.statusCode, 500)
  t.deepEqual(errors, [500])
})

test('fetch » a connection failure reports the requested url', async t => {
  const url = 'http://127.0.0.1:1/'
  const {
    url: resultUrl,
    statusCode,
    headers,
    stats
  } = await getHTML(url, {
    prerender: false,
    gotOpts: { retry: { limit: 0 }, timeout: { request: 1000 } }
  })
  t.is(resultUrl, url)
  t.is(statusCode, undefined)
  t.is(stats.mode, 'fetch')
  t.deepEqual(headers, {})
})

test('fetch » an http error drops the response body', async t => {
  const server = await runServer(t, (_, res) => {
    res.statusCode = 500
    res.setHeader('content-type', 'application/json')
    res.end('{"secret":true}')
  })
  const { stats, html, statusCode } = await getHTML(String(server), {
    prerender: false,
    gotOpts: { retry: { limit: 0 } }
  })
  t.is(stats.mode, 'fetch')
  t.is(statusCode, 500)
  t.false(html.includes('secret'))
  t.true(html.includes('<pre></pre>'))
})

const runRetriedRedirectServer = (t, finalStatusCode) => {
  let targetHits = 0
  return runServer(t, (req, res) => {
    if (req.url === '/start') {
      res.statusCode = 302
      res.setHeader('location', '/target')
      return res.end()
    }
    res.statusCode = ++targetHits === 1 ? 503 : finalStatusCode
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>.</title>')
  })
}

for (const finalStatusCode of [200, 503]) {
  test(`fetch » a retried redirect is listed once (final ${finalStatusCode})`, async t => {
    const server = await runRetriedRedirectServer(t, finalStatusCode)
    const start = new URL('/start', server).toString()
    const { statusCode, redirects } = await getHTML(start, {
      prerender: false,
      gotOpts: { retry: { limit: 1 } }
    })
    t.is(statusCode, finalStatusCode)
    t.deepEqual(redirects, [{ statusCode: 302, url: start }])
  })
}
