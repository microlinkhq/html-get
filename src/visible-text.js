'use strict'

const NEVER_RENDERED = require('./never-rendered')

const FALLBACK_TAGS = ['audio', 'canvas', 'iframe', 'meter', 'progress', 'video']

const SVG_DESCRIPTION_TAGS = ['desc', 'metadata']

const UNREAD_TAGS = new Set([
  ...NEVER_RENDERED.map(tag => tag.toLowerCase()),
  ...FALLBACK_TAGS,
  ...SVG_DESCRIPTION_TAGS
])

const HIDING_STYLE = /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:!|;|$)/i

const INVISIBLE_CHARACTERS = /[\s\p{Default_Ignorable_Code_Point}]+/gu

const isHidden = ({ name, attribs }) =>
  attribs.hidden !== undefined ||
  (name === 'dialog' && attribs.open === undefined) ||
  HIDING_STYLE.test(attribs.style)

const isUnread = node => UNREAD_TAGS.has(node.name) || isHidden(node)

const hasVisibleText = ($, minLength) => {
  let length = 0
  const pending = $('body').toArray()
  while (pending.length > 0) {
    const node = pending.pop()
    if (node.type === 'text') {
      length += node.data.replace(INVISIBLE_CHARACTERS, '').length
      if (length >= minLength) return true
    } else if (node.attribs !== undefined && !isUnread(node)) {
      for (const child of node.children) pending.push(child)
    }
  }
  return false
}

module.exports = { hasVisibleText, UNREAD_TAGS }
