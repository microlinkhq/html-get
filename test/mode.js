'use strict'

const { getBrowserContext, runServer, test } = require('./helpers')

const getHTML = require('../src')

const NO_RETRY = { retry: { limit: 0 } }

const failingBrowserless =
  (onEvaluate = []) =>
    () => ({
      evaluate: () => async url => {
        onEvaluate.push(url)
        throw new Error('empty response')
      }
    })

test('`{ prerender: true }`', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>.</title>')
  })
  const { stats } = await getHTML(url, {
    getBrowserless: () => getBrowserContext(t)
  })
  t.is(stats.mode, 'prerender')
})

test('`{ prerender: false }`', async t => {
  const url = 'https://example.com'
  const { stats } = await getHTML(url, {
    prerender: false,
    getBrowserless: () => getBrowserContext(t)
  })
  t.is(stats.mode, 'fetch')
})

test("`{ prerender: 'auto' }`", async t => {
  const url = 'https://google.com'
  const { stats } = await getHTML(url, {
    getBrowserless: () => getBrowserContext(t),
    puppeteerOpts: { adblock: false }
  })
  t.is(stats.mode, 'fetch')
})

test('prerender 4xx falls back to a successful fetch', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>About Us</title>')
  })

  const blockedBrowserless = () => ({
    evaluate: () => async () => ({
      headers: { 'content-type': 'text/html' },
      html: '<html><title>ERROR: The request could not be satisfied</title></html>',
      mode: 'prerender',
      url: String(url),
      statusCode: 403,
      redirects: []
    })
  })

  const { stats, html, statusCode } = await getHTML(String(url), {
    prerender: true,
    getBrowserless: blockedBrowserless
  })

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 200)
  t.true(html.includes('About Us'))
})

test('prerender 4xx is kept when fetch is also unsuccessful', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 403
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>blocked</title>')
  })

  const blockedBrowserless = () => ({
    evaluate: () => async () => ({
      headers: { 'content-type': 'text/html' },
      html: '<html><title>ERROR: The request could not be satisfied</title></html>',
      mode: 'prerender',
      url: String(url),
      statusCode: 403,
      redirects: []
    })
  })

  const { stats, html, statusCode } = await getHTML(String(url), {
    prerender: true,
    getBrowserless: blockedBrowserless
  })

  t.is(stats.mode, 'prerender')
  t.is(statusCode, 403)
  t.true(html.includes('The request could not be satisfied'))
})

test('a failed prerender keeps the headers and the body of the http error the fetch got', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 403
    res.setHeader('cf-mitigated', 'challenge')
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>Canva</title>')
  })

  const emptyBrowserless = () => ({
    evaluate: () => async () => {
      throw new Error('empty response')
    }
  })

  const { stats, headers, statusCode, html, errorHtml } = await getHTML(String(url), {
    prerender: true,
    getBrowserless: emptyBrowserless
  })

  t.is(stats.mode, 'prerender')
  t.is(statusCode, 403)
  t.is(headers['cf-mitigated'], 'challenge')
  t.false(html.includes('Canva'))
  t.true(errorHtml.includes('<title>Canva</title>'))
})

test('a failed prerender falls back to a successful fetch', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.setHeader('x-from-fetch', 'yes')
    res.end('<!doctype html><title>Fetched</title>')
  })

  const emptyBrowserless = () => ({
    evaluate: () => async () => {
      throw new Error('empty response')
    }
  })

  const { stats, html, headers, statusCode } = await getHTML(String(url), {
    prerender: true,
    getBrowserless: emptyBrowserless
  })

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 200)
  t.is(headers['x-from-fetch'], 'yes')
  t.true(html.includes('Fetched'))
})

test.skip('prerender error fallback into fetch mode', async t => {
  const url =
    'https://www.sportsnet.ca/hockey/nhl/leafs-john-tavares-return-new-york-hope-positive/'
  const { stats, html } = await getHTML(url, {
    prerender: true,
    getBrowserless: () => getBrowserContext(t),
    puppeteerOpts: { adblock: false }
  })
  t.true(!!html)
  t.is(stats.mode, 'fetch')
})

test('a fetch answered with an http error keeps its body apart from the html', async t => {
  const blockPage =
    '<!doctype html><title>Attention Required! | Cloudflare</title><h1 data-translate="block_headline">Sorry, you have been blocked</h1>'
  const url = await runServer(t, (_, res) => {
    res.statusCode = 403
    res.setHeader('content-type', 'text/html')
    res.end(blockPage)
  })

  const { stats, html, errorHtml, statusCode } = await getHTML(String(url), { prerender: false })

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 403)
  t.false(html.includes('block_headline'))
  t.true(errorHtml.includes('data-translate="block_headline"'))
})

