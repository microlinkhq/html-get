'use strict'

const UNREAD_TAGS = new Set(['script', 'style', 'noscript', 'template'])

const WHITESPACE = /\s+/g

const hasVisibleText = ($, minLength) => {
  let length = 0
  const pending = $('body').toArray()
  while (pending.length > 0) {
    const node = pending.pop()
    if (node.type === 'text') {
      length += node.data.replace(WHITESPACE, '').length
      if (length >= minLength) return true
    } else if (node.children !== undefined && !UNREAD_TAGS.has(node.name)) {
      for (const child of node.children) pending.push(child)
    }
  }
  return false
}

module.exports = { hasVisibleText }
