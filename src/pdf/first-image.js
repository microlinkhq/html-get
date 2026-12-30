'use strict'

const { setImmediate: nextTurn } = require('node:timers/promises')

const MAX_IMAGE_PAGES = 20
const IMAGE_SRC = /<img\b[^>]*?\ssrc="(data:[^"]+)"/

const PIECE_LENGTH = 8 * 1024 * 1024

const withoutSpaces = async text => {
  let clean = ''
  for (let start = 0; start < text.length; start += PIECE_LENGTH) {
    if (start > 0) await nextTurn()
    clean += text.slice(start, start + PIECE_LENGTH).replace(/\s+/g, '')
  }
  return clean
}

const firstImage = async (
  filepath,
  { mutool, convertOpts, signal, maxPages = MAX_IMAGE_PAGES }
) => {
  for (let page = 1; page <= maxPages && !signal.aborted; page++) {
    const { stdout } = await mutool(`${filepath} ${page}`, convertOpts())
    if (!stdout.includes(`<div id="page${page}"`)) return
    const image = IMAGE_SRC.exec(stdout)?.[1]
    if (image) return withoutSpaces(image)
  }
}

module.exports = { firstImage, MAX_IMAGE_PAGES, PIECE_LENGTH }
