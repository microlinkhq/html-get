'use strict'

const debug = require('debug-logfmt')('html-get:mark-hidden')

const VISIBILITY_OPTIONS = { visibilityProperty: true, opacityProperty: true }

const markHiddenInPage = options => {
  const { NodeFilter, getComputedStyle } = window
  const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml'
  const NEVER_RENDERED = new Set([
    'AREA',
    'BASE',
    'BASEFONT',
    'DATALIST',
    'LINK',
    'META',
    'NOEMBED',
    'NOFRAMES',
    'NOSCRIPT',
    'PARAM',
    'RP',
    'SCRIPT',
    'SOURCE',
    'STYLE',
    'TEMPLATE',
    'TITLE',
    'TRACK'
  ])
  const { body } = document
  if (!body || !body.checkVisibility(options)) return 0

  const knownToHaveVisibleDescendant = new Set()
  const rememberAncestors = element => {
    for (let node = element.parentElement; node; node = node.parentElement) {
      knownToHaveVisibleDescendant.add(node)
    }
  }

  const hasVisibleDescendant = element => {
    if (knownToHaveVisibleDescendant.has(element)) return true
    for (const descendant of element.querySelectorAll('*')) {
      if (descendant.checkVisibility(options)) {
        rememberAncestors(descendant)
        return true
      }
    }
    return false
  }

  const showsDescendants = element => {
    const { display, visibility } = getComputedStyle(element)
    if (display === 'contents') return true
    return visibility !== 'visible' && hasVisibleDescendant(element)
  }

  const isMarkedAsAWhole = element =>
    element.namespaceURI !== HTML_NAMESPACE || element.tagName === 'SELECT'

  const hidden = []
  const decide = element => {
    if (NEVER_RENDERED.has(element.tagName)) return NodeFilter.FILTER_REJECT
    if (!element.checkVisibility(options)) {
      if (showsDescendants(element)) return NodeFilter.FILTER_SKIP
      hidden.push(element)
      return NodeFilter.FILTER_REJECT
    }
    return isMarkedAsAWhole(element) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP
  }

  document.createTreeWalker(body, NodeFilter.SHOW_ELEMENT, { acceptNode: decide }).nextNode()
  for (const element of hidden) element.setAttribute('hidden', '')
  return hidden.length
}

module.exports = async page => {
  try {
    const marked = await page.evaluate(markHiddenInPage, VISIBILITY_OPTIONS)
    debug({ marked })
    return marked
  } catch (error) {
    debug('error', { message: error.message })
  }
}
