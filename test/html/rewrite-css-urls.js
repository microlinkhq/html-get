'use strict'

const execall = require('execall')
const test = require('ava').default

const { prettyHtml } = require('../helpers')

const html = (...args) => require('../../src/html')(...args).html()

test("don't modify html markup", t => {
  const output = html({
    rewriteUrls: true,
    url: 'https://www.rubiomonocoatusa.com/blogs/blog/how-to-apply-oil-plus-2c-to-furniture',
    html: `<!DOCTYPE html>
<html>
<head>
  <style>body { background: url(//cdn.shopify.com/s/files/1/0260/4810/2497/articles/Applying-Oil-Plus-2C-to-a-table_600x.jpg?v=1616464305) }</style>
  <meta property="og:image" content="http://cdn.shopify.com/s/files/1/0260/4810/2497/articles/Applying-Oil-Plus-2C-to-a-table_600x.jpg?v=1616464305">
</head>
<body></body>
</html>`,
    headers: {
      'content-type': 'text/html; charset=utf-8'
    }
  })

  t.snapshot(prettyHtml(output))
})

test('rewrites relative URLs inside stylesheet', t => {
  const output = html({
    rewriteUrls: true,
    url: 'https://kikobeats.com',
    html: `
    <html lang="en">
      <body>
        <div style="background-image: url(/images/microlink.jpg)"></div>
        <div style="background-image: url(/images/microlink.jpg)"></div>
      </body>
    </html>
    `,
    headers: {
      'content-type': 'text/html; charset=utf-8'
    }
  })

  const results = execall(/https:\/\/kikobeats.com\/images\/microlink\.jpg/g, output)

  t.is(results.length, 2)
  t.snapshot(prettyHtml(output))
})

test('rewrites non-root-relative CSS URLs', t => {
  const output = html({
    rewriteUrls: true,
    url: 'https://example.com/blog/post',
    html: `
    <html lang="en">
      <head>
        <style>
          .hero { background: url(images/bg.jpg) }
          .icon { background: url(./icons/star.png) }
          .logo { background: url(../assets/logo.svg) }
        </style>
      </head>
      <body></body>
    </html>
    `,
    headers: {
      'content-type': 'text/html; charset=utf-8'
    }
  })

  t.true(output.includes('https://example.com/blog/images/bg.jpg'))
  t.true(output.includes('https://example.com/blog/icons/star.png'))
  t.true(output.includes('https://example.com/assets/logo.svg'))
  t.snapshot(prettyHtml(output))
})

test('an empty css url is not rewritten into the page url', t => {
  const page = 'https://example.com/dir/page?id=1'
  const $ = require('../../src/html')({
    rewriteUrls: true,
    url: page,
    html: `<!DOCTYPE html><html><head><style>
      .a { background: url() }
      .b { background: url( ) }
      .c { background: url("") }
      .d { background: url('') }
      .e { background: url(" ") }
      .f { background: url( "" ) }
      .g { background: url(/x.png) }
    </style></head><body>
      <div style="background:url()"></div>
      <span style="background:url(&quot;&quot;)"></span>
    </body></html>`,
    headers: { 'content-type': 'text/html; charset=utf-8' }
  })
  const style = $('style').html()
  for (const token of ['url()', 'url( )', 'url("")', "url('')", 'url(" ")', 'url( "" )']) {
    t.true(style.includes(token), token)
  }
  t.false(style.includes(page))
  t.true(style.includes('https://example.com/x.png'))
  t.is($('div').attr('style'), 'background:url()')
  t.is($('span').attr('style'), 'background:url("")')
})

test('a stringified undefined or null css url is not rewritten into a page path', t => {
  const tokens = ['url(undefined)', 'url(null)', 'url( null )', 'url("undefined")', "url('null')"]
  const $ = require('../../src/html')({
    rewriteUrls: true,
    url: 'https://example.com/dir/page',
    html: `<!DOCTYPE html><html><head><style>
      ${tokens.map((token, index) => `.a${index} { background: ${token} }`).join('\n')}
      .b { background: url(/docs/null) }
    </style></head><body><div style="background:url(undefined)"></div></body></html>`,
    headers: { 'content-type': 'text/html; charset=utf-8' }
  })
  const style = $('style').html()
  for (const token of tokens) t.true(style.includes(token), token)
  t.true(style.includes('url(https://example.com/docs/null)'))
  t.is($('div').attr('style'), 'background:url(undefined)')
})

