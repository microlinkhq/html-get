'use strict'

const { runInNewContext } = require('vm')
const test = require('ava').default
const v8 = require('v8')

const addHtml = require('../../src/html')

const BYTES_PER_MB = 1024 * 1024
const SCRIPT_MB = 4
const MAX_HEAP_MB = 20

v8.setFlagsFromString('--expose-gc')
const collectGarbage = runInNewContext('gc')

const heapMb = () => {
  collectGarbage()
  return process.memoryUsage().heapUsed / BYTES_PER_MB
}

const script = 'var a=1;'.repeat((SCRIPT_MB * BYTES_PER_MB) / 8)

const load = () =>
  addHtml({
    url: 'https://example.com',
    html: `<!DOCTYPE html><html><head><script>${script}</script></head><body></body></html>`,
    headers: { 'content-type': 'text/html' }
  })

test('a page with a large inline script holds about the size of the script', t => {
  load()
  const before = heapMb()
  const $ = load()
  const held = heapMb() - before

  t.is($('script').text(), script)
  t.true(held < MAX_HEAP_MB, `the page holds ${Math.round(held)}MB`)
})
