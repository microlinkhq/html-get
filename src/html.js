'use strict'

const debug = require('debug-logfmt')('html-get:rewrite')
const { setImmediate: nextTurn } = require('timers/promises')
const { castArray, forEach } = require('lodash')
const isLocalAddress = require('is-local-address')
const { adapter: treeAdapter } = require('parse5-htmlparser2-tree-adapter')
const { TAGS: URL_TAGS } = require('html-urls')
const isHTML = require('is-html-content')
const { Parser } = require('parse5')
const cheerio = require('cheerio')
const { URL } = require('url')
const path = require('path')

const { isMime, isUrl, parseUrl } = require('@metascraper/helpers')

const { getContentType, getCharset } = require('./util')

const has = el => el.length !== 0

const upsert = (el, collection, item) => !has(el) && collection.push(item)

const escapeAttr = value =>
  String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

const toParsedAttr = value =>
  String(value)
    .toWellFormed()
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .replaceAll('\0', '\ufffd')

const appendMarkup = (target, markup) => target.append(markup.toWellFormed())

const appendTag = (target, tag) =>
  typeof tag === 'string' ? appendMarkup(target, tag) : target.append(tag)

const addHead = ({ $, url, headers, pdfMeta = {} }) => {
  const tags = []
  const metaTag = (key, value, attr = 'name') =>
    $('<meta>').attr({ [attr]: key, content: toParsedAttr(value) })
  const charset = getCharset(headers)
  const { domain } = parseUrl(url)
  const head = $('head')
  const title = pdfMeta.title || path.basename(url.split('#')[0])
  const siteName = pdfMeta.publisher || domain

  upsert(head.find('title'), tags, `<title>${escapeAttr(title)}</title>`)

  if (siteName) {
    upsert(
      head.find('meta[property="og:site_name"]'),
      tags,
      metaTag('og:site_name', siteName, 'property')
    )
  }

  upsert(head.find('link[rel="canonical"]'), tags, `<link rel="canonical" href="${url}">`)

  if (charset) {
    upsert(head.find('meta[charset]'), tags, `<meta charset="${charset}">`)
  }

  if (pdfMeta.title) tags.push(metaTag('og:title', pdfMeta.title, 'property'))
  if (pdfMeta.author) tags.push(metaTag('author', pdfMeta.author))
  if (pdfMeta.authors) tags.push(metaTag('authors', pdfMeta.authors))
  if (pdfMeta.description) {
    tags.push(metaTag('description', pdfMeta.description))
    tags.push(metaTag('og:description', pdfMeta.description, 'property'))
  }
  if (pdfMeta.date) {
    tags.push(metaTag('date', pdfMeta.date))
    tags.push(metaTag('article:published_time', pdfMeta.date, 'property'))
  }
  if (pdfMeta.image) tags.push(metaTag('og:image', pdfMeta.image, 'property'))
  if (pdfMeta.logo) tags.push(metaTag('og:logo', pdfMeta.logo, 'property'))
  if (pdfMeta.lang) {
    tags.push(metaTag('og:locale', pdfMeta.lang, 'property'))
    $('html').attr('lang', pdfMeta.lang)
  }

  tags.forEach(tag => appendTag(head, tag))
}

const escapeText = text =>
  String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')

const isText = contentType =>
  typeof contentType === 'string' &&
  (contentType.endsWith('/json') ||
    contentType.endsWith('+json') ||
    (contentType.startsWith('text/') && contentType !== 'text/html'))

const isDocument = ({ html, headers, mode, converted }) =>
  isHTML(html) && (mode === 'prerender' || converted || !isText(getContentType(headers)))

const addBody = ({ url, headers, html }) => {
  const contentType = getContentType(headers)
  let element = ''

  if (isMime(contentType, 'image')) {
    element = `<img src="${url}"></img>`
  } else if (isMime(contentType, 'video')) {
    element = `<video><source src="${url}" type="${contentType}"></source></video>`
  } else if (isMime(contentType, 'audio')) {
    element = `<audio><source src="${url}" type="${contentType}"></source></audio>`
  } else if (isText(contentType)) {
    const text = escapeText(html)
    const preserved = text.startsWith('\n') ? `<!-- -->${text}` : text
    element = `<pre>${preserved}</pre>`
  }

  return `<!DOCTYPE html><html><head></head><body>${element}</body></html>`
}

const isOpenGraph = (prop = '') => ['og:', 'fb:', 'al:'].some(prefix => prop.startsWith(prefix))

const rewriteMetaTags = ({ $ }) => {
  $('meta').each((_, element) => {
    const el = $(element)
    if (!el.attr('content')) return

    const name = el.attr('name')
    const property = el.attr('property')

    // Convert 'name' to 'property' for Open Graph tags if 'property' is not already set correctly
    if (property !== name && isOpenGraph(name)) {
      el.removeAttr('name').attr('property', name)
      debug('og', el.attr())
      // Convert 'property' to 'name' for non-Open Graph tags
    } else if (property && !isOpenGraph(property)) {
      el.removeAttr('property').attr('name', property)
      debug('meta', el.attr())
    }
  })
}