const rewriteBody = body =>
  html({
    rewriteUrls: true,
    url: 'https://example.com/dir/page',
    html: `<!DOCTYPE html><html><head></head><body>${body}</body></html>`,
    headers: { 'content-type': 'text/html; charset=utf-8' }
  })

test('a style without a css url is kept as written', t => {
  const body =
    '<style>a > b { width: calc(1px + 2px) }</style><p style="width: calc(1px);  color: red">x</p>'
  t.true(rewriteBody(body).includes(body))
})

test('css urls are rewritten next to styles that have none', t => {
  const output = rewriteBody(
    '<p style="color: red">a</p><p style="background: url(../a.png)">b</p><template><p style="background: url(/b.png)">c</p></template><svg><style>a{b:url("d.png?a=1&amp;b=2")}</style><g style="fill: url(c.svg)"></g></svg>'
  )
  t.true(output.includes('<p style="color: red">a</p>'))
  t.true(output.includes('url(https://example.com/a.png)'))
  t.true(output.includes('url(https://example.com/b.png)'))
  t.true(output.includes('url(https://example.com/dir/c.svg)'))
  t.true(output.includes('a{b:url("https://example.com/dir/d.png?a=1&amp;b=2")}'), output)
})

test('a css url is rewritten whatever its case', t => {
  const output = rewriteBody('<p style="background: URL(/a.png), url(/b.png)">x</p>')
  t.true(output.includes('URL(https://example.com/a.png), url(https://example.com/b.png)'), output)
})

const rewriteStylesheet = (css, url = 'https://example.com/dir/page') =>
  require('../../src/html')({
    rewriteUrls: true,
    url,
    html: `<!DOCTYPE html><html><head><style>${css}</style></head><body></body></html>`,
    headers: { 'content-type': 'text/html; charset=utf-8' }
  })('style').html()

test('a quoted css url is resolved and stays quoted', t => {
  t.is(rewriteStylesheet('url("a.png")'), 'url("https://example.com/dir/a.png")')
  t.is(rewriteStylesheet("url('/a.png')"), "url('https://example.com/a.png')")
  t.is(rewriteStylesheet('url( "//cdn.com/a.png" )'), 'url("https://cdn.com/a.png")')
  t.is(rewriteStylesheet('url("a (1).png")'), 'url("https://example.com/dir/a%20(1).png")')
  t.is(rewriteStylesheet('url(\n  a.png\n)'), 'url(https://example.com/dir/a.png)')
})

test('a css url that needs no rewrite is kept as written', t => {
  for (const css of [
    'url("https://cdn.com/a.png")',
    "url('http://cdn.com/a.png')",
    'url( "data:image/png;base64,AA" )',
    'url("data:image/svg+xml,<svg><rect fill=\'url(#a)\'/></svg>")',
    'url(" https://cdn.com/a.png")',
    'url("a\\"b.png")',
    'url(a\\ b.png)',
    'url("a.png" crossorigin)',
    'url(a(1).png)',
    'url(a\n.png)',
    'url(a\f.png)',
    'url("a.png\f")',
    "url('a.png\f')",
    'url("a.png)',
    'url(DATA:image/svg+xml,<svg>)',
    'url("HTTPS://CDN.com/a.png")',
    'url("a.png\n")',
    "url('a.png\n')",
    'url("\\")url(a.png)")',
    "url('\\')url(a.png)')"
  ]) {
    t.is(rewriteStylesheet(css), css)
  }
})

test('a css url broken by a carriage return is kept as written', t => {
  for (const quote of ['', '"', "'"]) {
    const output = rewriteBody(
      `<p data-x style='a:url(${quote === "'" ? '&#39;' : quote}a&#13;.png)'>x</p>`
    )
    t.false(output.includes('example.com/dir/a'), output)
  }
  for (const style of ['a:url("a.png&#13;")', 'a:url(&#39;a.png&#13;&#39;)']) {
    const output = rewriteBody(`<p style='${style}'>x</p>`)
    t.false(output.includes('example.com/dir/a'), output)
  }
})

