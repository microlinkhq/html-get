'use strict'

const { setTimeout: sleep } = require('timers/promises')
const { getBrowserContext, runServer, test } = require('./helpers')
const cheerio = require('cheerio')

const NEVER_RENDERED = require('../src/never-rendered')
const { visibleTextLength } = require('../src/visible-text')
const getHTML = require('..')

const MIN_VISIBLE_TEXT = 100

const AMPLE_TIMEOUT = 30000

const SHORT_TIMEOUT = 1000

const puppeteerTimeout = timeout => ({ puppeteerOpts: { adblock: false, timeout } })

const RENDERED_TEXT = 'Rendered by the app. '.repeat(10)

const FALLBACK_TEXT = 'You need to enable JavaScript to run this app. '.repeat(10)

const APP_SHELL = `<!DOCTYPE html>
<html>
<head>
  <title>App</title>
</head>
<body>
  <style>.app::before { content: "${FALLBACK_TEXT}" }</style>
  <noscript>${FALLBACK_TEXT}</noscript>
  <template><p>${FALLBACK_TEXT}</p></template>
  <div id="root"></div>
  <script>
    document.getElementById('root').innerHTML = '<h1>App</h1><p>${RENDERED_TEXT}</p>'
  </script>
</body>
</html>`

const CUSTOM_ELEMENT_SHELL = APP_SHELL.replace('<div id="root"></div>', '<app-root></app-root>')

const SERVER_RENDERED = `<!DOCTYPE html>
<html>
<head><title>Article</title></head>
<body>
  <h1>Article</h1>
  <p>${'Written by the server. '.repeat(10)}</p>
  <script>document.body.dataset.scripted = 'true'</script>
</body>
</html>`

const serve = (t, body, { contentType = 'text/html', statusCode = 200 } = {}) =>
  runServer(t, (_, res) => {
    res.statusCode = statusCode
    if (contentType) res.setHeader('content-type', contentType)
    res.end(body)
  })

const countingBrowser = t => {
  const browser = { loads: 0 }
  browser.getBrowserless = () => {
    browser.loads++
    return getBrowserContext(t)
  }
  return browser
}

const fetchFirst = (url, browser, opts) =>
  getHTML(String(url), {
    prerender: 'auto',
    getMode: () => 'fetch',
    getBrowserless: browser.getBrowserless,
    ...puppeteerTimeout(AMPLE_TIMEOUT),
    ...opts
  })

test('a fetched page with less visible text than `minVisibleText` is loaded with prerender', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, APP_SHELL), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'prerender')
  t.true(result.stats.lacksText)
  t.true(result.html.includes('Rendered by the app.'))
  t.is(browser.loads, 1)
})

test('without `minVisibleText` a fetched page with no visible text stays fetched', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, APP_SHELL), browser)

  t.is(result.stats.mode, 'fetch')
  t.false('lacksText' in result.stats)
  t.true(result.html.includes('<div id="root"></div>'))
  t.is(browser.loads, 0)
})

test('a fetched page with enough visible text opens no browser', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, SERVER_RENDERED), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'fetch')
  t.false(result.stats.lacksText)
  t.true(result.html.includes('Written by the server.'))
  t.is(browser.loads, 0)
})

test('a fetched page with exactly `minVisibleText` visible characters opens no browser', async t => {
  const browser = countingBrowser(t)
  const page = `<!DOCTYPE html><html><body><p>${'a'.repeat(MIN_VISIBLE_TEXT)}</p></body></html>`
  const result = await fetchFirst(await serve(t, page), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'fetch')
  t.false(result.stats.lacksText)
  t.is(browser.loads, 0)
})

