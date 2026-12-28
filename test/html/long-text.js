'use strict'

const { runInNewContext } = require('vm')
const test = require('ava').default
const v8 = require('v8')

const addHtml = require('../../src/html')

const BYTES_PER_MB = 1024 * 1024
const PAYLOAD_MB = 4
const MAX_HEAP_MB = 20
const LONG_TEXT_LENGTH = 1024
const THRESHOLD_NODE_COUNT = 2000

v8.setFlagsFromString('--expose-gc')
const collectGarbage = runInNewContext('gc')

const heapMb = () => {
  collectGarbage()
  collectGarbage()
  return process.memoryUsage().heapUsed / BYTES_PER_MB
}

const script = 'var a=1;'.repeat((PAYLOAD_MB * BYTES_PER_MB) / 8)
const thresholdText = 'a'.repeat(LONG_TEXT_LENGTH)

const measureHeap = load => {
  load()
  const before = heapMb()
  const $ = load()
  const held = heapMb() - before
  return { $, held }
}

const htmlOptions = (html, extra) => ({
  url: 'https://example.com',
  html,
  headers: { 'content-type': 'text/html' },
  ...extra
})

test.serial('a page with a large inline script holds about the size of the script', t => {
  const { $, held } = measureHeap(() =>
    addHtml(
      htmlOptions(
        `<!DOCTYPE html><html><head><script>${script}</script></head><body></body></html>`
      )
    )
  )

  t.is($('script').text(), script)
  t.true(held < MAX_HEAP_MB, `the page holds ${Math.round(held)}MB`)
})

test.serial('a page with a large attribute value holds about the size of the attribute', t => {
  const { $, held } = measureHeap(() =>
    addHtml(
      htmlOptions(`<!DOCTYPE html><html><body><div data-state="${script}"></div></body></html>`)
    )
  )

  t.is($('div').attr('data-state'), script)
  t.true(held < MAX_HEAP_MB, `the page holds ${Math.round(held)}MB`)
})

test.serial('a page with a large comment holds about the size of the comment', t => {
  const { $, held } = measureHeap(() =>
    addHtml(htmlOptions(`<!DOCTYPE html><html><body><!--${script}--></body></html>`))
  )

  t.is($('body').contents()[0].data, script)
  t.true(held < MAX_HEAP_MB, `the page holds ${Math.round(held)}MB`)
})

test.serial(
  'rewriting css urls on a large stylesheet holds about the size of the stylesheet',
  t => {
    const stylesheet = `body{background:url(/bg.png)}${'a{color:red}'.repeat(
      Math.floor((PAYLOAD_MB * BYTES_PER_MB) / 12)
    )}`
    const { $, held } = measureHeap(() =>
      addHtml(
        htmlOptions(
          `<!DOCTYPE html><html><head><style>${stylesheet}</style></head><body></body></html>`,
          { rewriteUrls: true }
        )
      )
    )

    t.true($('style').text().startsWith('body{background:url(https://example.com/bg.png)}'))
    t.true(held < MAX_HEAP_MB, `the page holds ${Math.round(held)}MB`)
  }
)

test.serial('injecting large scripts and styles holds about their size', t => {
  const { $, held } = measureHeap(() =>
    addHtml(
      htmlOptions('<!DOCTYPE html><html><head></head><body></body></html>', {
        scripts: [script],
        styles: [script]
      })
    )
  )

  t.is($('script').text(), script)
  t.is($('style').text(), script)
  t.true(held < MAX_HEAP_MB, `the page holds ${Math.round(held)}MB`)
})

test.serial('pdf metadata with a large description holds about its size', t => {
  const { $, held } = measureHeap(() =>
    addHtml(
      htmlOptions('<!DOCTYPE html><html><head></head><body></body></html>', {
        pdfMeta: { description: script }
      })
    )
  )

  t.is($('meta[name="description"]').attr('content'), script)
  t.true(held < MAX_HEAP_MB, `the page holds ${Math.round(held)}MB`)
})

test.serial('many text nodes at the 1024-char threshold are joined', t => {
  const html = `<!DOCTYPE html><html><body>${`<p>${thresholdText}</p>`.repeat(
    THRESHOLD_NODE_COUNT
  )}</body></html>`
  const { $, held } = measureHeap(() => addHtml(htmlOptions(html)))

  t.is($('p').length, THRESHOLD_NODE_COUNT)
  t.true(held < MAX_HEAP_MB, `the page holds ${Math.round(held)}MB`)
})

test.serial('many attribute values at the 1024-char threshold are joined', t => {
  const html = `<!DOCTYPE html><html><body>${`<div data-v="${thresholdText}"></div>`.repeat(
    THRESHOLD_NODE_COUNT
  )}</body></html>`
  const { $, held } = measureHeap(() => addHtml(htmlOptions(html)))

  t.is($('div').length, THRESHOLD_NODE_COUNT)
  t.true(held < MAX_HEAP_MB, `the page holds ${Math.round(held)}MB`)
})
