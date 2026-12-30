'use strict'

const cheerio = require('cheerio')

const { getBrowserContext, runServer, test } = require('./helpers')

const getHTML = require('..')
const readMarkedPage = require('../src/mark-hidden')

const PRERENDER_TIMEOUT = 30000
const BUSY_PAGE_TIMEOUT = 10000
const BUSY_TIME = BUSY_PAGE_TIMEOUT * 2

const toDocument = (body, head = '') =>
  `<!DOCTYPE html><html><head>${head}</head><body>${body}</body></html>`

const serve = (t, body, head) =>
  runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(toDocument(body, head))
  })

const prerender = async (t, body, head, timeout = PRERENDER_TIMEOUT) => {
  const url = await serve(t, body, head)
  const { html, stats } = await getHTML(String(url), {
    prerender: true,
    getBrowserless: () => getBrowserContext(t),
    puppeteerOpts: { adblock: false, timeout }
  })
  t.is(stats.mode, 'prerender')
  return cheerio.load(html)
}

const isHidden = ($, selector) => $(selector).attr('hidden') !== undefined

const withPage = async (t, html) => {
  const browserless = await getBrowserContext(t)
  const page = await browserless.page()
  t.teardown(() => page.close())
  await page.setContent(html)
  return page
}

const mark = async (t, body, head) => {
  const page = await withPage(t, toDocument(body, head))
  const { html } = await readMarkedPage(page)
  return cheerio.load(html)
}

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
  const $ = await mark(
    t,
    `${ARTICLE}<div id="banner" class="cookie-bar">We use cookies.</div>`,
    '<style>.cookie-bar { display: none }</style>'
  )
  t.true(isHidden($, '#banner'))
  t.false(isHidden($, '#content'))
})

test('an element with visibility hidden is marked hidden', async t => {
  const $ = await mark(
    t,
    `${ARTICLE}<div id="banner" style="visibility:hidden">We use cookies.</div>`
  )
  t.true(isHidden($, '#banner'))
})

test('a fully transparent element is marked hidden', async t => {
  const $ = await mark(t, `${ARTICLE}<div id="banner" style="opacity:0">We use cookies.</div>`)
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
  const $ = await mark(
    t,
    `${ARTICLE}<div id="banner" style="display:none"><p id="notice">We use <b>cookies</b>.</p></div>`
  )
  t.true(isHidden($, '#banner'))
  t.false(isHidden($, '#notice'))
  t.false(isHidden($, 'b'))
})

test('a display contents wrapper is walked into, not marked', async t => {
  const $ = await mark(
    t,
    `<div id="wrapper" style="display:contents">${ARTICLE}<div id="banner" style="display:none">We use cookies.</div></div>`
  )
  t.false(isHidden($, '#wrapper'))
  t.false(isHidden($, '#content'))
  t.true(isHidden($, '#banner'))
})

test('a visibility hidden element with a visible descendant is walked into, not marked', async t => {
  const $ = await mark(
    t,
    `${ARTICLE}<div id="parent" style="visibility:hidden">Hidden text<p id="shown" style="visibility:visible">Shown text</p><p id="note">Hidden note</p></div>`
  )
  t.false(isHidden($, '#parent'))
  t.false(isHidden($, '#shown'))
  t.true(isHidden($, '#note'))
  t.is($('#parent > span[hidden]').text(), 'Hidden text')
  t.is(
    $('#parent')
      .contents()
      .filter((_, node) => node.type === 'text').length,
    0
  )
})

test('whitespace beside a visible descendant is not wrapped', async t => {
  const $ = await mark(
    t,
    `${ARTICLE}<div id="parent" style="visibility:hidden">\n  <p id="shown" style="visibility:visible">Shown text</p>\n</div>`
  )
  t.is($('[hidden]').length, 0)
})

test('a display contents wrapper keeps its own text unwrapped', async t => {
  const $ = await mark(t, `<div id="wrapper" style="display:contents">Wrapper text${ARTICLE}</div>`)
  t.is($('[hidden]').length, 0)
})

test('a transparent element is marked even when a descendant sets visibility visible', async t => {
  const $ = await mark(
    t,
    `${ARTICLE}<div id="banner" style="opacity:0;visibility:hidden"><p id="notice" style="visibility:visible">We use cookies.</p></div>`
  )
  t.true(isHidden($, '#banner'))
  t.false(isHidden($, '#notice'))
})

test('visible content is left untouched', async t => {
  const $ = await mark(t, ARTICLE)
  t.is($('[hidden]').length, 0)
  t.is($('#content').text(), 'The article everyone came to read.')
})

test('nothing is marked when the body itself is hidden', async t => {
  const $ = await mark(
    t,
    `${ARTICLE}<div id="banner" style="display:none">We use cookies.</div>`,
    '<style>body { visibility: hidden }</style>'
  )
  t.is($('[hidden]').length, 0)
})

