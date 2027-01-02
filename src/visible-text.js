'use strict'

const NEVER_RENDERED = require('./never-rendered')

const FALLBACK_TAGS = ['audio', 'canvas', 'iframe', 'meter', 'progress', 'video']

const SVG_DESCRIPTION_TAGS = ['desc', 'metadata']

const UNREAD_TAGS = new Set([
  ...NEVER_RENDERED.map(tag => tag.toLowerCase()),
  ...FALLBACK_TAGS,
  ...SVG_DESCRIPTION_TAGS
])

const SUBTREE_HIDING_STYLE =
  /(?:^|;)\s*(?:display\s*:\s*none|content-visibility\s*:\s*hidden)\s*(?:!|;|$)/i

const SHADOW_ROOT_MODE = /^(?:open|closed)$/i

const INVISIBLE_CHARACTERS = /[\s\p{Default_Ignorable_Code_Point}]+/gu

const isHidden = (name, attribs) =>
  attribs.hidden !== undefined ||
  (name === 'dialog' && attribs.open === undefined) ||
  SUBTREE_HIDING_STYLE.test(attribs.style)

const isUnread = ({ name, attribs = {} }) => {
  if (name === 'template') return !SHADOW_ROOT_MODE.test(attribs.shadowrootmode)
  return UNREAD_TAGS.has(name) || isHidden(name, attribs)
}

const visibleTextLength = ($, limit) => {
  let length = 0
  const pending = $('body').toArray()
  while (pending.length > 0) {
    const node = pending.pop()
    if (node.type === 'text') {
      length += node.data.replace(INVISIBLE_CHARACTERS, '').length
      if (length >= limit) return limit
    } else if (node.children !== undefined && !isUnread(node)) {
      for (const child of node.children) pending.push(child)
    }
  }
  return length
}

const hasVisibleText = ($, minLength) => visibleTextLength($, minLength) >= minLength

module.exports = { hasVisibleText, visibleTextLength }
