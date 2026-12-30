'use strict'

const { createRequire } = require('module')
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

const pdfPage = pdfMeta =>
  createHtml({
    url: 'https://kikobeats.com/paper.pdf',
    html: '',
    headers: { 'content-type': 'application/pdf' },
    pdfMeta
  })

const requireFromCheerio = createRequire(require.resolve('cheerio'))
const tokenizers = new Set(
  [require, requireFromCheerio].map(load => load('parse5').Tokenizer.prototype)
)

const parsedLength = build => {
  let length = 0
  const restores = [...tokenizers].map(tokenizer => {
    const { write } = tokenizer
    tokenizer.write = function (chunk, ...args) {
      length += chunk.length
      return write.call(this, chunk, ...args)
    }
    return () => {
      tokenizer.write = write
    }
  })
  try {
    build()
  } finally {
    restores.forEach(restore => restore())
  }
  return length
}

test('the value of a pdf meta tag is never parsed as html', t => {
  const keys = [
    'title',
    'author',
    'authors',
    'description',
    'publisher',
    'date',
    'image',
    'logo',
    'lang'
  ]
  const pdfMeta = size => Object.fromEntries(keys.map(key => [key, 'a'.repeat(size)]))
  const short = parsedLength(() => pdfPage(pdfMeta(1)))

  t.true(short > 0)
  t.is(
    parsedLength(() => pdfPage(pdfMeta(10000))),
    short
  )
})

test('a pdf title and meta tag hold the value an html parser would read', t => {
  const description = 'a & b &amp; "c" <d> \r\n e \r f \0 g \udc00'
  const title = 'P & "Q" </title> \r\n \0 \udc00'
  const head = pdfPage({ title, description, image: 'data:image/png;base64,AA==' })('head').html()
  const parsedTitle = 'P &amp; "Q" &lt;/title&gt; \n \ufffd \ufffd'
  const content = 'a &amp; b &amp;amp; &quot;c&quot; <d> \n e \n f \ufffd g \ufffd'

  t.is(
    head,
    `<title>${parsedTitle}</title>` +
      '<meta property="og:site_name" content="kikobeats.com">' +
      '<link rel="canonical" href="https://kikobeats.com/paper.pdf">' +
      '<meta property="og:title" content="P &amp; &quot;Q&quot; </title> \n \ufffd \ufffd">' +
      `<meta name="description" content="${content}">` +
      `<meta property="og:description" content="${content}">` +
      '<meta property="og:image" content="data:image/png;base64,AA==">'
  )
})
