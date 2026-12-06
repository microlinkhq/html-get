'use strict'

const debug = require('debug-logfmt')('html-get:mark-hidden')

const VISIBILITY_OPTIONS = { visibilityProperty: true, opacityProperty: true }

const markHiddenInPage = options => {
  const { NodeFilter, getComputedStyle } = window
  const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml'
  const NEVER_RENDERED = new Set([
    'AREA',
    'LINK',
    'META',
    'NOSCRIPT',
    'PARAM',
    'SCRIPT',
    'SOURCE',
    'STYLE',
    'TEMPLATE',
    'TRACK'
  ])
  const RENDERED_AS_ONE_BOX = new Set(['DATALIST', 'SELECT'])
  const { body } = document
  if (!body || !body.checkVisibility(options)) return 0

  const hidden = []
  const decide = element => {
    if (element.namespaceURI !== HTML_NAMESPACE) return NodeFilter.FILTER_REJECT
    if (NEVER_RENDERED.has(element.tagName)) return NodeFilter.FILTER_REJECT
    if (!element.checkVisibility(options)) {
      if (getComputedStyle(element).display === 'contents') {
        return NodeFilter.FILTER_SKIP
      }
      hidden.push(element)
      return NodeFilter.FILTER_REJECT
    }
    return RENDERED_AS_ONE_BOX.has(element.tagName)
      ? NodeFilter.FILTER_REJECT
      : NodeFilter.FILTER_SKIP
  }

  document.createTreeWalker(body, NodeFilter.SHOW_ELEMENT, { acceptNode: decide }).nextNode()
  for (const element of hidden) element.setAttribute('hidden', '')
  return hidden.length
}

const markHidden = async page => {
  try {
    const marked = await page.evaluate(markHiddenInPage, VISIBILITY_OPTIONS)
    debug({ marked })
  } catch (error) {
    debug('error', { message: error.message })
  }
}

module.exports = markHidden
module.exports.VISIBILITY_OPTIONS = VISIBILITY_OPTIONS
