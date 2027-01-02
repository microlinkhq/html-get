'use strict'

const { addAbortListener, EventEmitter } = require('events')
const { default: got, AbortError, HTTPError, RetryError } = require('got')

const FORWARDED_EVENTS = ['request', 'response', 'redirect']
const DECOMPRESSION_DROPPED_HEADERS = ['content-encoding', 'content-length']

const isResponseOk = response => {
  const { statusCode } = response
  if ((statusCode >= 200 && statusCode <= 299) || statusCode === 304) return true
  if (statusCode < 300 || statusCode > 399) return false
  const { followRedirect } = response.request.options
  if (typeof followRedirect !== 'function') return !followRedirect
  return response.ok ?? !followRedirect(response)
}

const keepWireHeaders = ({ headers, rawHeaders = [] }) => {
  for (const name of DECOMPRESSION_DROPPED_HEADERS) {
    const values = rawHeaders.filter(
      (_, index) => index % 2 && rawHeaders[index - 1].toLowerCase() === name
    )
    if (values.length > 0) headers[name] = values.join(', ')
  }
}

const toGotOptions = opts => {
  const options = { ...opts }
  if (typeof options.timeout === 'number') options.timeout = { request: options.timeout }
  if (typeof options.retry === 'number') options.retry = { limit: options.retry }
  return options
}

const runBeforeError = async (error, hooks = []) => {
  for (const hook of hooks) error = await hook(error)
  return error
}

/**
 * `got.stream` that settles as got's promise API does. The promise API of got 12
 * and later emits `response` once the body is read, too late to limit it, and a
 * got stream does not run `afterResponse` hooks. Failures go back to got through
 * `_beforeError`, as got's promise API does, so got alone decides what it retries.
 *
 * `lengthen` moves the time the request may take: when its timer ends, got reads
 * `timeout.request` again and waits for what was added. It follows the bytes on the
 * wire, since a zstd decoder is silent until a whole block arrives. It counts from
 * got's `_startedAt`, which precedes the `request` event when the request function
 * is async, as with `http2`. A retry copies the options, so it gets the fetch
 * timeout back, counted from now so its hooks cannot carry it past the deadline,
 * and none is waited for or started past it.
 */
const pageRequest = (url, { throwHttpErrors = true, ...opts }) => {
  const req = new EventEmitter()
  const { beforeError } = opts.hooks ?? {}
  let { afterResponse = [] } = opts.hooks ?? {}
  let stream
  let aborting
  let lengthenedUntil
  const fetchTimeout = toGotOptions(opts).timeout?.request

  const stopWatchingSignal = () => aborting?.[Symbol.dispose]()

  const retryOnlyBefore = (deadline, retry) => {
    const { calculateDelay } = retry
    retry.calculateDelay = async attempt => {
      const delay = await calculateDelay(attempt)
      return Date.now() + delay < deadline ? delay : 0
    }
  }

  const retryWith = async ({ preserveHooks, ...updatedOptions } = {}) => {
    throw Object.assign(new RetryError(stream), { hookRetry: { preserveHooks, updatedOptions } })
  }

  const acceptHookRetry = ({ preserveHooks, updatedOptions }) => {
    if (!preserveHooks) afterResponse = []
    throwHttpErrors = updatedOptions.throwHttpErrors ?? throwHttpErrors
    return { ...toGotOptions(updatedOptions), throwHttpErrors: false }
  }

  req.resolvesWith = res => !throwHttpErrors || isResponseOk(res)

  req.response = new Promise((resolve, reject) => {
    const rejectAfterHooks = async error =>
      reject(await runBeforeError(error, beforeError).catch(hookError => hookError))

    const finish = async (res, body) => {
      res.rawBody = res.body = body
      let response = res
      for (const hook of afterResponse) {
        response = await hook(response, retryWith)
        if (stream.destroyed) return
      }
      if (!isResponseOk(response)) throw new HTTPError(response)
      resolve(response)
    }

    const attempt = nextStream => {
      stopWatchingSignal()
      stream = nextStream
      const chunks = []
      let wireResponse
      nextStream.on('request', request => {
        request.prependOnceListener('response', res => {
          wireResponse = res
        })
      })
      req.lengthen = ({ deadline, stallTimeout }) => {
        if (!wireResponse) return
        const { timeout, retry } = nextStream.options
        lengthenedUntil = deadline
        retryOnlyBefore(deadline, retry)
        const waitForNextBytes = () => {
          const until = Math.min(Date.now() + stallTimeout, deadline)
          timeout.request = Math.max(timeout.request, until - nextStream._startedAt)
        }
        waitForNextBytes()
        wireResponse.on('data', waitForNextBytes)
      }
      nextStream.on('response', keepWireHeaders)
      for (const event of FORWARDED_EVENTS) {
        nextStream.on(event, (...args) => req.emit(event, ...args))
      }
      nextStream.on('response', res => {
        nextStream.on('data', chunk => chunks.push(chunk))
        nextStream.on('end', () => {
          const { signal } = nextStream.options
          aborting =
            signal && addAbortListener(signal, () => nextStream.destroy(new AbortError(nextStream)))
          finish(res, Buffer.concat(chunks)).catch(error => nextStream._beforeError(error))
        })
      })
      nextStream.on('retry', (retryCount, error, createRetryStream) => {
        if (lengthenedUntil) {
          const timeLeft = lengthenedUntil - Date.now()
          if (timeLeft <= 0) return rejectAfterHooks(error)
          nextStream.options.timeout.request = Math.min(fetchTimeout, timeLeft)
        }
        const overrides = error.hookRetry && acceptHookRetry(error.hookRetry)
        const retryStream = createRetryStream(overrides)
        if (lengthenedUntil) retryStream._startedAt = Date.now()
        attempt(retryStream)
      })
      nextStream.on('error', error => {
        if (!(error instanceof HTTPError)) return reject(error)
        if (!throwHttpErrors) return resolve(error.response)
        rejectAfterHooks(error)
      })
      nextStream.end()
    }

    req.cancel = () => {
      stream?.destroy()
      reject(new Error('The request was cancelled'))
    }

    attempt(got.stream(url, { ...toGotOptions(opts), throwHttpErrors: false }))
  }).finally(stopWatchingSignal)

  return req
}

module.exports = pageRequest