test('a fetched page one character short of `minVisibleText` is loaded with prerender', async t => {
  const browser = countingBrowser(t)
  const page = `<!DOCTYPE html><html><body><p>${'a'.repeat(MIN_VISIBLE_TEXT - 1)}</p></body></html>`
  const result = await fetchFirst(await serve(t, page), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.true(result.stats.lacksText)
  t.is(browser.loads, 1)
})

test('whitespace is not visible text', async t => {
  const browser = countingBrowser(t)
  const padded = APP_SHELL.replace(
    '<div id="root"></div>',
    `<div id="root">${' \n\t'.repeat(200)}</div>`
  )
  const result = await fetchFirst(await serve(t, padded), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'prerender')
  t.is(browser.loads, 1)
})

test('`prerender: false` keeps a fetched page with no visible text', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, APP_SHELL), browser, {
    prerender: false,
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'fetch')
  t.true(result.stats.lacksText)
  t.is(browser.loads, 0)
})

test('a response that is not an HTML page is not loaded with prerender', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, 'binary', { contentType: 'image/png' }), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'fetch')
  t.false(result.stats.lacksText)
  t.is(browser.loads, 0)
})

for (const statusCode of [404, 500]) {
  test(`a fetched ${statusCode} with no visible text is not loaded with prerender`, async t => {
    const browser = countingBrowser(t)
    const result = await fetchFirst(await serve(t, APP_SHELL, { statusCode }), browser, {
      minVisibleText: MIN_VISIBLE_TEXT,
      gotOpts: { retry: { limit: 0 } }
    })

    t.is(result.stats.mode, 'fetch')
    t.is(result.statusCode, statusCode)
    t.false(result.stats.lacksText)
    t.is(browser.loads, 0)
  })
}

test('an error answer the caller does not throw on is not loaded with prerender', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, APP_SHELL, { statusCode: 500 }), browser, {
    minVisibleText: MIN_VISIBLE_TEXT,
    gotOpts: { retry: { limit: 0 }, throwHttpErrors: false }
  })

  t.is(result.statusCode, 500)
  t.false(result.stats.lacksText)
  t.is(browser.loads, 0)
})

test('a page cut before its end is not loaded with prerender', async t => {
  const browser = countingBrowser(t)
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.flushHeaders()
    res.write('<!DOCTYPE html><html><body><div id="root">', () => res.socket.destroy())
  })
  const result = await fetchFirst(url, browser, {
    minVisibleText: MIN_VISIBLE_TEXT,
    gotOpts: { retry: { limit: 0 } }
  })

  t.is(result.stats.mode, 'fetch')
  t.true(result.partial)
  t.false(result.stats.lacksText)
  t.is(browser.loads, 0)
})

test('a page whose prerender failed is not loaded a second time for its text', async t => {
  let loads = 0
  const failingBrowserless = () => {
    loads++
    return { evaluate: () => () => Promise.reject(new Error('the browser failed')) }
  }
  const result = await getHTML(String(await serve(t, APP_SHELL)), {
    prerender: 'auto',
    getMode: () => 'prerender',
    getBrowserless: failingBrowserless,
    puppeteerOpts: { adblock: false },
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'fetch')
  t.false(result.stats.lacksText)
  t.is(loads, 1)
})

test('the fetched page is kept when the prerender for its text answers an error', async t => {
  const url = await serve(t, APP_SHELL)
  const blockedBrowserless = () => ({
    evaluate: () => async () => ({
      headers: { 'content-type': 'text/html' },
      html: '<html><title>Access denied</title></html>',
      mode: 'prerender',
      url: String(url),
      statusCode: 403,
      redirects: []
    })
  })
  const result = await getHTML(String(url), {
    prerender: 'auto',
    getMode: () => 'fetch',
    getBrowserless: blockedBrowserless,
    puppeteerOpts: { adblock: false },
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'fetch')
  t.is(result.statusCode, 200)
  t.true(result.stats.lacksText)
  t.true(result.html.includes('<div id="root"></div>'))
  t.false(result.html.includes('Access denied'))
})

const scriptedShell = script => `<!DOCTYPE html>
<html>
<head><title>App</title></head>
<body>
  <div id="root">Short post.</div>
  <script>${script}</script>
</body>
</html>`

const LOGIN_WALL = scriptedShell("document.getElementById('root').textContent = 'Log in.'")

const SAME_TEXT = scriptedShell("document.body.dataset.scripted = 'true'")

const SOME_MORE_TEXT = scriptedShell(
  "document.getElementById('root').textContent = 'Short post. And its first reply.'"
)

test('the fetched page is kept when the prerender for its text shows less text', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, LOGIN_WALL), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'fetch')
  t.true(result.stats.lacksText)
  t.true(result.html.includes('<div id="root">Short post.</div>'))
  t.is(browser.loads, 1)
})

