'use strict'

const test = require('ava').default

const { getCharset, getContentType } = require('../../src/util')

const { createHeaders } = require('../helpers')

const contentType = createHeaders('content-type')

test('return media type', t => {
  t.is(getContentType(contentType('application/pdf; charset=utf-8')), 'application/pdf')
  t.is(getContentType(contentType('APPLICATION/PDF; charset=utf-8')), 'application/pdf')
  t.is(getContentType(contentType('INVALID/TYPE; charset=utf-8')), 'invalid/type')
})

test('handle comma-duplicated content-type headers', t => {
  t.is(getContentType(contentType('text/html,text/html')), 'text/html')
  t.is(
    getContentType(contentType('application/pdf; charset=utf-8,application/pdf; charset=utf-8')),
    'application/pdf'
  )
})

test('handle CRLF-duplicated content-type headers', t => {
  t.is(getContentType(contentType('text/html\r\ntext/html')), 'text/html')
})

for (const [label, mark] of [
  ['as a code point', '\ufeff'],
  ['as utf-8 latin1 bytes', '\u00ef\u00bb\u00bf'],
  ['as utf-16be latin1 bytes', '\u00fe\u00ff'],
  ['as utf-16le latin1 bytes', '\u00ff\u00fe'],
  ['as utf-32be latin1 bytes', '\u0000\u0000\u00fe\u00ff'],
  ['as utf-32le latin1 bytes', '\u00ff\u00fe\u0000\u0000']
]) {
  test(`ignore leading byte-order marks ${label}`, t => {
    t.is(getContentType(contentType(`${mark}application/pdf`)), 'application/pdf')
    t.is(getContentType(contentType(`${mark}${mark}text/plain; charset=utf-8`)), 'text/plain')
    t.is(getCharset(contentType(`${mark}text/plain; charset=UTF-8`)), 'utf-8')
    t.is(getContentType(contentType(` \t${mark} ${mark}application/pdf`)), 'application/pdf')
  })
}

test('keep a byte-order mark that does not lead the header', t => {
  t.is(getCharset(contentType('text/plain; charset=\ufeffutf-8')), '\ufeffutf-8')
})

test('return undefined for invalid media type instead of throwing', t => {
  t.is(getContentType(contentType('')), undefined)
  t.is(getContentType(contentType('not-a-media-type')), undefined)
  t.is(getContentType({}), undefined)
})

test('evicts content-type entries after 1000 distinct headers', t => {
  // content-type's ESM export is read-only, so count parses by wrapping require.
  const Module = require('module')
  const originalLoad = Module._load
  const originalParse = require('content-type').parse
  let parses = 0
  Module._load = function (request, parent, isMain) {
    if (request === 'content-type') {
      return {
        parse: (...args) => {
          parses++
          return originalParse(...args)
        }
      }
    }
    return originalLoad.call(this, request, parent, isMain)
  }

  const utilPath = require.resolve('../../src/util')
  delete require.cache[utilPath]

  try {
    const { getCharset, getContentType: fresh } = require('../../src/util')
    const marker = contentType('text/html; charset=UTF-8')

    // CACHE_SIZE is 1000: the marker plus 999 new keys fills it without eviction.
    fresh(marker)
    for (let i = 0; i < 999; i++) fresh(contentType(`text/plain; id=${i}`))
    const filled = parses
    fresh(marker)
    t.is(parses, filled)
    t.is(fresh(marker), 'text/html')
    t.is(getCharset(marker), 'utf-8')

    fresh(contentType('text/plain; id=overflow'))
    const overflowed = parses
    fresh(marker)
    t.is(parses, overflowed + 1)
    t.is(fresh(marker), 'text/html')
    t.is(getCharset(marker), 'utf-8')
    t.is(parses, overflowed + 1)

    fresh(contentType('text/plain; id=0'))
    t.is(parses, overflowed + 2)
    t.is(fresh({}), undefined)
    t.is(fresh(contentType('application/pdf; charset=utf-8')), 'application/pdf')
  } finally {
    Module._load = originalLoad
    delete require.cache[utilPath]
  }
})