const URL_ATTRS_BY_TAG = new Map()

forEach(URL_TAGS, (tagNames, urlAttr) =>
  tagNames.forEach(tagName =>
    URL_ATTRS_BY_TAG.set(tagName, [...(URL_ATTRS_BY_TAG.get(tagName) ?? []), urlAttr])
  )
)

const EMPTY_IS_DOCUMENT_URL = new Set(['action', 'formaction', 'href'])

const REGEX_URL_TAB_OR_NEWLINE = /[\t\n\r]/g

const REGEX_STRINGIFIED_NULLISH = /^[\s\p{Cc}]*(?:undefined|null)[\s\p{Cc}]*$/u

const isStringifiedNullish = value =>
  REGEX_STRINGIFIED_NULLISH.test(value.replace(REGEX_URL_TAB_OR_NEWLINE, ''))

const pointsNowhere = (urlAttr, value) => value.trim() === '' && !EMPTY_IS_DOCUMENT_URL.has(urlAttr)

const forEachNode = ($, visit) => {
  const pending = [$.root()[0]]
  while (pending.length > 0) {
    const node = pending.pop()
    visit(node)
    if (!node.children) continue
    for (let i = node.children.length - 1; i >= 0; i--) pending.push(node.children[i])
  }
}

const forEachElement = ($, visit) =>
  forEachNode($, node => {
    if (node.attribs) visit(node)
  })

const LONG_TEXT_LENGTH = 1024

// parse5 builds text, comment, and attribute strings out of many small pieces,
// and V8 keeps every piece until something reads the whole string: over ten
// times the size of the text.
const joinPieces = text => Number(text)

const joinLongTexts = $ =>
  forEachNode($, ({ data, attribs }) => {
    if (data?.length >= LONG_TEXT_LENGTH) joinPieces(data)
    for (const attr in attribs) {
      const value = attribs[attr]
      if (value.length >= LONG_TEXT_LENGTH) joinPieces(value)
    }
  })

const rewriteHtmlUrls = ({ $, url }) => {
  forEachElement($, element => {
    const urlAttrs = URL_ATTRS_BY_TAG.get(element.tagName)
    if (!urlAttrs) return
    for (const urlAttr of urlAttrs) {
      const attr = element.attribs[urlAttr]
      if (typeof attr !== 'string' || pointsNowhere(urlAttr, attr)) continue
      try {
        const urlObj = new URL(attr, url)
        if (!urlObj.protocol.startsWith('http')) continue
        if (isLocalAddress(urlObj.hostname)) {
          $(element).remove()
          return
        }
        if (!isStringifiedNullish(attr)) element.attribs[urlAttr] = urlObj.toString()
      } catch (_) {}
    }
  })
}

const REGEX_CSS_COMMENT = /\/\*[\s\S]*?(?:\*\/|$)/

const REGEX_CSS_ESCAPE = /\\(?:[0-9a-f]{1,6}(?:\r\n|[ \t\n\r\f])?|[^\n\r\f])[-\w\u0080-\uffff]*/