test('the fetched page is kept when the prerender for its text shows the same text', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, SAME_TEXT), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'fetch')
  t.false(result.html.includes('data-scripted'))
  t.is(browser.loads, 1)
})

test('a prerender that shows more text is the answer, under the minimum too', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, SOME_MORE_TEXT), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'prerender')
  t.true(result.stats.lacksText)
  t.true(result.html.includes('And its first reply.</div>'))
})

test('a page with a custom element keeps its prerender whatever text it shows', async t => {
  const browser = countingBrowser(t)
  const withCustomElement = LOGIN_WALL.replace(
    '<div id="root">',
    '<app-root></app-root><div id="root">'
  )
  const result = await fetchFirst(await serve(t, withCustomElement), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.is(result.stats.mode, 'prerender')
  t.true(result.html.includes('>Log in.</div>'))
})

const fetchWithStub = (url, getBrowserless, opts) =>
  fetchFirst(url, { getBrowserless }, { minVisibleText: MIN_VISIBLE_TEXT, ...opts })

const renderedPayload = url => ({
  headers: { 'content-type': 'text/html' },
  html: `<html><body><p>${RENDERED_TEXT}</p></body></html>`,
  mode: 'prerender',
  url: String(url),
  statusCode: 200,
  redirects: []
})

const askedAbout = answer => {
  const asked = []
  const acceptRenderedText = rendered => {
    asked.push(rendered)
    return answer
  }
  return { asked, acceptRenderedText }
}

test('a prerender for the text of a page that `acceptRenderedText` refuses keeps the fetched page', async t => {
  const browser = countingBrowser(t)
  const { asked, acceptRenderedText } = askedAbout(false)
  const result = await fetchFirst(await serve(t, APP_SHELL), browser, {
    minVisibleText: MIN_VISIBLE_TEXT,
    acceptRenderedText
  })

  t.is(result.stats.mode, 'fetch')
  t.true(result.stats.lacksText)
  t.true(result.html.includes('<div id="root"></div>'))
  t.is(browser.loads, 1)
  t.is(asked.length, 1)
})

test('a prerender for the text of a page that `acceptRenderedText` accepts later is the answer', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, APP_SHELL), browser, {
    minVisibleText: MIN_VISIBLE_TEXT,
    acceptRenderedText: async () => true
  })

  t.is(result.stats.mode, 'prerender')
  t.true(result.html.includes('Rendered by the app.'))
})

test('a prerender for the text of a page that `acceptRenderedText` refuses later keeps the fetched page', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, APP_SHELL), browser, {
    minVisibleText: MIN_VISIBLE_TEXT,
    acceptRenderedText: async () => false
  })

  t.is(result.stats.mode, 'fetch')
  t.true(result.html.includes('<div id="root"></div>'))
})

test('`acceptRenderedText` is asked about the loaded page', async t => {
  const browser = countingBrowser(t)
  const { asked, acceptRenderedText } = askedAbout(true)
  const url = await serve(t, APP_SHELL)
  await fetchFirst(url, browser, { minVisibleText: MIN_VISIBLE_TEXT, acceptRenderedText })

  const [rendered] = asked
  t.is(rendered.url, String(url))
  t.is(rendered.statusCode, 200)
  t.is(rendered.headers['content-type'], 'text/html')
  t.deepEqual(rendered.redirects, [])
  t.true(rendered.html.includes('Rendered by the app.'))
  t.true(rendered.$('#root p').text().startsWith('Rendered by the app.'))
})

