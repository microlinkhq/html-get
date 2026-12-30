'use strict'

const debug = require('debug-logfmt')('html-get:mark-hidden')

const VISIBILITY_OPTIONS = { visibilityProperty: true, opacityProperty: true }

const markHiddenInPage = options => {
  const { Node, NodeFilter, getComputedStyle } = window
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

  const descendantsOf = element =>
    element.shadowRoot
      ? [...element.shadowRoot.querySelectorAll('*'), ...element.querySelectorAll('*')]
      : element.querySelectorAll('*')

  const hasVisibleDescendant = element => {
    if (knownToHaveVisibleDescendant.has(element)) return true
    for (const descendant of descendantsOf(element)) {
      const shown =
        descendant.checkVisibility(options) ||
        (descendant.shadowRoot !== null && hasVisibleDescendant(descendant))
      if (shown) {
        rememberAncestors(descendant)
        return true
      }
    }
    return false
  }

  const isMarkedAsAWhole = element =>
    element.namespaceURI !== HTML_NAMESPACE || element.tagName === 'SELECT'

  const lightCopies = host => {
    if (host.innerHTML !== host.shadowRoot.innerHTML) return null
    const lightElements = host.querySelectorAll('*')
    return new Map(
      [...host.shadowRoot.querySelectorAll('*')].map((element, index) => [
        element,
        lightElements[index]
      ])
    )
  }

  const findHidden = root => {
    const hidden = []
    const hiddenText = []

    const findInShadow = host => {
      const copies = lightCopies(host)
      if (!copies) return false
      const inShadow = findHidden(host.shadowRoot)
      hidden.push(...inShadow.hidden.map(element => copies.get(element)))
      hiddenText.push(...inShadow.hiddenText.map(element => copies.get(element)))
      return true
    }

    const decide = element => {
      if (NEVER_RENDERED.has(element.tagName)) return NodeFilter.FILTER_REJECT
      const shown = element.checkVisibility(options)
      if (shown && isMarkedAsAWhole(element)) return NodeFilter.FILTER_REJECT
      const style = shown ? null : getComputedStyle(element)
      const hidesOwnText = !shown && style.visibility !== 'visible'
      const showsDescendants =
        shown || style.display === 'contents' || (hidesOwnText && hasVisibleDescendant(element))
      if (!showsDescendants) {
        hidden.push(element)
        return NodeFilter.FILTER_REJECT
      }
      if (element.shadowRoot) {
        if (findInShadow(element) && hidesOwnText) hiddenText.push(element)
        return NodeFilter.FILTER_REJECT
      }
      if (hidesOwnText) hiddenText.push(element)
      return NodeFilter.FILTER_SKIP
    }

    document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, { acceptNode: decide }).nextNode()
    return { hidden, hiddenText }
  }

  const hideText = element => {
    let wrapped = 0
    for (const node of [...element.childNodes]) {
      if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) continue
      const span = document.createElement('span')
      span.hidden = true
      node.replaceWith(span)
      span.append(node)
      wrapped++
    }
    return wrapped
  }

  const { hidden, hiddenText } = findHidden(body)
  for (const element of hidden) element.setAttribute('hidden', '')
  return hiddenText.reduce((marked, element) => marked + hideText(element), hidden.length)
}

const serializeInPage = () => {
  let html = ''
  for (const node of document.childNodes) {
    html +=
      node === document.documentElement
        ? node.outerHTML
        : new window.XMLSerializer().serializeToString(node)
  }
  return html
}

const readInPage = (markHidden, serialize, options) => ({
  marked: markHidden(options),
  html: serialize()
})

const READ_PAGE = `(${readInPage})(${markHiddenInPage}, ${serializeInPage}, ${JSON.stringify(
  VISIBILITY_OPTIONS
)})`

module.exports = async page => {
  try {
    const { marked, html } = await page.evaluate(READ_PAGE)
    debug({ marked })
    return { marked, html }
  } catch (error) {
    debug('error', { message: error.message })
    return { html: await page.content() }
  }
}