test('a css url written inside a string or a comment is kept as written', t => {
  for (const css of [
    'p::after{content:"URL(/a.png)"}',
    "p::after{content:'url(/a.png)'}",
    'p::after{content:"a \\" url(/a.png)"}',
    'p::after{content:"a \\\n url(/a.png)"}',
    "p::after{content:'a \\\n url(/a.png)'}",
    'p::after{content:"\\A\n url(/a.png)"}',
    "p::after{content:'\\00000a\f url(/a.png)'}",
    'p::after{content:"url(/a.png)',
    "p::after{content:'url(/a.png)",
    'p::after{content:"url(/a.png)\n}',
    "p::after{content:'url(/a.png)\n}",
    'a{b:url(x url(/a.png)}',
    '/* url(/a.png) */',
    "/* it's */p{content:'url(/a.png)'}",
    'p{} /* url(/a.png)'
  ]) {
    t.is(rewriteStylesheet(css), css)
  }
})

test('a css url next to a string, a comment or an escaped quote is rewritten', t => {
  for (const [prefix, suffix] of [
    ["/* it's */ a{b:", '}'],
    ['a{content:"/*";b:', '}'],
    [".w-\\[url\\(\\'x\\'\\)\\]{b:", '}'],
    [".a\\'{b:", ";c:'x'}"],
    ['.a\\"{b:', ';c:"x"}'],
    ["a{content:'it\\'s';b:", '}'],
    ["a{b:url(it's.png);c:", '}'],
    ['a{b:url(a"b.png);c:', '}'],
    ['a{b:url(")" x);c:', '}'],
    ["a{b:url( ')' x);c:", '}'],
    ["a{b:url(a\\)'.png);c:", '}'],
    ['a{content:"unterminated\n;b:', ';c:"x"}'],
    ["a{content:'unterminated\n;b:", ";c:'x'}"]
  ]) {
    t.is(
      rewriteStylesheet(`${prefix}url(/a.png)${suffix}`),
      `${prefix}url(https://example.com/a.png)${suffix}`
    )
  }
})

test('a carriage return after an escape keeps a css string open', t => {
  for (const escape of ['\\&#13;', '\\A&#13;', '\\A&#13;&#10;', '\\&#13;&#10;']) {
    for (const quote of ['"', '&#39;']) {
      const output = rewriteBody(`<p style='a:${quote}${escape} url(/a.png)${quote}'>x</p>`)
      t.false(output.includes('example.com/a.png'), output)
    }
  }
})

test('a name that only ends in url is not a css url', t => {
  for (const name of ['my', '-', '_', '1', '\u00e9', '\u00a0', '@', '#', '\\"', "\\'", '\\20 ']) {
    const css = `a{b:${name}url(*/)}`
    t.is(rewriteStylesheet(css), css, name)
  }
})

test('a css url inside a function whose name ends in url is rewritten', t => {
  t.is(
    rewriteStylesheet('a{b:myurl(x url(/a.png))}'),
    'a{b:myurl(x url(https://example.com/a.png))}'
  )
})

test('a backslash before a line break does not hide the next css url', t => {
  for (const lineBreak of ['\n', '\f']) {
    const prefix = `a{}\\${lineBreak}`
    t.is(
      rewriteStylesheet(`${prefix}url(/a.png)`),
      `${prefix}url(https://example.com/a.png)`,
      JSON.stringify(lineBreak)
    )
  }
  const output = rewriteBody("<p style='a:\\&#13;url(/a.png)'>x</p>")
  t.true(output.includes('url(https://example.com/a.png)'), output)
})

test('an unquoted css url that the browser rejects is kept as written', t => {
  for (const value of ['a b.png', 'a\tb.png', 'a\u0001.png', 'a\u000b.png', 'a\u007f.png']) {
    const css = `a{b:url(${value})}`
    t.is(rewriteStylesheet(css), css, JSON.stringify(value))
  }
})

test('only css whitespace can surround a css url', t => {
  t.is(rewriteStylesheet('url(\t a.png \t)'), 'url(https://example.com/dir/a.png)')
  t.is(rewriteStylesheet('url(\ta.png\t)'), 'url(https://example.com/dir/a.png)')
  t.is(
    rewriteStylesheet('a{b:url(\u00a0");c:url(/ok.png);d:"x"}'),
    'a{b:url(\u00a0");c:url(https://example.com/ok.png);d:"x"}'
  )
  t.is(rewriteStylesheet('url(\u00a0"a.png")'), 'url(\u00a0"a.png")')
  t.is(rewriteStylesheet("url(\u00a0'a.png')"), "url(\u00a0'a.png')")
})