test('`acceptRenderedText` is not asked about a prerender that shows no more text', async t => {
  const browser = countingBrowser(t)
  const { asked, acceptRenderedText } = askedAbout(true)
  const result = await fetchFirst(await serve(t, SAME_TEXT), browser, {
    minVisibleText: MIN_VISIBLE_TEXT,
    acceptRenderedText
  })

  t.is(result.stats.mode, 'fetch')
  t.is(browser.loads, 1)
  t.is(asked.length, 0)
})

test('`acceptRenderedText` is not asked about a page loaded for its custom element', async t => {
  const browser = countingBrowser(t)
  const { asked, acceptRenderedText } = askedAbout(false)
  const result = await fetchFirst(await serve(t, CUSTOM_ELEMENT_SHELL), browser, {
    minVisibleText: MIN_VISIBLE_TEXT,
    acceptRenderedText
  })

  t.is(result.stats.mode, 'prerender')
  t.is(asked.length, 0)
})

test('`acceptRenderedText` is not asked without `minVisibleText`', async t => {
  const browser = countingBrowser(t)
  const { asked, acceptRenderedText } = askedAbout(false)
  const result = await fetchFirst(await serve(t, CUSTOM_ELEMENT_SHELL), browser, {
    acceptRenderedText
  })

  t.is(result.stats.mode, 'prerender')
  t.is(asked.length, 0)
})

const recordingBrowserless = (url, loads) => () => ({
  evaluate: (_, opts) => async () => {
    loads.push(opts.timeout)
    return renderedPayload(url)
  }
})

const FETCH_DELAY = 300

const serveSlowly = (t, body) =>
  runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    setTimeout(() => res.end(body), FETCH_DELAY)
  })

test('the prerender for the text of a page gets the time its fetch left', async t => {
  const url = await serveSlowly(t, APP_SHELL)
  const loads = []
  const timeout = 5000
  const result = await fetchWithStub(
    url,
    recordingBrowserless(url, loads),
    puppeteerTimeout(timeout)
  )

  t.is(result.stats.mode, 'prerender')
  t.is(loads.length, 1)
  t.true(loads[0] <= timeout - FETCH_DELAY, `the load got ${loads[0]}ms`)
  t.true(loads[0] > 0)
})

test('no prerender for the text of a page starts once its timeout is spent', async t => {
  const url = await serveSlowly(t, APP_SHELL)
  const loads = []
  const result = await fetchWithStub(url, recordingBrowserless(url, loads), {
    ...puppeteerTimeout(FETCH_DELAY / 2),
    gotOpts: { timeout: { request: 5000 } }
  })

  t.is(result.stats.mode, 'fetch')
  t.true(result.stats.lacksText)
  t.deepEqual(loads, [])
})

test('the prerender of a page with a custom element keeps its whole timeout', async t => {
  const url = await serveSlowly(t, CUSTOM_ELEMENT_SHELL)
  const loads = []
  const timeout = 5000
  await fetchWithStub(url, recordingBrowserless(url, loads), puppeteerTimeout(timeout))

  t.deepEqual(loads, [timeout])
})

const NEVER = new Promise(() => {})

const LOAD_TIMEOUT = 10000

const countingHits = async (t, body) => {
  const server = { hits: 0 }
  server.url = await runServer(t, (_, res) => {
    server.hits++
    res.setHeader('content-type', 'text/html')
    res.end(body)
  })
  return server
}

const stubBrowserless = evaluate => () => ({ evaluate: () => evaluate })

const failingBrowserless = stubBrowserless(async () => {
  throw new Error('Navigation failed')
})

const slowBrowserless = (url, delay) =>
  stubBrowserless(() => new Promise(resolve => setTimeout(resolve, delay, renderedPayload(url))))

const answering = statusCode => url =>
  stubBrowserless(async () => ({ ...renderedPayload(url), statusCode }))

const UNUSABLE_LOADS = [
  ['answers a 403', answering(403)],
  ['answers a 503', answering(503)],
  ['fails', () => failingBrowserless],
  ['outlives its timeout', () => stubBrowserless(() => NEVER)]
]