test('elements that are never rendered are not marked', async t => {
  const $ = await mark(
    t,
    `${ARTICLE}<map name="m"><area id="area" href="/"></map><base id="base" href="/"><basefont id="basefont"><datalist id="datalist"><option>a</option></datalist><link id="link" rel="author" href="/"><meta id="meta" itemprop="x" content="y"><noembed id="noembed">noembed</noembed><noframes id="noframes">noframes</noframes><noscript id="noscript">Enable JavaScript</noscript><object><param id="param" name="a" value="b"></object><ruby>漢<rp id="rp">(</rp><rt>kan</rt><rp>)</rp></ruby><script id="script">window.ready = true</script><video><source id="source" src="/a.mp4"><track id="track" src="/a.vtt"></video><style id="style">p { color: black }</style><template id="template"><p>row</p></template><title id="title">Title</title>`
  )
  t.deepEqual(
    $('[hidden]')
      .map((_, element) => element.tagName)
      .get(),
    []
  )
})

test('options inside a visible select are not marked', async t => {
  const $ = await mark(
    t,
    `${ARTICLE}<select id="lang"><option>English</option><option>Español</option></select>`
  )
  t.false(isHidden($, '#lang'))
  t.is($('option[hidden]').length, 0)
})

test('svg internals are not marked', async t => {
  const $ = await mark(
    t,
    `${ARTICLE}<svg id="icon" width="10" height="10"><defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/></svg>`
  )
  t.is($('[hidden]').length, 0)
})

test('a hidden svg or math element is marked hidden', async t => {
  const $ = await mark(
    t,
    `${ARTICLE}<svg id="sprite" style="display:none"><symbol id="s"><path d="M0 0h1"/></symbol></svg><math id="formula" style="display:none"><mi>x</mi></math>`
  )
  t.true(isHidden($, '#sprite'))
  t.true(isHidden($, '#formula'))
  t.is($('[hidden]').length, 2)
})

const SHADOW_CARD = `<script>
customElements.define('x-card', class extends HTMLElement {
  connectedCallback () {
    if (this.shadowRoot) return
    this.attachShadow({ mode: 'open' }).innerHTML =
      'Card title<div class="card"><p class="shown">Shadow text</p><p class="gone" style="display:none">Shadow hidden</p>' +
      '<div class="veil" style="visibility:hidden">Veil text<span class="peek" style="visibility:visible">Peek</span></div><slot></slot></div>'
  }
})
customElements.define('x-frame', class extends HTMLElement {
  connectedCallback () {
    if (this.shadowRoot) return
    this.attachShadow({ mode: 'open' }).innerHTML = '<section class="frame"><x-card></x-card></section>'
  }
})
customElements.define('x-veil', class extends HTMLElement {
  connectedCallback () {
    if (this.shadowRoot) return
    this.attachShadow({ mode: 'open' }).innerHTML =
      'Veiled text<p class="shown" style="visibility:visible">Shadow text</p>'
  }
})
</script>`

test('visible shadow content is not marked and hidden shadow content is', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<x-card><b id="slotted">Slotted text</b></x-card>`,
    SHADOW_CARD
  )
  t.is($('x-card').contents().first().text(), 'Card title')
  t.is($('x-card .shown').text(), 'Shadow text')
  t.false(isHidden($, 'x-card .card'))
  t.false(isHidden($, 'x-card .shown'))
  t.false(isHidden($, '#slotted'))
  t.true(isHidden($, 'x-card .gone'))
  t.false(isHidden($, 'x-card .veil'))
  t.false(isHidden($, 'x-card .peek'))
  t.is($('x-card .veil > span[hidden]').text(), 'Veil text')
  t.is($('[hidden]').length, 2)
})

test('nested shadow content is marked through every host', async t => {
  const $ = await prerender(t, `${ARTICLE}<x-frame></x-frame>`, SHADOW_CARD)
  t.is($('x-frame .shown').text(), 'Shadow text')
  t.false(isHidden($, 'x-frame .frame'))
  t.false(isHidden($, 'x-frame .shown'))
  t.true(isHidden($, 'x-frame .gone'))
  t.is($('x-frame .veil > span[hidden]').text(), 'Veil text')
  t.is($('[hidden]').length, 2)
})

test('a visibility hidden host with visible shadow content is walked into', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<x-veil id="veil" style="visibility:hidden"></x-veil>`,
    SHADOW_CARD
  )
  t.false(isHidden($, '#veil'))
  t.false(isHidden($, '#veil .shown'))
  t.is($('#veil > span[hidden]').text(), 'Veiled text')
})

