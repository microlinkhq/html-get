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

test('a slice whose elapsed time equals the slice budget waits for a turn', t => {
  const htmlPath = require.resolve('../../src/html')
  const waits = Number(
    execFileSync(
      process.execPath,
      [
        '-e',
        `
        const timers = require('timers/promises')
        const setImmediate = timers.setImmediate
        let waits = 0
        timers.setImmediate = (...args) => {
          waits++
          return setImmediate(...args)
        }
        let calls = 0
        performance.now = () => {
          calls++
          return calls === 1 ? 0 : 20
        }
        const addHtml = require(${JSON.stringify(htmlPath)})
        const PAGE = ${JSON.stringify(PAGE)}
        addHtml.inTurns(PAGE, { sliceMs: 20 }).then(() => {
          process.stdout.write(String(waits))
        })
        `
      ],
      { encoding: 'utf8' }
    )
  )
  t.is(waits, 1)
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

test('a page that ends inside an open paragraph keeps the trailing text', t => {
  const html = '<!DOCTYPE html><html><body><p>Hi'
  const built = addHtml({ url: PAGE.url, headers: { 'content-type': 'text/html' }, html })
  t.is(built('p').text(), 'Hi')
})

test('a later piece that ends inside an open paragraph keeps the trailing text', t => {
  const prefix = '<!DOCTYPE html><html><body><p>'
  const html = `${prefix}${'x'.repeat(PIECE_LENGTH)}TAIL`
  const built = addHtml({ url: PAGE.url, headers: { 'content-type': 'text/html' }, html })
  t.true(built('p').text().endsWith('TAIL'))
})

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

test('a character reference cut across a later piece keeps the rest of the page', t => {
  const prefix = '<!DOCTYPE html><html><body><p>'
  for (let cut = 0; cut <= 6; cut++) {
    const filler = 'x'.repeat(2 * PIECE_LENGTH - prefix.length - cut)
    const html = `${prefix}${filler}&amp;TAIL</p><p>after</p></body></html>`
    const built = addHtml({ url: PAGE.url, headers: { 'content-type': 'text/html' }, html })
    t.true(built('p').eq(0).text().endsWith('&TAIL'))
    t.is(built('p').eq(1).text(), 'after')
  }
})

test('a character reference cut inside a long attribute keeps the attribute and the following node', t => {
  const prefix = '<!DOCTYPE html><html><body><img src="'
  for (let cut = 0; cut <= 6; cut++) {
    const filler = 'x'.repeat(2 * PIECE_LENGTH - prefix.length - cut)
    const src = `${filler}&amp;tail`
    const html = `${prefix}${src}"><p>after</p></body></html>`
    const built = addHtml({ url: PAGE.url, headers: { 'content-type': 'text/html' }, html })
    t.is(built('img').attr('src'), src.replace('&amp;', '&'))
    t.is(built('p').text(), 'after')
  }
})

test('inTurns stops when cancellation arrives during the wait before the last step', t => {
  const htmlPath = require.resolve('../../src/html')
  const result = execFileSync(
    process.execPath,
    [
      '-e',
      `
        const timers = require('timers/promises')
        const setImmediate = timers.setImmediate
        let waits = 0
        let stop = false
        timers.setImmediate = (...args) => {
          waits++
          if (waits === 4) stop = true
          return setImmediate(...args)
        }
        const addHtml = require(${JSON.stringify(htmlPath)})
        const PAGE = ${JSON.stringify(PAGE)}
        addHtml.inTurns(PAGE, { sliceMs: 0, shouldStop: () => stop }).then(
          () => process.stdout.write('resolved'),
          error => process.stdout.write(error.name)
        )
        `
    ],
    { encoding: 'utf8' }
  )
  t.is(result, 'CancelError')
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

test.serial('canceling getHTML cancels the in-flight fetch', async t => {
  let started = false
  let closed = false
  let response
  const url = await runServer(t, (_, res) => {
    started = true
    response = res
    res.on('close', () => {
      closed = true
    })
  })
  t.teardown(() => response?.destroy())
  const pending = getHTML(url, {
    prerender: false,
    gotOpts: { timeout: 15_000 }
  })
  await waitUntil(() => started)
  t.true(started)
  pending.cancel()
  await t.throwsAsync(pending, { name: 'CancelError' })
  await waitUntil(() => closed)
  t.true(closed)
})