test('a css url that only javascript reads as blank or absolute is resolved', t => {
  t.is(
    rewriteStylesheet('url(\u00a0http://cdn.test/a.png)'),
    'url(https://example.com/dir/%C2%A0http://cdn.test/a.png)'
  )
  t.is(rewriteStylesheet('url("\u00a0")'), 'url("https://example.com/dir/%C2%A0")')
  t.is(rewriteStylesheet('url(!data:,a)'), 'url(https://example.com/dir/!data:,a)')
  for (const css of [
    'url( http://cdn.test/a.png)',
    'url(" \tdata:,a")',
    'url("\u000b")',
    "url('\u0001 ')",
    'url("\u000bhttp://cdn.test/a.png")'
  ]) {
    t.is(rewriteStylesheet(css), css)
  }
})

test('a page url cannot break out of a rewritten css url', t => {
  const page = "https://example.com/it's(1)/page"
  t.is(rewriteStylesheet('url(a.png)', page), 'url(https://example.com/it%27s%281%29/a.png)')
  t.is(rewriteStylesheet("url('a.png')", page), "url('https://example.com/it%27s(1)/a.png')")
  t.is(rewriteStylesheet('url("a.png")', page), 'url("https://example.com/it\'s(1)/a.png")')
  t.is(rewriteStylesheet('url("a.png")', 'https://a"b.com/'), 'url("https://a%22b.com/a.png")')
  t.is(rewriteStylesheet('url(a.png)', 'https://a"b.com/'), 'url(https://a%22b.com/a.png)')
})

test('an svg style is not parsed again when no css url changes', t => {
  for (const css of ['a{}\r', 'a{b:url(https://cdn.com/a.png)}\r']) {
    const body = `<svg><style>${css.replace('\r', '&#13;')}</style></svg>`
    t.true(rewriteBody(body).includes(`<svg><style>${css}</style></svg>`), css)
  }
})

test('leave a relative css url when rewriteUrls is omitted', t => {
  const output = html({
    url: 'https://kikobeats.com',
    html: '<html><head><style>p{background:url(/b.png)}</style></head><body><p style="background:url(/c.png)"></p></body></html>',
    headers: { 'content-type': 'text/html; charset=utf-8' }
  })

  t.true(output.includes('url(/b.png)'))
  t.true(output.includes('url(/c.png)'))
  t.false(output.includes('https://kikobeats.com/b.png'))
  t.false(output.includes('https://kikobeats.com/c.png'))
})

test('a rewritten stylesheet is not parsed as html again', t => {
  const stray = '\udc00\udc00'
  const output = rewriteStylesheet(`a{b:url(/i.png)}${stray}`)

  t.is(output, `a{b:url(https://example.com/i.png)}${stray}`)
})

test('rewriting an svg style keeps its elements and escaped text', t => {
  const output = rewriteBody(
    '<svg><style>a{b:url(/i.png)}<g></g>c{d:url("/j.png?x=1&amp;y=2")}&lt;e/&gt;</style></svg>'
  )

  t.true(
    output.includes(
      '<svg><style>a{b:url(https://example.com/i.png)}c{d:url("https://example.com/j.png?x=1&amp;y=2")}&lt;e/&gt;<g></g></style></svg>'
    )
  )
})

test('an svg stylesheet split into several text nodes is read as one', t => {
  const output = rewriteBody(
    '<svg><style>a{b:url(<!--x-->/i.png)}/*<g></g>url(/j.png)*/</style></svg>'
  )

  t.true(
    output.includes(
      '<svg><style>a{b:url(https://example.com/i.png)}/*url(/j.png)*/<!--x--><g></g></style></svg>'
    )
  )
})

test('an svg style without a css url to rewrite is kept as written', t => {
  const body = '<svg><style>a{}<g></g>b{}</style></svg>'

  t.true(rewriteBody(body).includes(body))
})

test('a css url in a comment or a child element of an svg style is kept', t => {
  const body = '<svg><style><!--url(/c.png)--><g>url(/g.png)</g></style></svg>'

  t.true(rewriteBody(body).includes(body))
})

test('a tag split across svg style text nodes stays escaped once joined', t => {
  for (const namespace of ['svg', 'math']) {
    const output = rewriteBody(
      `<${namespace}><style>&lt;<!---->img src=x>url(/i.png)</style></${namespace}>`
    )

    t.true(
      output.includes(
        `<${namespace}><style>&lt;img src=x&gt;url(https://example.com/i.png)<!----></style></${namespace}>`
      )
    )
  }
})