test('a visibility hidden wrapper around visible shadow content is walked into', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<div id="cover" style="visibility:hidden">Cover text<x-veil></x-veil></div>`,
    SHADOW_CARD
  )
  t.false(isHidden($, '#cover'))
  t.false(isHidden($, 'x-veil'))
  t.false(isHidden($, 'x-veil .shown'))
  t.is($('#cover > span[hidden]').text(), 'Cover text')
  t.is($('x-veil > span[hidden]').text(), 'Veiled text')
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

test('a document without a body marks nothing', async t => {
  const page = await withPage(t, toDocument('<p>x</p>'))
  await page.evaluate(() => document.body.remove())
  t.is((await readMarkedPage(page)).marked, 0)
})

test('the number of marked elements is returned', async t => {
  const page = await withPage(
    t,
    toDocument(
      `${ARTICLE}<div style="display:none">a</div><div style="display:none">b</div><div style="visibility:hidden">c<b style="visibility:visible">d</b>e</div>`
    )
  )
  t.is((await readMarkedPage(page)).marked, 4)
})

const countVisibilityChecks = page =>
  page.evaluate(() => {
    const { prototype } = window.Element
    const { checkVisibility } = prototype
    window.visibilityChecks = 0
    prototype.checkVisibility = function (...args) {
      window.visibilityChecks++
      return checkVisibility.apply(this, args)
    }
  })

test('nested visibility hidden wrappers are scanned once', async t => {
  const depth = 100
  let html = '<p id="leaf" style="visibility:visible">Shown text</p>'
  for (let level = 0; level < depth; level++) html = `<div><span>x</span>${html}</div>`
  const page = await withPage(t, toDocument(`<div style="visibility:hidden">${html}</div>`))
  await countVisibilityChecks(page)
  t.is((await readMarkedPage(page)).marked, depth)
  const elements = await page.evaluate(() => document.body.querySelectorAll('*').length)
  const checks = await page.evaluate(() => window.visibilityChecks)
  t.true(checks <= 3 * elements, `${checks} checks for ${elements} elements`)
})

test('a display none subtree is not scanned', async t => {
  const page = await withPage(
    t,
    toDocument(`<div style="display:none">${'<p>x</p>'.repeat(100)}</div>`)
  )
  await countVisibilityChecks(page)
  t.is((await readMarkedPage(page)).marked, 1)
  t.is(await page.evaluate(() => window.visibilityChecks), 2)
})

const unflattenedHost = light =>
  toDocument(`${ARTICLE}<div id="host">${light}</div><script>
document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = '<p style="display:none">Shadow hidden</p><slot></slot>'
</script>`)

test('a shadow tree is not mapped onto light content with another shape', async t => {
  const page = await withPage(t, unflattenedHost('<p>Light</p><slot></slot><b>Extra</b>'))
  t.is((await readMarkedPage(page)).marked, 0)
})

test('a shadow tree is not mapped onto light content with other tags', async t => {
  const page = await withPage(t, unflattenedHost('<b>Slotted</b><i>More</i>'))
  t.is((await readMarkedPage(page)).marked, 0)
})

test('a shadow tree is not mapped onto original light content with the same tags', async t => {
  const page = await withPage(t, unflattenedHost('<p id="visible">Light</p><slot></slot>'))
  t.is((await readMarkedPage(page)).marked, 0)
})

test('text slotted from an unflattened visibility hidden host is not wrapped', async t => {
  const page = await withPage(
    t,
    toDocument(`${ARTICLE}<div id="host" style="visibility:hidden">Slotted text</div><script>
document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = '<p style="visibility:visible"><slot></slot></p>'
</script>`)
  )
  t.is((await readMarkedPage(page)).marked, 0)
})

test('a visibility hidden host with a visible slotted child is not marked', async t => {
  const page = await withPage(
    t,
    toDocument(`${ARTICLE}<div id="host" style="visibility:hidden"><b style="visibility:visible">Slotted</b></div><script>
document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>'
</script>`)
  )
  t.is((await readMarkedPage(page)).marked, 0)
})

test('the html is the one page.content gives', async t => {
  const page = await withPage(
    t,
    `<!-- before --><!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd"><html lang="en"><head><title>a &amp; b</title></head><body>${ARTICLE}<div style="display:none">x</div><pre>\n\n1 < 2</pre></body></html><!-- after -->`
  )
  const { html, marked } = await readMarkedPage(page)
  t.is(marked, 1)
  t.is(html, await page.content())
})

test('a page that breaks the marking keeps its html', async t => {
  const page = await withPage(t, toDocument(ARTICLE))
  await page.evaluate(() => {
    document.createTreeWalker = () => {
      throw new TypeError('not supported')
    }
  })
  const { html, marked } = await readMarkedPage(page)
  t.is(marked, undefined)
  t.is(html, await page.content())
})

test('a page that navigates while it is read answers the new document', async t => {
  const page = {
    evaluate: async () => {
      throw new Error('Execution context was destroyed')
    },
    content: async () => ARTICLE
  }
  t.deepEqual(await readMarkedPage(page), { html: ARTICLE })
})

test('a page that gets busy once its elements are marked is still prerendered', async t => {
  const $ = await prerender(
    t,
    `${ARTICLE}<div id="banner" style="display:none">We use cookies.</div><script>
const { port1, port2 } = new MessageChannel()
port1.onmessage = () => {
  const end = Date.now() + ${BUSY_TIME}
  while (Date.now() < end) {}
}
new MutationObserver(() => port2.postMessage(null)).observe(document.body, {
  subtree: true,
  attributeFilter: ['hidden']
})
</script>`,
    undefined,
    BUSY_PAGE_TIMEOUT
  )
  t.true(isHidden($, '#banner'))
  t.false(isHidden($, '#content'))
})