test('a fetch answered with a 404 answers its page as the html', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 404
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>File:Conservatori Girl.jpg - Wikipedia</title>')
  })

  const { stats, html, errorHtml, statusCode } = await getHTML(String(url), {
    prerender: false
  })

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 404)
  t.true(html.includes('<title>File:Conservatori Girl.jpg - Wikipedia</title>'))
  t.true(errorHtml.includes('<title>File:Conservatori Girl.jpg - Wikipedia</title>'))
})

test('a failed prerender answers the 404 page the fetch got', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 404
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>Not here</title>')
  })

  const { stats, statusCode, html } = await getHTML(String(url), {
    prerender: true,
    getBrowserless: failingBrowserless()
  })

  t.is(stats.mode, 'fetch')
  t.is(statusCode, 404)
  t.true(html.includes('<title>Not here</title>'))
})

test('a fetch answered with an empty 404 has no html', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 404
    res.setHeader('content-type', 'text/html')
    res.end()
  })

  const { stats, html, statusCode } = await getHTML(String(url), {
    prerender: true,
    getBrowserless: failingBrowserless()
  })

  t.is(stats.mode, 'prerender')
  t.is(statusCode, 404)
  t.true(html.includes('<body></body>'))
})

for (const [prerender, getMode, attempts] of [
  [true, undefined, 1],
  ['auto', () => 'fetch', 0]
]) {
  test(`a 404 page with shadow DOM is not retried with \`{ prerender: ${prerender} }\``, async t => {
    const url = await runServer(t, (_, res) => {
      res.statusCode = 404
      res.setHeader('content-type', 'text/html')
      res.end('<!doctype html><title>Not here</title><not-found></not-found>')
    })
    const onEvaluate = []

    const { stats, html } = await getHTML(String(url), {
      prerender,
      getMode,
      getBrowserless: failingBrowserless(onEvaluate)
    })

    t.is(onEvaluate.length, attempts)
    t.true(stats.shadowDOM)
    t.true(html.includes('<title>Not here</title>'))
  })
}

test('a 404 the fetch accepted is still retried for its shadow DOM', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 404
    res.setHeader('content-type', 'text/html')
    res.end('<!doctype html><title>Not here</title><not-found></not-found>')
  })
  const onEvaluate = []

  await getHTML(String(url), {
    getMode: () => 'fetch',
    getBrowserless: failingBrowserless(onEvaluate),
    gotOpts: { throwHttpErrors: false }
  })

  t.is(onEvaluate.length, 1)
})

test('a prerendered page with shadow DOM is not prerendered again', async t => {
  const url = await runServer(t, (_, res) => res.end())
  const onEvaluate = []
  const prerenderedBrowserless = () => ({
    evaluate: () => async target => {
      onEvaluate.push(target)
      return {
        headers: { 'content-type': 'text/html' },
        html: '<!doctype html><title>x</title><my-app></my-app>',
        mode: 'prerender',
        url: target,
        statusCode: 200,
        redirects: []
      }
    }
  })

  await getHTML(String(url), { prerender: true, getBrowserless: prerenderedBrowserless })

  t.is(onEvaluate.length, 1)
})

test('a fetch answered with an empty http error has no error html', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 500
    res.end()
  })

  const result = await getHTML(String(url), { prerender: false, gotOpts: NO_RETRY })

  t.is(result.statusCode, 500)
  t.false('errorHtml' in result)
})

test('a fetch that never got an answer has no error html', async t => {
  const result = await getHTML('http://127.0.0.1:1/', { prerender: false, gotOpts: NO_RETRY })

  t.is(result.statusCode, undefined)
  t.false('errorHtml' in result)
})

test('a fetch answered with an http error over the body limit has no error html', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 403
    res.setHeader('content-type', 'text/html')
    res.end(`<!doctype html><title>blocked</title>${'x'.repeat(1024)}`)
  })

  const result = await getHTML(String(url), { prerender: false, maxBodySize: 64 })

  t.is(result.statusCode, 403)
  t.false('errorHtml' in result)
})

test('a document answered with an http error is bound by the document limit', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 403
    res.setHeader('content-type', 'application/pdf')
    res.end(`<!doctype html><title>blocked</title>${'x'.repeat(1024)}`)
  })
  const fetchDocument = opts =>
    getHTML(String(url), { prerender: false, mutool: false, maxBodySize: 64, ...opts })

  const underDocumentLimit = await fetchDocument({ maxDocumentSize: 4096 })
  const overDocumentLimit = await fetchDocument({ maxDocumentSize: 64 })

  t.true(underDocumentLimit.errorHtml.includes('<title>blocked</title>'))
  t.is(overDocumentLimit.statusCode, 403)
  t.false('errorHtml' in overDocumentLimit)
})

test('a fetch answered with an http error that cannot be decoded has no error html', async t => {
  const url = await runServer(t, (_, res) => {
    res.statusCode = 403
    res.setHeader('content-type', 'text/html; charset=x-unknown-charset')
    res.end('<!doctype html><title>blocked</title>')
  })

  const result = await getHTML(String(url), { prerender: false })

  t.is(result.statusCode, 403)
  t.false('errorHtml' in result)
})
