'use strict'

const { getContentLength, getContentType } = require('./util')
const { getOfficeFormat } = require('./office')

const HTML_DOCUMENT_TYPES = ['text/html', 'application/xhtml+xml']

const isHtml = res => HTML_DOCUMENT_TYPES.includes(getContentType(res.headers))

const onBytesReadBeforeError = (res, listener) =>
  res.on('data', chunk => {
    if (Buffer.isBuffer(chunk)) listener(chunk)
  })

const recordHtmlBody = req => {
  let chunks = []
  let recording = false
  req.on('request', () => {
    chunks = []
    recording = false
  })
  req.on('response', res => {
    if (isHtml(res) && req.resolvesWith(res)) {
      recording = true
      onBytesReadBeforeError(res, chunk => chunks.push(chunk))
    }
  })
  return () => (recording ? Buffer.concat(chunks) : undefined)
}

const isEncoded = headers => {
  const encoding = headers['content-encoding']
  return Boolean(encoding) && encoding.toLowerCase() !== 'identity'
}

const isDocument = (res, url, pandoc) => {
  const contentType = getContentType(res.headers)
  if (contentType === 'application/pdf') return true
  return Boolean(pandoc) && Boolean(getOfficeFormat({ contentType, url: [res.url, url] }))
}

const limitBody = (req, url, { maxBodySize, maxDocumentSize, pandoc }) => {
  const limit = { reached: false, response: undefined }
  const stop = res => {
    limit.reached = true
    limit.response = res
    req.cancel()
  }
  req.on('response', res => {
    const maxSize = isDocument(res, url, pandoc) ? maxDocumentSize : maxBodySize
    if (!Number.isFinite(maxSize)) return
    const announced = isEncoded(res.headers) ? NaN : getContentLength(res.headers)
    if (announced > maxSize) stop(res)
    let received = 0
    onBytesReadBeforeError(res, chunk => {
      received += chunk.length
      if (received > maxSize) stop(res)
    })
  })
  return limit
}

module.exports = { recordHtmlBody, limitBody }
