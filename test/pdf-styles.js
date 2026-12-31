'use strict'

const { withoutStyles, PIECE_LENGTH } = require('../src/pdf/without-styles')
const { runServer, test } = require('./helpers')
const getHTML = require('..')

const PDF = '%PDF-1.4\n%%EOF\n'

const styledLine = text =>
  `<p style="top:1.0pt;left:2.0pt;line-height:8.0pt"><b><span style="font-family:Calibri,sans-serif;font-size:8.0pt;color:#000000">${text}</span></b></p>`

const plainLine = text => `<p><b>${text}</b></p>`

const page = lines =>
  `<div id="page1" style="width:612.0pt;height:792.0pt">\n${lines.join('\n')}\n</div>`

const convert = async (t, html, opts) => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'application/pdf')
    res.end(PDF)
  })
  return getHTML(`${url}doc.pdf`, {
    prerender: false,
    mutool: async () => ({ stdout: html }),
    ...opts
  })
}

test('a converted pdf over maxBodySize loses its styles and keeps its text', async t => {
  const styled = page([styledLine('first'), styledLine('last')])
  const { html, partial } = await convert(t, styled, { maxBodySize: styled.length - 1 })
  t.true(html.includes(plainLine('first')))
  t.true(html.includes(plainLine('last')))
  t.falsy(partial)
})

test('a converted pdf within maxBodySize keeps its styles', async t => {
  const styled = page([styledLine('first')])
  const { html } = await convert(t, styled, { maxBodySize: styled.length })
  t.true(html.includes(styledLine('first')))
})

for (const maxBodySize of [undefined, null, Infinity]) {
  test(`a converted pdf keeps its styles when maxBodySize is ${maxBodySize}`, async t => {
    const styled = page([styledLine('first')])
    const { html } = await convert(t, styled, { maxBodySize })
    t.true(html.includes(styledLine('first')))
  })
}

test('text that looks like a style is kept', async t => {
  const text = '&lt;span style="color:red"&gt; and style="top:1pt"'
  t.is(await withoutStyles(styledLine(text)), plainLine(text))
})

test('a page longer than one piece loses every style, and other work runs between pieces', async t => {
  const count = Math.ceil((PIECE_LENGTH * 3) / styledLine('0').length)
  const texts = Array.from({ length: count }, (_, index) => `line ${index}`)
  let turns = 0
  const timer = setInterval(() => turns++, 0)
  const plain = await withoutStyles(texts.map(styledLine).join('\n'))
  clearInterval(timer)
  t.true(plain === texts.map(plainLine).join('\n'))
  t.true(turns > 0)
})