for (const [outcome, getBrowserless] of UNUSABLE_LOADS) {
  test(`\`acceptRenderedText\` is not asked about a prerender that ${outcome}`, async t => {
    const url = await serve(t, APP_SHELL)
    const { asked, acceptRenderedText } = askedAbout(true)
    const result = await fetchWithStub(url, getBrowserless(url), {
      ...puppeteerTimeout(SHORT_TIMEOUT),
      acceptRenderedText
    })

    t.is(result.stats.mode, 'fetch')
    t.is(result.statusCode, 200)
    t.is(asked.length, 0)
  })
}

test('the time `acceptRenderedText` takes is not part of the prerender timeout', async t => {
  const url = await serve(t, APP_SHELL)
  const result = await fetchWithStub(url, recordingBrowserless(url, []), {
    ...puppeteerTimeout(SHORT_TIMEOUT),
    acceptRenderedText: () => sleep(SHORT_TIMEOUT * 1.5, true)
  })

  t.is(result.stats.mode, 'prerender')
})

const FAILURES = [
  [
    'throws',
    () => {
      throw new Error('refused to judge')
    }
  ],
  ['rejects', async () => Promise.reject(new Error('refused to judge'))]
]

for (const [failure, acceptRenderedText] of FAILURES) {
  test(`the request is rejected when \`acceptRenderedText\` ${failure}`, async t => {
    const url = await serve(t, APP_SHELL)
    await t.throwsAsync(fetchWithStub(url, recordingBrowserless(url, []), { acceptRenderedText }), {
      message: 'refused to judge'
    })
  })
}

for (const [name, getBrowserless] of [
  ['a browser that never arrives', () => NEVER],
  ['a load that never ends', stubBrowserless(() => NEVER)]
]) {
  test(`the load for the text of a page is dropped when its time ends: ${name}`, async t => {
    const url = await serve(t, APP_SHELL)
    let asked = 0
    const result = await fetchWithStub(
      url,
      () => {
        asked++
        return getBrowserless()
      },
      puppeteerTimeout(LOAD_TIMEOUT)
    )

    t.is(asked, 1)
    t.is(result.stats.mode, 'fetch')
    t.true(result.stats.lacksText)
    t.true(result.html.includes('<div id="root"></div>'))
    t.true(result.stats.timing >= LOAD_TIMEOUT / 2, `answered at ${result.stats.timing}ms`)
    t.true(result.stats.timing < LOAD_TIMEOUT * 3, `answered at ${result.stats.timing}ms`)
  })
}

test('a browser that arrives after the load for text was dropped opens no page', async t => {
  const url = await serve(t, APP_SHELL)
  let pages = 0
  let arrival
  await fetchWithStub(
    url,
    () =>
      (arrival = new Promise(resolve =>
        setTimeout(resolve, LOAD_TIMEOUT * 1.5, {
          evaluate: () => {
            pages++
            return async () => renderedPayload(url)
          }
        })
      )),
    puppeteerTimeout(LOAD_TIMEOUT)
  )
  await arrival

  t.is(pages, 0)
})

for (const [name, body] of [
  ['text', APP_SHELL],
  ['a custom element', CUSTOM_ELEMENT_SHELL]
]) {
  test(`the fetched page is kept when the load for ${name} is over \`maxBodySize\``, async t => {
    const url = await serve(t, body)
    const rendered = { ...renderedPayload(url), html: 'a'.repeat(body.length * 2) }
    const result = await fetchWithStub(
      url,
      stubBrowserless(async () => rendered),
      { maxBodySize: body.length + 1 }
    )

    t.is(result.stats.mode, 'fetch')
    t.true(result.html.includes('<title>App</title>'))
  })
}

test('a failed load with no fallback fetch answers an empty prerender', async t => {
  const url = await serve(t, APP_SHELL)
  const content = await getHTML.getContent(String(url), 'prerender', {
    fetchFallback: false,
    getBrowserless: failingBrowserless
  })

  t.is(content.mode, 'prerender')
  t.is(content.url, String(url))
  t.is(content.$('body').text(), '')
})