const REGEX_CSS_URL =
  /(?<![-\w\u0080-\uffff#@])url\((?:[ \t\n\r\f]*"((?:\\.|[^"\\\n\r\f])*)"[ \t\n\r\f]*|[ \t\n\r\f]*'((?:\\.|[^'\\\n\r\f])*)'[ \t\n\r\f]*|(?:[ \t\n\r\f]*([^"'()\\ \t\n\r\f]+))?[ \t\n\r\f]*)\)/

const REGEX_CSS_BAD_URL =
  /(?<![-\w\u0080-\uffff#@])url\((?![ \t\n\r\f]*["'])(?:\\[\s\S]|[^)\\])*\)?/

const REGEX_CSS_STRING =
  /"(?:\\(?:\r\n|[0-9a-f]{1,6}(?:\r\n|[\n\r\f])|[\s\S])|[^"\\\n\r\f])*"?|'(?:\\(?:\r\n|[0-9a-f]{1,6}(?:\r\n|[\n\r\f])|[\s\S])|[^'\\\n\r\f])*'?/

const REGEX_CSS_URL_OR_SKIPPED_TEXT = new RegExp(
  [REGEX_CSS_COMMENT, REGEX_CSS_ESCAPE, REGEX_CSS_URL, REGEX_CSS_BAD_URL, REGEX_CSS_STRING]
    .map(regex => regex.source)
    .join('|'),
  'gi'
)

const CSS_URL_BREAKERS = { '"': /"/g, "'": /'/g, '': /["'()]/g }

const REGEX_URL_BLANK_OR_ABSOLUTE = /^[^!-\uffff]*(?:$|(?:https?|data):)/i

const REGEX_CSS_QUOTE = /["']/

const REGEX_CONTROL_CHAR = /\p{Cc}/u

const percentEncode = char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`

const keepsCssUrl = value =>
  value.includes('\\') || isStringifiedNullish(value) || REGEX_URL_BLANK_OR_ABSOLUTE.test(value)

const replaceCssUrls = (url, stylesheet) =>
  stylesheet.replace(
    REGEX_CSS_URL_OR_SKIPPED_TEXT,
    (match, doubleQuoted, singleQuoted, unquoted) => {
      const value = doubleQuoted ?? singleQuoted ?? unquoted
      if (value === undefined || keepsCssUrl(value) || REGEX_CONTROL_CHAR.test(unquoted)) {
        return match
      }
      const quote = match.match(REGEX_CSS_QUOTE)?.[0] ?? ''
      try {
        const absoluteUrl = new URL(value, url)
          .toString()
          .replace(CSS_URL_BREAKERS[quote], percentEncode)
        return `${match.slice(0, 'url('.length)}${quote}${absoluteUrl}${quote})`
      } catch (_) {
        return match
      }
    }
  )

const rewriteStylesheet = (url, element) => {
  const texts = element.children.filter(child => child.type === 'text')
  const stylesheet = texts.map(text => text.data).join('')
  const rewritten = replaceCssUrls(url, stylesheet)
  if (rewritten === stylesheet) return
  texts.forEach((text, index) => {
    text.data = index === 0 ? rewritten : ''
  })
}

const rewriteCssUrls = ({ $, url }) => {
  forEachElement($, element => {
    if (element.tagName === 'style') rewriteStylesheet(url, element)

    const { style } = element.attribs
    if (style) element.attribs.style = replaceCssUrls(url, style)
  })

  return $
}

const injectStyle = ({ $, styles }) =>
  castArray(styles).forEach(style =>
    appendMarkup(
      $('head'),
      isUrl(style)
        ? `<link rel="stylesheet" type="text/css" href="${style}">`
        : `<style type="text/css">${style}</style>`
    )
  )

const injectScripts = ({ $, scripts, type }) =>
  castArray(scripts).forEach(script =>
    appendMarkup(
      $('head'),
      isUrl(script)
        ? `<script src="${script}" type="${type}"></script>`
        : `<script type="${type}">${script}</script>`
    )
  )

const addDocType = html => (html.startsWith('<!') ? html : `<!DOCTYPE html>${html}`)

const PIECE_LENGTH = 64 * 1024

const SLICE_MS = 20

function * parseInPieces (html) {
  const parser = new Parser({ treeAdapter })
  for (let start = 0; start < html.length; start += PIECE_LENGTH) {
    const end = start + PIECE_LENGTH
    parser.tokenizer.write(html.slice(start, end), end >= html.length)
    yield
  }
  return parser.document
}

function * buildPage ({
  html,
  url,
  headers = {},
  mode,
  converted,
  pdfMeta,
  styles,
  hide,
  remove,
  rewriteUrls,
  rewriteHtml,
  scripts,
  modules
}) {
  const content = addDocType(
    isDocument({ html, headers, mode, converted }) ? html : addBody({ url, headers, html })
  )

  const $ = cheerio.load(yield * parseInPieces(content))

  if (rewriteUrls) rewriteHtmlUrls({ $, url })

  yield
  if (rewriteHtml) rewriteMetaTags({ $, url })

  addHead({ $, url, headers, pdfMeta })

  if (styles) injectStyle({ $, styles })

  if (hide) {
    injectStyle({
      $,
      styles: `${castArray(hide).join(', ')} { visibility: hidden !important; }`
    })
  }

  if (remove) {
    injectStyle({
      $,
      styles: `${castArray(remove).join(', ')} { display: none !important; }`
    })
  }

  if (scripts) injectScripts({ $, scripts, type: 'text/javascript' })
  if (modules) injectScripts({ $, scripts: modules, type: 'module' })

  yield
  if (rewriteUrls) rewriteCssUrls({ $, url })

  yield
  joinLongTexts($)

  return $
}

module.exports = opts => {
  const steps = buildPage(opts)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

module.exports.inTurns = async (opts, { sliceMs = SLICE_MS, shouldStop } = {}) => {
  const steps = buildPage(opts)
  let sliceStart = performance.now()
  let step = steps.next()
  while (!step.done) {
    if (performance.now() - sliceStart >= sliceMs) {
      await nextTurn()
      sliceStart = performance.now()
    }
    if (shouldStop?.()) {
      const error = new Error('The HTML build was canceled')
      error.name = 'CancelError'
      throw error
    }
    step = steps.next()
  }
  return step.value
}
