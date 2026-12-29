'use strict'

const test = require('ava').default

const createHtml = require('../../src/html')

const EMPTY_HTML = '<html><head></head><body></body></html>'

const DATE_SELECTOR = [
  'meta[name="date" i]',
  'meta[name="article:published_time" i]',
  'meta[property="article:published_time" i]'
].join(', ')

const dates = ({ html = EMPTY_HTML, headers = {} }) =>
  createHtml({ url: 'https://kikobeats.com', html, headers })(DATE_SELECTOR)
    .map((_, el) => `${el.name}:${el.attribs.name ?? el.attribs.property}=${el.attribs.content}`)
    .get()

test('do not infer a date from response headers', t => {
  const headers = {
    age: '1884',
    date: 'Sat, 05 Aug 2023 09:43:59 GMT',
    'last-modified': 'Fri, 04 Aug 2023 21:10:56 GMT'
  }

  t.deepEqual(dates({ headers }), [])
})

test('preserve a date present in the markup', t => {
  const html =
    '<html><head><meta name="date" content="2020-01-01T00:00:00.000Z"></head><body></body></html>'

  t.deepEqual(dates({ html }), ['meta:date=2020-01-01T00:00:00.000Z'])
})

test('do not use the fragment as fallback title', t => {
  const title = url => createHtml({ url, html: EMPTY_HTML, headers: {} })('title').text()

  t.is(title('https://kikobeats.com/image.png#hello'), 'image.png')
  t.is(title('https://kikobeats.com/page#/route/section'), 'page')
  t.is(title('https://kikobeats.com/#hello'), 'kikobeats.com')
})

test('a stray surrogate in appended markup becomes a replacement character', t => {
  const stray = '\udc00\udc00\ud83d\ude00'
  const clean = '\ufffd\ufffd\ud83d\ude00'
  const $ = createHtml({
    url: 'https://kikobeats.com',
    html: EMPTY_HTML,
    headers: {},
    pdfMeta: { title: stray },
    styles: `a{content:"${stray}"}`,
    scripts: `"script ${stray}"`,
    modules: `"module ${stray}"`,
    hide: `.hide-${stray}`,
    remove: `.remove-${stray}`
  })
  const output = $.html()

  t.is($('title').text(), clean)
  for (const markup of ['a{content:"', '"script ', '"module ', '.hide-', '.remove-']) {
    t.true(output.includes(`${markup}${clean}`), markup)
  }
})