test('visible text is counted up to the limit', t => {
  const $ = cheerio.load(`<body><p>${'a'.repeat(MIN_VISIBLE_TEXT)}</p></body>`)

  t.is(visibleTextLength($, 10), 10)
  t.is(visibleTextLength($, MIN_VISIBLE_TEXT * 2), MIN_VISIBLE_TEXT)
})

test('the load of a page with a custom element is not dropped when its time ends', async t => {
  const url = await serve(t, CUSTOM_ELEMENT_SHELL)
  const result = await fetchWithStub(
    url,
    slowBrowserless(url, LOAD_TIMEOUT * 1.5),
    puppeteerTimeout(LOAD_TIMEOUT)
  )

  t.is(result.stats.mode, 'prerender')
})

for (const [name, body] of [
  ['text', APP_SHELL],
  ['a custom element', CUSTOM_ELEMENT_SHELL]
]) {
  test(`a page loaded for ${name} is fetched once, also when the load fails`, async t => {
    const server = await countingHits(t, body)
    const result = await fetchWithStub(server.url, failingBrowserless, { rewriteUrls: true })

    t.is(result.stats.mode, 'fetch')
    t.true(result.html.includes('<title>App</title>'))
    t.is(server.hits, 1)
  })
}

test('the load for the text of a page gets the default timeout without `puppeteerOpts`', async t => {
  const url = await serve(t, APP_SHELL)
  const loads = []
  await fetchWithStub(url, recordingBrowserless(url, loads), { puppeteerOpts: undefined })

  t.is(loads.length, 1)
  t.true(loads[0] > 0 && loads[0] <= getHTML.REQ_TIMEOUT, `the load got ${loads[0]}ms`)
})

test('an unbounded timeout does not drop the load for the text of a page', async t => {
  const url = await serve(t, APP_SHELL)
  const result = await fetchWithStub(url, slowBrowserless(url, 100), {
    puppeteerOpts: { adblock: false, timeout: Infinity }
  })

  t.is(result.stats.mode, 'prerender')
})

test('the load for the text of a page keeps the other `puppeteerOpts`', async t => {
  const url = await serve(t, APP_SHELL)
  const received = []
  await fetchWithStub(
    url,
    stubBrowserless(async (_, opts) => {
      received.push(opts)
      return renderedPayload(url)
    })
  )

  t.is(received[0].adblock, false)
})

test('an error of the load for the text of a page reaches the caller', async t => {
  const url = await serve(t, APP_SHELL)

  await t.throwsAsync(
    fetchWithStub(
      url,
      stubBrowserless(async () => ({ ...renderedPayload(url), url: undefined }))
    ),
    { instanceOf: TypeError }
  )
})

const isCounted = markup => visibleTextLength(cheerio.load(`<body>${markup}</body>`), 1) > 0

const VOID_TAGS = new Set(['area', 'base', 'basefont', 'link', 'meta', 'param', 'source', 'track'])

const FALLBACK_TAGS = ['audio', 'canvas', 'iframe', 'meter', 'progress', 'video']

const UNSHOWN_MARKUP = [
  ...NEVER_RENDERED.map(tag => tag.toLowerCase())
    .filter(tag => !VOID_TAGS.has(tag))
    .concat(FALLBACK_TAGS)
    .map(tag => `<${tag}>text</${tag}>`),
  '<svg><desc>text</desc></svg>',
  '<svg><metadata>text</metadata></svg>',
  '<svg><title>text</title></svg>',
  '<div hidden>text</div>',
  '<div hidden="until-found"><p>text</p></div>',
  '<div style="display: none">text</div>',
  '<div style="color: red; DISPLAY:none !important">text</div>',
  '<dialog>text</dialog>',
  '<div style="content-visibility: hidden">text</div>',
  '<template shadowrootmode="nope"><p>text</p></template>',
  '<p>&zwnj;&#8203;&shy;&nbsp;</p>',
  '<!-- text -->'
]

