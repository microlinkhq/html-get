'use strict'

const { setImmediate: nextTurn } = require('node:timers/promises')

const PIECE_LENGTH = 1024 * 1024
const STYLED_PARAGRAPH = /<p style="[^"]*">/g
const STYLED_SPAN = /<span style="[^"]*">|<\/span>/g

const endOfPiece = (html, start) => {
  const lineEnd = html.indexOf('\n', start + PIECE_LENGTH)
  return lineEnd === -1 ? html.length : lineEnd
}

const withoutStyles = async html => {
  let plain = ''
  for (let start = 0; start < html.length;) {
    if (start > 0) await nextTurn()
    const end = endOfPiece(html, start)
    plain += html.slice(start, end).replace(STYLED_PARAGRAPH, '<p>').replace(STYLED_SPAN, '')
    start = end
  }
  return plain
}

module.exports = { withoutStyles, PIECE_LENGTH }
