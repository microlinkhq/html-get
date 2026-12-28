'use strict'

const { execFileSync } = require('child_process')
const test = require('ava').default
const cheerio = require('cheerio')

const { runServer } = require('../helpers')
const addHtml = require('../../src/html')
const getHTML = require('../../src')

const PAGE = {
  url: 'https://example.com/blog/',
  html: '<html><head><style>p{background:url(a.png)}</style></head><body><a href="post">Post</a><p style="background:url(b.png)">Hi</p></body></html>',
  headers: { 'content-type': 'text/html; charset=utf-8' },
  rewriteUrls: true,
  rewriteHtml: true
}

const waitUntil = async predicate => {
  const started = Date.now()
  while (!predicate() && Date.now() - started < 5000) {
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

const countTurns = () => {
  let turns = 0
  let isCounting = true
  const count = () => {
    turns++
    if (isCounting) setImmediate(count)
  }
  setImmediate(count)
  return () => {
    isCounting = false
    return turns
  }
}

test('a page built in turns is the page built at once', async t => {
  t.is((await addHtml.inTurns(PAGE)).html(), addHtml(PAGE).html())
})

test('the event loop turns between the steps of a page', async t => {
  const STEPS = 4
  const turns = countTurns()
  await addHtml.inTurns(PAGE, { sliceMs: 0 })
  t.true(turns() >= STEPS)
})

test('the event loop turns while a long page is parsed', async t => {
  const PIECES = 10
  const html = `<html><body>${'<p>text</p>'.repeat(PIECES * 6000)}</body></html>`
  const turns = countTurns()
  await addHtml.inTurns({ ...PAGE, html }, { sliceMs: 0 })
  t.true(turns() >= PIECES)
})

test('a short page is built without waiting for a turn', async t => {
  const turns = countTurns()
  await addHtml.inTurns(PAGE, { sliceMs: 60_000 })
  t.is(turns(), 0)
})

test('a short page built with the default slice does not wait for a turn', t => {
  const htmlPath = require.resolve('../../src/html')
  const turns = Number(
    execFileSync(
      process.execPath,
      [
        '-e',
        `
        const addHtml = require(${JSON.stringify(htmlPath)})
        const PAGE = ${JSON.stringify(PAGE)}
        performance.now = () => 0
        let turns = 0
        let isCounting = true
        const count = () => {
          turns++
          if (isCounting) setImmediate(count)
        }
        setImmediate(count)
        addHtml.inTurns(PAGE).then(() => {
          isCounting = false
          process.stdout.write(String(turns))
        })
        `
      ],
      { encoding: 'utf8' }
    )
  )
  t.is(turns, 0)
})

const PIECE_LENGTH = 64 * 1024

for (const [name, atBoundary] of [
  ['a tag', '<section class="split">text</section>'],
  ['an entity', 'a &amp; b &notit; c'],
  ['an emoji', '😀😀😀'],
  ['a line break', 'a\r\n\r\nb'],
  ['a comment', '<!-- a -- b --><p>after</p>'],
  ['a script', '<script>if (a < b) "</p>"</script><p>after</p>'],
  ['a table', '<table>misplaced<tr><td>cell</table><p>after</p>']
]) {
  test(`${name} cut between two pieces is parsed as whole`, t => {
    const head =
      '<!DOCTYPE html><html><head><title>t</title><link rel="canonical" href="https://example.com/"><meta property="og:site_name" content="e"></head><body>'
    for (let cut = 0; cut <= atBoundary.length; cut++) {
      const filler = 'x'.repeat(PIECE_LENGTH - head.length - cut)
      const html = `${head}${filler}${atBoundary}</body></html>`
      const built = addHtml({ url: PAGE.url, headers: { 'content-type': 'text/html' }, html })
      t.is(built.html(), cheerio.load(html).html())
    }
  })
}

test('a page whose length is a multiple of the piece length is parsed as whole', t => {
  const prefix = '<!DOCTYPE html>'
  const html = `${prefix}${'x'.repeat(PIECE_LENGTH - prefix.length)}`
  t.is(html.length, PIECE_LENGTH)
  const built = addHtml({ url: PAGE.url, headers: { 'content-type': 'text/html' }, html })
  t.true(built('body').text().includes('xxx'))
})

test('a page whose length is a multiple of the piece length is written once per piece', t => {
  const htmlPath = require.resolve('../../src/html')
  const writes = execFileSync(
    process.execPath,
    [
      '-e',
      `
        const { Tokenizer } = require('parse5')
        const write = Tokenizer.prototype.write
        let pieces = 0
        let empty = 0
        Tokenizer.prototype.write = function (chunk, ...args) {
          if (chunk.length === 0) empty++
          if (chunk.length === ${PIECE_LENGTH}) pieces++
          return write.call(this, chunk, ...args)
        }
        const addHtml = require(${JSON.stringify(htmlPath)})
        const prefix = '<!DOCTYPE html>'
        const html = prefix + 'x'.repeat(${PIECE_LENGTH} - prefix.length)
        addHtml({ url: 'https://example.com/', headers: { 'content-type': 'text/html' }, html })
        process.stdout.write(pieces + ',' + empty)
        `
    ],
    { encoding: 'utf8' }
  )
  t.is(writes, '1,0')
})

test('a page that cannot be built rejects', async t => {
  await t.throwsAsync(addHtml.inTurns({ ...PAGE, headers: null }))
})

test('a long attribute that spans pieces keeps its contents', t => {
  const src = `data:image/png;base64,${'A'.repeat(PIECE_LENGTH * 2)}`
  const html = `<!DOCTYPE html><html><body><img src="${src}"></body></html>`
  const built = addHtml({ url: PAGE.url, headers: { 'content-type': 'text/html' }, html })
  t.is(built('img').attr('src'), src)
})

test('parse pieces keep the tokenizer buffer near one piece', t => {
  const htmlPath = require.resolve('../../src/html')
  const maxBuffered = Number(
    execFileSync(
      process.execPath,
      [
        '-e',
        `
        const { Tokenizer } = require('parse5')
        const write = Tokenizer.prototype.write
        let maxBuffered = 0
        Tokenizer.prototype.write = function (chunk, ...args) {
          if (this.preprocessor.html.length > maxBuffered) {
            maxBuffered = this.preprocessor.html.length
          }
          return write.call(this, chunk, ...args)
        }
        const addHtml = require(${JSON.stringify(htmlPath)})
        const PIECE_LENGTH = ${PIECE_LENGTH}
        const src = 'A'.repeat(PIECE_LENGTH * 4)
        const html = '<!DOCTYPE html><html><body><img src="' + src + '"></body></html>'
        addHtml({ url: 'https://example.com/', headers: { 'content-type': 'text/html' }, html })
        process.stdout.write(String(maxBuffered))
        `
      ],
      { encoding: 'utf8' }
    )
  )
  t.true(maxBuffered <= PIECE_LENGTH + 1)
})

test('inTurns stops when shouldStop returns true', async t => {
  let steps = 0
  const html = `<html><body>${'<p>text</p>'.repeat(20000)}</body></html>`
  await t.throwsAsync(
    addHtml.inTurns(
      { ...PAGE, html },
      {
        sliceMs: 0,
        shouldStop: () => {
          steps++
          return steps > 1
        }
      }
    ),
    { name: 'CancelError' }
  )
  t.true(steps > 1)
})

test.serial('a fetched page is built in turns', async t => {
  const { inTurns } = addHtml
  t.teardown(() => {
    addHtml.inTurns = inTurns
  })
  let built = 0
  addHtml.inTurns = (opts, turnsOpts) => {
    built++
    return inTurns(opts, turnsOpts)
  }
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end('<title>Fetched</title>')
  })
  const { html } = await getHTML(url, { prerender: false })
  t.true(html.includes('<title>Fetched</title>'))
  t.is(built, 1)
})

test.serial('canceling getHTML stops the in-turns build', async t => {
  const { inTurns } = addHtml
  t.teardown(() => {
    addHtml.inTurns = inTurns
  })
  let buildStarted = false
  let buildError
  addHtml.inTurns = async (opts, turnsOpts) => {
    buildStarted = true
    try {
      return await inTurns(opts, turnsOpts)
    } catch (error) {
      buildError = error
      throw error
    }
  }
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(`<html><body>${'<p>text</p>'.repeat(200000)}</body></html>`)
  })
  const pending = getHTML(url, { prerender: false })
  await waitUntil(() => buildStarted)
  t.true(buildStarted)
  pending.cancel()
  await t.throwsAsync(pending, { name: 'CancelError' })
  await waitUntil(() => buildError)
  t.is(buildError?.name, 'CancelError')
})
