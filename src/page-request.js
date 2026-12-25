'use strict'

const { EventEmitter } = require('events')
const { default: got, HTTPError, RequestError } = require('got')

const FORWARDED_EVENTS = ['request', 'response', 'redirect']

const isResponseOk = ({ statusCode, request }) =>
  (statusCode >= 200 && statusCode <= (request.options.followRedirect ? 299 : 399)) ||
  statusCode === 304

const toGotOptions = ({ timeout, retry, ...opts }) => ({
  ...opts,
  timeout: typeof timeout === 'number' ? { request: timeout } : timeout,
  retry: typeof retry === 'number' ? { limit: retry } : retry
})

const retryAfterOf = ({ headers }) => {
  const value = headers['retry-after']
  if (value === undefined) return
  if (/^\d+$/.test(value)) return Number(value) * 1000
  const delay = Number.isNaN(Number(value)) ? Date.parse(value) - Date.now() : NaN
  return Number.isNaN(delay) ? undefined : delay
}

const willRetry = res => {
  const { retry, method, timeout } = res.request.options
  if (res.retryCount >= retry.limit) return false
  if (!retry.methods.includes(method) || !retry.statusCodes.includes(res.statusCode)) return false
  const retryAfter = retryAfterOf(res)
  if (retryAfter === undefined) return res.statusCode !== 413
  return retryAfter <= (retry.maxRetryAfter ?? timeout.request ?? Infinity)
}

const toRequestError = (error, stream) =>
  error instanceof RequestError ? error : new RequestError(error.message, error, stream)

const runBeforeError = async (error, hooks = []) => {
  for (const hook of hooks) error = await hook(error)
  return error
}

/**
 * `got.stream` that settles as got's promise API does. The promise API of got 12
 * and later emits `response` once the body is read, too late to limit it, and a
 * got stream does not run `afterResponse` hooks.
 */
const pageRequest = (url, { throwHttpErrors = true, ...opts }) => {
  const req = new EventEmitter()
  const { afterResponse = [], beforeError } = opts.hooks ?? {}
  let stream
  let isCancelled = false

  const retryWith = index => updatedOptions =>
    pageRequest(url, {
      ...opts,
      ...updatedOptions,
      headers: { ...opts.headers, ...updatedOptions.headers },
      hooks: { ...opts.hooks, afterResponse: afterResponse.slice(0, index) },
      retry: 0,
      throwHttpErrors: false
    }).response

  const runAfterResponse = async res => {
    for (const [index, hook] of afterResponse.entries()) res = await hook(res, retryWith(index))
    return res
  }

  req.response = new Promise((resolve, reject) => {
    const fail = async error => {
      const failure = runBeforeError(toRequestError(error, stream), beforeError)
      reject(await failure.catch(hookError => hookError))
    }

    const finish = async (res, body) => {
      res.rawBody = res.body = body
      const response = await runAfterResponse(res)
      if (throwHttpErrors && !isResponseOk(response)) throw new HTTPError(response)
      resolve(response)
    }

    // The hooks count every answer, a discarded one too. Cutting it raises the
    // error got retries.
    const discard = async res => {
      res.rawBody = res.body = Buffer.alloc(0)
      await runAfterResponse(res)
      res.destroy()
    }

    const attempt = nextStream => {
      stream = nextStream
      const chunks = []
      for (const event of FORWARDED_EVENTS) stream.on(event, (...args) => req.emit(event, ...args))
      stream.on('response', res => {
        if (isCancelled) return
        if (throwHttpErrors && willRetry(res)) return discard(res).catch(fail)
        stream.on('data', chunk => chunks.push(chunk))
        stream.on('end', () => finish(res, Buffer.concat(chunks)).catch(fail))
      })
      stream.on('retry', (retryCount, error, createRetryStream) => attempt(createRetryStream()))
      stream.on('error', reject)
      stream.end()
    }

    req.cancel = () => {
      isCancelled = true
      stream?.destroy()
      reject(new Error('The request was cancelled'))
    }

    attempt(got.stream(url, { ...toGotOptions(opts), throwHttpErrors: false }))
  })

  return req
}

module.exports = pageRequest
module.exports.isResponseOk = isResponseOk