const SHOWN_MARKUP = [
  'text',
  '<div aria-hidden="true">text</div>',
  '<div data-hidden>text</div>',
  '<div style="display: block">text</div>',
  '<div style="visibility: hidden"><p style="visibility: visible">text</p></div>',
  '<div style="--display: none">text</div>',
  '<dialog open>text</dialog>',
  '<details><summary></summary>text</details>',
  '<object>text</object>',
  '<div><template shadowrootmode="open"><p>text</p></template></div>',
  '<div><template shadowrootmode="closed">text</template></div>',
  '<svg><text>text</text></svg>'
]

for (const markup of UNSHOWN_MARKUP) {
  test(`text the browser does not show is not counted: ${markup}`, t => {
    t.false(isCounted(markup))
  })
}

for (const markup of SHOWN_MARKUP) {
  test(`text the browser shows is counted: ${markup}`, t => {
    t.true(isCounted(markup))
  })
}

test('a hidden `<body>` has no visible text', t => {
  t.is(visibleTextLength(cheerio.load('<body hidden><p>text</p></body>'), 1), 0)
})

for (const contentType of [false, 'application/xhtml+xml']) {
  test(`an app shell answered with content-type ${contentType} is loaded with prerender`, async t => {
    const browser = countingBrowser(t)
    const result = await fetchFirst(await serve(t, APP_SHELL, { contentType }), browser, {
      minVisibleText: MIN_VISIBLE_TEXT
    })

    t.true(result.stats.lacksText)
    t.is(browser.loads, 1)
  })
}

test('a response with no content-type that is not HTML is not loaded with prerender', async t => {
  const browser = countingBrowser(t)
  const url = await serve(t, Buffer.from([0, 1, 2, 3]), { contentType: false })
  const result = await fetchFirst(url, browser, { minVisibleText: MIN_VISIBLE_TEXT })

  t.false(result.stats.lacksText)
  t.is(browser.loads, 0)
})

test('a `206` with no visible text is not loaded with prerender', async t => {
  const browser = countingBrowser(t)
  const result = await fetchFirst(await serve(t, APP_SHELL, { statusCode: 206 }), browser, {
    minVisibleText: MIN_VISIBLE_TEXT
  })

  t.false(result.stats.lacksText)
  t.is(browser.loads, 0)
})

test('a page cut before its first byte is not loaded with prerender', async t => {
  const browser = countingBrowser(t)
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.flushHeaders()
    setTimeout(() => res.socket.destroy(), 50)
  })
  const result = await fetchFirst(url, browser, {
    minVisibleText: MIN_VISIBLE_TEXT,
    gotOpts: { retry: { limit: 0 } }
  })

  t.is(result.statusCode, 200)
  t.false(result.stats.lacksText)
  t.is(browser.loads, 0)
})

const NOT_SNIFFED_AS_HTML = {
  xml: '<?xml version="1.0"?><feed></feed>',
  svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
}

for (const [name, body] of Object.entries(NOT_SNIFFED_AS_HTML)) {
  test(`${name} with no content-type is not loaded with prerender`, async t => {
    const browser = countingBrowser(t)
    const url = await serve(t, body, { contentType: false })
    const result = await fetchFirst(url, browser, { minVisibleText: MIN_VISIBLE_TEXT })

    t.false(result.stats.lacksText)
    t.is(browser.loads, 0)
  })
}

test('a converted document with no content-type is not loaded with prerender', async t => {
  const browser = countingBrowser(t)
  const url = await serve(t, 'document', { contentType: false })
  const result = await fetchFirst(`${url}file.docx`, browser, {
    minVisibleText: MIN_VISIBLE_TEXT,
    pandoc: async () => '<!DOCTYPE html><html><body><p>short</p></body></html>'
  })

  t.true(result.html.includes('short'))
  t.false(result.stats.lacksText)
  t.false('isHtmlPage' in result)
  t.is(browser.loads, 0)
})

test('`getContent` returns nothing about the visible text', async t => {
  const url = await serve(t, APP_SHELL)
  const content = await getHTML.getContent(String(url), 'fetch', {
    toEncode: body => String(body)
  })

  t.false('isHtmlPage' in content)
})
