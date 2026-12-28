'use strict'

const { memoizeOne } = require('@metascraper/helpers')
const { Readable, Writable } = require('stream')
const { Impit } = require('impit')
const dns = require('dns')

const CONNECTION_OPTIONS = [
  'agent',
  'body',
  'createConnection',
  'form',
  'http2',
  'https',
  'json',
  'localAddress',
  'method',
  'request'
]

const LOOKUP_OPTIONS = ['dnsCache', 'dnsLookup', 'dnsLookupIpVersion']

const CONNECTION_HEADERS = [
  'connection',
  'host',
  'keep-alive',
  'proxy-connection',
  'transfer-encoding',
  'upgrade'
]

const GOT_HEADERS = ['accept-encoding', 'user-agent']

const DECODED_BODY_HEADERS = ['content-encoding', 'content-length', 'transfer-encoding']

const UNREACHED_HOST_ERRORS = ['ConnectError', 'ProxyTunnelError']

const SYSTEM_CODES = {
  ConnectionRefused: 'ECONNREFUSED',
  ConnectionReset: 'ECONNRESET',
  TunnelUnexpectedEof: 'ECONNRESET'
}

const URL_IN_MESSAGE = /url: "[^"]*",\s*/g

const isSet = value => value !== undefined && value !== false

const toNames = names => new Set(names.map(name => name.toLowerCase()))

const callerHeaderNames = ({ omitHeaders = [] } = {}, headers = {}) =>
  toNames(Object.keys(headers)).difference(toNames(omitHeaders))

const canPresentChrome = (impit, { headers, ...gotOpts }) => {
  if (impit === false) return false
  const gotOnly = impit?.getProxyUrl
    ? CONNECTION_OPTIONS
    : [...CONNECTION_OPTIONS, ...LOOKUP_OPTIONS]
  if (gotOnly.some(name => isSet(gotOpts[name]))) return false
  return !callerHeaderNames(impit, headers).has('user-agent')
}

const createChrome = memoizeOne(
  proxyUrl => new Impit({ browser: 'chrome', followRedirects: false, proxyUrl, timeout: null })
)

const getChrome = async getProxyUrl => {
  if (!getProxyUrl) return createChrome()
  const proxyUrl = await getProxyUrl()
  if (!proxyUrl) throw new TypeError('`impit.getProxyUrl` returned no URL')
  return createChrome(String(proxyUrl))
}

const toIncomingHeaders = headers => {
  const incoming = {}
  for (const [name, value] of headers) {
    if (DECODED_BODY_HEADERS.includes(name)) continue
    if (name === 'set-cookie') (incoming[name] ??= []).push(value)
    else incoming[name] = value
  }
  return incoming
}

const toSystemError = error => {
  const kind = Object.keys(SYSTEM_CODES).find(name => error.message.includes(name))
  const message = error.message.replace(URL_IN_MESSAGE, '')
  return Object.assign(new Error(message), { code: SYSTEM_CODES[kind] ?? error.code ?? error.name })
}

const readBody = body => {
  const stream = Readable.fromWeb(body)
  const destroy = stream._destroy
  stream._destroy = (error, callback) =>
    destroy.call(stream, error && toSystemError(error), callback)
  return stream
}

const toIncomingMessage = response =>
  Object.assign(readBody(response.body), {
    headers: toIncomingHeaders(response.headers),
    httpVersion: '2.0',
    rawHeaders: [...response.headers].flat(),
    rawTrailers: [],
    statusCode: response.status,
    statusMessage: response.statusText,
    trailers: {}
  })

const getLookupError = (lookup, hostname) =>
  new Promise(resolve => lookup(hostname, {}, error => resolve(error)))

const explainError = async (error, { hostname, lookup }) => {
  const lookupError =
    UNREACHED_HOST_ERRORS.includes(error.name) && (await getLookupError(lookup, hostname))
  return lookupError || toSystemError(error)
}

/**
 * One hop of a got request, sent by impit. got follows the redirects, and so
 * runs its hooks and timeouts on every hop.
 */
class ChromeRequest extends Writable {
  constructor (url, { getProxyUrl, headers, lookup = dns.lookup }) {
    super({ autoDestroy: false })
    this.url = url
    this.getProxyUrl = getProxyUrl
    this.headers = headers
    this.lookup = lookup
    this.controller = new AbortController()
  }

  setHeader () {}

  setTimeout () {
    return this
  }

  _write (chunk, encoding, callback) {
    callback()
  }

  _final (callback) {
    callback()
    this.load()
  }

  _destroy (error, callback) {
    this.controller.abort()
    this.response?.destroy()
    callback(error)
  }

  async load () {
    try {
      const chrome = await getChrome(this.getProxyUrl)
      const response = await chrome.fetch(this.url.toString(), {
        headers: this.headers,
        signal: this.controller.signal
      })
      if (this.destroyed) return
      this.response = toIncomingMessage(response)
      this.emit('response', this.response)
    } catch (error) {
      if (this.destroyed) return
      const { hostname } = this.url
      this.destroy(await explainError(error, { hostname, lookup: this.lookup }))
    }
  }
}

const createChromeRequest = (impit = {}, headers) => {
  const callerNames = callerHeaderNames(impit, headers)
  const omitted = toNames([
    ...CONNECTION_HEADERS,
    ...(impit.omitHeaders ?? []),
    ...GOT_HEADERS.filter(name => !callerNames.has(name))
  ])
  return (url, options) =>
    new ChromeRequest(url, {
      getProxyUrl: impit.getProxyUrl,
      headers: Object.fromEntries(
        Object.entries(options.headers).filter(
          ([name, value]) => value !== undefined && !omitted.has(name.toLowerCase())
        )
      ),
      lookup: options.lookup
    })
}

const withChrome = (impit, gotOpts) => {
  if (!canPresentChrome(impit, gotOpts)) return gotOpts
  const request = createChromeRequest(impit, gotOpts.headers)
  return {
    ...gotOpts,
    request: (url, options) =>
      url.protocol === 'https:' && !options.agent ? request(url, options) : undefined
  }
}

module.exports = { createChromeRequest, withChrome }
