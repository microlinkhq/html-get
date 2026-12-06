'use strict'

const cheerio = require('cheerio')

const { getBrowserContext, runServer, test } = require('./helpers')

const getHTML = require('..')
const markHidden = require('../src/mark-hidden')

const serve = (t, body, head = '') =>
  runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(`<!DOCTYPE html><html><head>${head}</head><body>${body}</body></html>`)
  })

const prerender = async (t, body, head) => {
  const url = await serve(t, body, head)
  const { html, stats } = await getHTML(String(url), {
    prerender: true,
    getBrowserless: () => getBrowserContext(t),
    puppeteerOpts: { adblock: false }
  })
  t.is(stats.mode, 'prerender')
  return cheerio.load(html)
}

const isHidden = ($, selector) => $(selector).attr('hidden') !== undefined

const ARTICLE = '<main><h1>Title</h1><p id="content">The article everyone came to read.</p></main>'

test('an element hidden with an inline style is marked hidden', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<div id="banner" style="display:none">We use cookies.</div>`
  )
  t.true(isHidden($, '#banner'))
  t.false(isHidden($, '#content'))
  t.false(isHidden($, 'main'))
})

test('an element hidden by a stylesheet rule is marked hidden', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<div id="banner" class="cookie-bar">We use cookies.</div>`,
    '<style>.cookie-bar { display: none }</style>'
  )
  t.true(isHidden($, '#banner'))
  t.false(isHidden($, '#content'))
})

test('an element with visibility hidden is marked hidden', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<div id="banner" style="visibility:hidden">We use cookies.</div>`
  )
  t.true(isHidden($, '#banner'))
})

test('a fully transparent element is marked hidden', async t => {
  const $ = await prerender(t, `${ARTICLE}<div id="banner" style="opacity:0">We use cookies.</div>`)
  t.true(isHidden($, '#banner'))
})

test('an element a script hides after load is marked hidden', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<div id="banner">We use cookies.</div><script>document.getElementById('banner').style.display = 'none'</script>`
  )
  t.true(isHidden($, '#banner'))
})

test('only the outermost hidden element is marked', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<div id="banner" style="display:none"><p id="notice">We use <b>cookies</b>.</p></div>`
  )
  t.true(isHidden($, '#banner'))
  t.false(isHidden($, '#notice'))
  t.false(isHidden($, 'b'))
})

test('a display contents wrapper is walked into, not marked', async t => {
  const $ = await prerender(
    t,
    `<div id="wrapper" style="display:contents">${ARTICLE}<div id="banner" style="display:none">We use cookies.</div></div>`
  )
  t.false(isHidden($, '#wrapper'))
  t.false(isHidden($, '#content'))
  t.true(isHidden($, '#banner'))
})

test('visible content is left untouched', async t => {
  const $ = await prerender(t, ARTICLE)
  t.is($('[hidden]').length, 0)
  t.is($('#content').text(), 'The article everyone came to read.')
})

test('nothing is marked when the body itself is hidden', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<div id="banner" style="display:none">We use cookies.</div>`,
    '<style>body { visibility: hidden }</style>'
  )
  t.is($('[hidden]').length, 0)
})

test('elements that are never rendered are not marked', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<template id="tpl"><p>row</p></template><noscript id="ns">Enable JavaScript</noscript><script id="code">window.ready = true</script><style id="css">p { color: black }</style>`
  )
  t.is($('[hidden]').length, 0)
})

test('options inside a visible select are not marked', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<select id="lang"><option>English</option><option>Español</option></select>`
  )
  t.false(isHidden($, '#lang'))
  t.is($('option[hidden]').length, 0)
})

test('svg internals are not marked', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<svg id="icon" width="10" height="10"><defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/></svg>`
  )
  t.is($('[hidden]').length, 0)
})

test('fetch mode returns the html as served', async t => {
  const url = await serve(
    t,
    `${ARTICLE}<div id="banner" style="display:none">We use cookies.</div>`
  )
  const { html, stats } = await getHTML(String(url), { prerender: false })
  t.is(stats.mode, 'fetch')
  t.false(isHidden(cheerio.load(html), '#banner'))
})

test('a page that cannot be evaluated keeps its html', async t => {
  const page = {
    evaluate: async () => {
      throw new Error('Execution context was destroyed')
    }
  }
  await t.notThrowsAsync(() => markHidden(page))
})
