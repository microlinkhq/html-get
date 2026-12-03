'use strict'

const { createGzip, constants } = require('zlib')
const { runServer, test } = require('./helpers')

const getHTML = require('../src')

const FETCH_TIMEOUT = 500

const HEAD =
  '<!doctype html><html><head>' +
  '<title>Stalled post</title>' +
  '<meta property="og:description" content="The head arrived before the stall">' +
  '<meta property="og:image" content="https://example.com/cover.png">' +
  '</head><body><p>first paragraph'

const runStalledServer = (t, head) =>
  runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    if (head) res.write(head)
    else res.flushHeaders()
  })

const failedBrowserless = () => ({
  evaluate: () => async () => {
    throw new Error('empty response')
  }
})

test('fetch keeps the html read before the body stalls', async t => {
  const url = await runStalledServer(t, HEAD)

  const { html, statusCode, partial, stats } = await getHTML(String(url), {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT }
  })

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

  const { html, partial } = await getHTML(String(url), {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT }
  })

  t.true(partial)
  t.true(html.includes('The head arrived before the stall'))
  t.true(html.includes('https://example.com/cover.png'))
})

test('a failed prerender keeps the html its fetch read before the body stalled', async t => {
  const url = await runStalledServer(t, HEAD)

  const { html, statusCode, partial, stats } = await getHTML(String(url), {
    prerender: true,
    getBrowserless: failedBrowserless,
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

  const result = await getHTML(String(url), {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT }
  })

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
    puppeteerOpts: { timeout: FETCH_TIMEOUT * 2 }
  })

  t.is(result.stats.mode, 'prerender')
  t.is(result.statusCode, 200)
  t.false('partial' in result)
  t.false(result.html.includes('og:description'))
})

test('a complete response is not marked as partial', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(`${HEAD}</p></body></html>`)
  })

  const result = await getHTML(String(url), {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT }
  })

  t.is(result.statusCode, 200)
  t.false('partial' in result)
  t.true(result.html.includes('The head arrived before the stall'))
})
