'use strict'

const { parseUrl, isMediaUrl, isPdfUrl, memoizeOne } = require('@metascraper/helpers')
const { readFile, writeFile, rm } = require('fs/promises')
const timeSpan = require('@kikobeats/time-span')()
const debug = require('debug-logfmt')('html-get')
const { execFileSync } = require('child_process')
const PCancelable = require('p-cancelable')
const { AbortError } = require('p-retry')
const htmlEncode = require('html-encode')
const { HTTPError, ReadError, TimeoutError } = require('got')
const crypto = require('crypto')
const $ = require('tinyspawn')
const path = require('path')
const os = require('os')

const { getContentType } = require('./util')
const { recordHtmlBody, lengthenDocument, limitBody } = require('./body')
const { getOfficeFormat, isOfficeUrl } = require('./office')
const { extractSafe, isPdf } = require('./pdf')
const pageRequest = require('./page-request')
const { firstImage } = require('./pdf/first-image')
const { withoutStyles } = require('./pdf/without-styles')
const autoDomains = require('./auto-domains')
const addHtml = require('./html')
const readMarkedPage = require('./mark-hidden')
const { visibleTextLength } = require('./visible-text')

const REQ_TIMEOUT = 8000

const ABORT_TYPES = ['image', 'stylesheet', 'font']

const PDF_SIZE_TRESHOLD = 150 * 1024 // 150kb

const NOT_FOUND = 404

const PARTIAL_CONTENT = 206

const MAX_TIMER_DELAY = 2 ** 31 - 1

const HTML_TYPES = new Set(['text/html', 'application/xhtml+xml'])

const SNIFFED_AS_HTML =
  /^\s*<(?:!--|(?:!doctype html|html|head|script|iframe|h1|div|font|table|a|style|title|b|body|br|p)[\s>])/i

const WITHOUT_IMAGES = '-O preserve-images=no'

const MUTOOL_MAX_PAGE = 2 ** 31 - 1 // mutool wraps a larger page number

const pageRange = maxPages =>
  Number.isInteger(maxPages) && maxPages > 0 ? ` 1-${Math.min(maxPages, MUTOOL_MAX_PAGE)}` : ''

const firstImageSafe = async (filepath, url, opts) => {
  try {
    return await firstImage(filepath, opts)
  } catch (error) {
    debug('mutool:image:error', { url, message: error.message || error })
  }
}

const resolveWithin = (cancelable, milliseconds) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      resolve()
      cancelable.cancel()
    }, Math.min(milliseconds, MAX_TIMER_DELAY))
    cancelable.then(resolve, reject).finally(() => clearTimeout(timer))
  })

const skippedFetch = url =>
  Object.assign(Promise.resolve({ isRejected: true, url, headers: {} }), { cancel: () => {} })

const isBodyCut = error => error instanceof TimeoutError || error instanceof ReadError

const describeAttempt = attempt =>
  [attempt?.code || attempt?.message, attempt?.address].filter(Boolean).join(' ')

const describeAttempts = error => {
  const attempts = error.cause?.errors
  if (!Array.isArray(attempts)) return {}
  const errors = attempts.map(describeAttempt).filter(Boolean).join(',')
  return errors ? { errors } : {}
}

const isWholeHtmlPage = ({ headers, statusCode }, html) => {
  const contentType = getContentType(headers)
  return (
    statusCode < 300 &&
    statusCode !== PARTIAL_CONTENT &&
    (contentType === undefined ? SNIFFED_AS_HTML.test(html) : HTML_TYPES.has(contentType))
  )
}

const encodeBody = async (body, res, toEncode) => {
  if (body.length === 0) return
  try {
    return await toEncode(body, res.headers['content-type'])
  } catch (encodeError) {
    debug('fetch:encode:error', {
      url: res.url,
      message: encodeError?.message || encodeError
    })
  }
}

const fetch = PCancelable.fn(
  async (
    url,
    {
      documentStallTimeout,
      documentTimeout,
      emptyCutIsPartial = false,
      getTemporalFile,
      maxBodySize,
      maxDocumentSize,
      maxPdfPages,
      mutool,
      onHtmlPage,
      pandoc,
      reflect = false,
      timeout = REQ_TIMEOUT,
      toEncode,
      ...opts
    },
    onCancel
  ) => {
    const temporalFiles = []
    const temporalFile = (input, ext) => {
      const file = getTemporalFile(input, ext)
      temporalFiles.push(file)
      return file
    }
    const reqTimeout = reflect ? timeout / 2 : timeout
    const startedAt = Date.now()
    let deadline = startedAt + reqTimeout
    const documentDeadline =
      Number.isFinite(documentTimeout) && documentTimeout > reqTimeout
        ? startedAt + documentTimeout
        : deadline
    const allowDocumentTime = () => {
      deadline = documentDeadline
    }
    const conversion = new AbortController()
    const convertOpts = () => ({
      signal: conversion.signal,
      timeout: Number.isFinite(deadline)
        ? Math.max(Math.floor(deadline - Date.now()), 1)
        : undefined
    })

    const req = pageRequest(url, {
      ...opts,
      timeout: reqTimeout
    })

    onCancel.shouldReject = false

    onCancel(() => {
      debug('fetch:cancel', { url, reflect })
      req.cancel()
      conversion.abort()
    })

    const redirects = []
    let lastRedirect
    req.on('redirect', (updatedOptions, res) => {
      lastRedirect = res
      redirects.push({ statusCode: res.statusCode, url: res.url })
    })
    const readHtmlBody = recordHtmlBody(req)
    const bodyLimit = limitBody(req, url, { maxBodySize, maxDocumentSize, pandoc })
    if (documentStallTimeout > 0 && documentDeadline > deadline) {
      lengthenDocument(req, url, {
        deadline: documentDeadline,
        pandoc,
        stallTimeout: documentStallTimeout
      })
    }

    try {
      const res = await req.response

      let pdfMeta
      let asDocument = false
      const html = await (async () => {
        const contentType = getContentType(res.headers)

        const officeFormat = getOfficeFormat({ contentType, url: [res.url, url] })
        const convertOffice = officeFormat && (await resolvePandoc(pandoc))

        // a recognized office file never goes through mutool, even if the
        // response is mislabeled as application/pdf
        if (!convertOffice && contentType === 'application/pdf') {
          allowDocumentTime()
          pdfMeta = await extractSafe(res.body, res.url, { signal: conversion.signal })
          if (!mutool) return ''
          const file = temporalFile(url, 'pdf')
          await writeFile(file.path, res.body)
          try {
            let converted
            const source = `${file.path}${pageRange(maxPdfPages)}`
            if (res.body.length > PDF_SIZE_TRESHOLD) {
              const ofile = temporalFile(`${url}-pdf`, 'pdf')
              await mutool(`${WITHOUT_IMAGES} -o ${ofile.path} ${source}`, convertOpts())
              converted = await readFile(ofile.path, 'utf-8')
            } else {
              converted = (await mutool(`${WITHOUT_IMAGES} ${source}`, convertOpts())).stdout
            }
            if (converted) {
              if (!pdfMeta?.image && isPdf(res.body)) {
                const image = await firstImageSafe(file.path, res.url, {
                  mutool,
                  convertOpts,
                  signal: conversion.signal
                })
                pdfMeta = { ...pdfMeta, image }
              }
              asDocument = true
              return Number.isFinite(maxBodySize) && Buffer.byteLength(converted) > maxBodySize
                ? await withoutStyles(converted)
                : converted
            }
            debug('mutool:empty', { url: res.url })
          } catch (error) {
            debug('mutool:error', {
              url: res.url,
              message: error.message || error
            })
          }
          return ''
        }

        if (convertOffice) {
          allowDocumentTime()
          const file = temporalFile(res.url, officeFormat)
          await writeFile(file.path, res.body)
          try {
            const converted = await convertOffice(officeFormat, file.path, convertOpts())
            if (converted) {
              asDocument = true
              return converted
            }
            debug('pandoc:empty', { url: res.url, format: officeFormat })
          } catch (error) {
            debug('pandoc:error', {
              url: res.url,
              format: officeFormat,
              message: error.message || error
            })
          }
          if (conversion.signal.aborted) return ''
        }

        return contentType === 'text/html' || !isMediaUrl(url)
          ? await toEncode(res.body, res.headers['content-type'])
          : res.body.toString()
      })()

      if (!asDocument && isWholeHtmlPage(res, html)) onHtmlPage?.()

      return {
        headers: res.headers,
        html,
        pdfMeta,
        converted: asDocument,
        mode: 'fetch',
        url: res.url,
        statusCode: res.statusCode,
        redirects
      }
    } catch (error) {
      const limited = bodyLimit.reached
      const response = limited ? bodyLimit.response : error.response
      const reached = response ?? lastRedirect
      debug(limited ? 'fetch:limit' : 'fetch:error', {
        url,
        code: error.code,
        ...describeAttempts(error),
        message: error.message || error,
        reflect
      })
      const errorHtml =
        error instanceof HTTPError ? await encodeBody(response.body, response, toEncode) : undefined
      const answer = {
        url: reached ? reached.url : url,
        headers: reached ? reached.headers : {},
        statusCode: response ? response.statusCode : undefined,
        redirects,
        ...(errorHtml && { errorHtml })
      }
      const htmlBody = limited || isBodyCut(error) ? readHtmlBody() : undefined
      const readHtml = htmlBody && (await encodeBody(htmlBody, response, toEncode))
      if (readHtml) {
        debug('fetch:partial', { url, bytes: Buffer.byteLength(readHtml), reflect })
        return { ...answer, html: readHtml, partial: true, mode: 'fetch' }
      }
      if (limited) return { ...answer, html: '', partial: true, mode: 'fetch' }
      if (errorHtml && answer.statusCode === NOT_FOUND) {
        return { ...answer, html: errorHtml, mode: 'fetch' }
      }
      if (emptyCutIsPartial && htmlBody !== undefined) {
        debug('fetch:partial', { url, bytes: htmlBody.length, reflect })
        answer.partial = true
      }
      return reflect ? { isRejected: true, ...answer } : { ...answer, html: '', mode: 'fetch' }
    } finally {
      await removeTemporalFiles(temporalFiles)
    }
  }
)

const prerender = PCancelable.fn(
  async (
    url,
    {
      abortTypes = ABORT_TYPES,
      emptyCutIsPartial,
      fetchFallback = true,
      getBrowserless,
      gotOpts,
      headers,
      maxBodySize,
      maxDocumentSize,
      onRenderedOverLimit,
      timeout = REQ_TIMEOUT,
      toEncode,
      ...opts
    },
    onCancel
  ) => {
    let fetchRes
    let data = {}
    let isFetchResRejected = false
    let isCanceled = false

    onCancel(() => {
      isCanceled = true
      fetchRes.cancel()
    })

    try {
      fetchRes = fetchFallback
        ? fetch(url, {
          reflect: true,
          toEncode,
          ...gotOpts,
          emptyCutIsPartial,
          headers,
          maxBodySize,
          maxDocumentSize,
          timeout
        })
        : skippedFetch(url)
      const browserless = await getBrowserless()
      if (isCanceled) return

      const getPayload = browserless.evaluate(
        async (page, response) => {
          if (!response) throw new AbortError('empty response')

          const { html } = await readMarkedPage(page)

          return {
            headers: response.headers(),
            html,
            mode: 'prerender',
            url: response.url(),
            statusCode: response.status(),
            redirects: response
              .request()
              .redirectChain()
              .map(req => ({
                statusCode: req.response().status(),
                url: req.url()
              }))
          }
        },
        {
          flattenShadowDOM: true,
          timeout,
          headers,
          abortTypes
        }
      )

      const payload = await getPayload(url, opts)
      const isOverLimit =
        Number.isFinite(maxBodySize) && Buffer.byteLength(payload.html) > maxBodySize
      if (isOverLimit) onRenderedOverLimit?.()
      // a 4xx/5xx challenge page still prerenders; only cancel
      // fetch when prerender is actually usable, otherwise keep a 2xx/3xx fetch.
      if (isOverLimit || payload.statusCode >= 400) {
        const { isRejected, ...dataProps } = await fetchRes
        if (!isRejected && dataProps.statusCode < 400) {
          debug('prerender', {
            url,
            state: 'fallback',
            statusCode: payload.statusCode,
            isOverLimit
          })
          return dataProps
        }
      }
      await fetchRes.cancel()
      debug('prerender', { url, state: isOverLimit ? 'limit' : 'success' })
      return isOverLimit ? { ...payload, html: '', partial: true } : payload
    } catch (err) {
      const { isRejected, ...dataProps } = await fetchRes

      debug('prerender:error', {
        url,
        isRejected,
        error: err.message
      })

      isFetchResRejected = isRejected
      data = dataProps
    }

    return isFetchResRejected ? { ...data, html: '', mode: 'prerender' } : data
  }
)

const modes = { fetch, prerender }

const isInsideEmbeddedDocument = el => {
  let node = el.parent
  while (node) {
    const tag = node.tagName
    if (tag === 'svg' || tag === 'math') return true
    node = node.parent
  }
  return false
}

// Custom element names must contain a hyphen, but SVG/MathML also use
// hyphenated tags (e.g. font-face) that are not shadow hosts.
const hasShadowDOM = $ =>
  $('*')
    .toArray()
    .some(el => el.tagName?.includes('-') && !isInsideEmbeddedDocument(el))

const isFetchMode = url => {
  const parsedUrl = parseUrl(url)
  return autoDomains.some(conditions =>
    conditions.every(([prop, value]) => parsedUrl[prop] === value)
  )
}

const defaultGetMode = (url, { prerender }) => {
  if (prerender === false || isMediaUrl(url) || isPdfUrl(url) || isOfficeUrl(url)) {
    return 'fetch'
  }
  if (prerender === true) return 'prerender'
  return isFetchMode(url) ? 'fetch' : 'prerender'
}

const defaultGetTemporalFile = (input, ext) => {
  const name = crypto.randomUUID()
  return { path: path.join(os.tmpdir(), ext === undefined ? name : `${name}.${ext}`) }
}

const removeTemporalFiles = files =>
  Promise.all(
    files.map(file =>
      rm(file.path, { force: true }).catch(error =>
        debug('temporal:error', { path: file.path, message: error.message })
      )
    )
  )

// Resolve a binary path once and cache it: html-get owns the pandoc/mutool
// lookup, so both the internal runners and the exposed accessors share a single
// `which` per binary for the whole process. execFileSync (no shell) is faster
// than execSync and free of any interpolation surface.
const whichCache = new Map()
const whichSync = bin => {
  if (!whichCache.has(bin)) {
    let resolved
    try {
      resolved = execFileSync('which', [bin], {
        stdio: ['pipe', 'pipe', 'ignore']
      })
        .toString()
        .trim()
    } catch (_) {}
    whichCache.set(bin, resolved)
  }
  return whichCache.get(bin)
}

const spawnOptions = ({ signal, timeout } = {}) => ({ signal, timeout, killSignal: 'SIGKILL' })

// The default mutool runner is wired as a default parameter (evaluated on every
// call), so memoizeOne builds it once instead of rebuilding it per request.
const defaultMutool = memoizeOne(() => {
  const mutoolPath = whichSync('mutool')
  if (!mutoolPath) return
  return (args, opts) => $(`${mutoolPath} draw -q -F html ${args}`, spawnOptions(opts))
})

const PANDOC_SANDBOX = '--sandbox'

const PANDOC_LIST_FORMATS = [PANDOC_SANDBOX, '--list-input-formats']

const PANDOC_VERSION = [PANDOC_SANDBOX, '--version']

const PANDOC_SANDBOXED_EMBED_VERSION = '3.6'

const sandboxesEmbedding = versionOutput => {
  const [, version] = /^pandoc\S* ([\d.]+)/.exec(versionOutput) ?? []
  return version?.localeCompare(PANDOC_SANDBOXED_EMBED_VERSION, 'en', { numeric: true }) >= 0
}

const createPandoc = (pandocPath, inputFormats, versionOutput) => {
  const embedResources = sandboxesEmbedding(versionOutput) ? ['--embed-resources'] : []
  const supported = new Set(inputFormats.toString().trim().split(/\s+/))
  return async (format, filepath, opts) => {
    if (!supported.has(format)) return
    // array form keeps `filepath` a single argv entry even if it has spaces
    const { stdout } = await $(
      pandocPath,
      [
        PANDOC_SANDBOX,
        `--from=${format}`,
        '--to=html',
        '--standalone',
        ...embedResources,
        filepath
      ],
      spawnOptions(opts)
    )
    return stdout.trim() ? stdout : undefined
  }
}

// a broken/incompatible pandoc can throw while probing (or on the runner); in
// either case conversion stays disabled instead of breaking the request
const defaultPandoc = memoizeOne(() => {
  try {
    const pandocPath = whichSync('pandoc')
    if (!pandocPath) return
    const probe = args => execFileSync(pandocPath, args, { stdio: ['pipe', 'pipe', 'ignore'] })
    return createPandoc(pandocPath, probe(PANDOC_LIST_FORMATS), probe(PANDOC_VERSION).toString())
  } catch (_) {}
})

// The pandoc probe spawns the binary (~30-100ms). Most processes never fetch an
// office document, so getHTML defers it to the first one and runs it async.
const loadDefaultPandoc = memoizeOne(async () => {
  try {
    const pandocPath = whichSync('pandoc')
    if (!pandocPath) return
    const [formats, version] = await Promise.all(
      [PANDOC_LIST_FORMATS, PANDOC_VERSION].map(args => $(pandocPath, args))
    )
    return createPandoc(pandocPath, formats.stdout, version.stdout)
  } catch (_) {}
})

const DEFAULT_PANDOC = Symbol('defaultPandoc')

const resolvePandoc = pandoc => (pandoc === DEFAULT_PANDOC ? loadDefaultPandoc() : pandoc)

const getContent = PCancelable.fn(
  (
    url,
    mode,
    {
      documentStallTimeout,
      documentTimeout,
      emptyCutIsPartial,
      fetchFallback,
      getBrowserless,
      getTemporalFile,
      gotOpts,
      headers,
      maxBodySize,
      maxDocumentSize,
      maxPdfPages,
      mutool,
      onHtmlPage,
      onRenderedOverLimit,
      pandoc,
      puppeteerOpts,
      rewriteUrls,
      rewriteHtml,
      toEncode
    },
    onCancel
  ) => {
    const isFetchMode = mode === 'fetch'

    const fetchOpts = isFetchMode
      ? {
          headers,
          toEncode,
          mutool,
          onHtmlPage,
          pandoc,
          getTemporalFile,
          ...gotOpts,
          documentStallTimeout,
          documentTimeout,
          emptyCutIsPartial,
          maxBodySize,
          maxDocumentSize,
          maxPdfPages
        }
      : {
          headers,
          toEncode,
          emptyCutIsPartial,
          fetchFallback,
          getBrowserless,
          gotOpts,
          maxBodySize,
          maxDocumentSize,
          onRenderedOverLimit,
          ...puppeteerOpts
        }

    const promise = modes[mode](url, fetchOpts)
    let stopped = false
    onCancel(() => {
      stopped = true
      promise.cancel()
    })

    return promise.then(async content => {
      const { pdfMeta, converted, ...rest } = content
      const $ = await addHtml.inTurns(
        {
          ...rest,
          pdfMeta,
          converted,
          ...(isFetchMode ? puppeteerOpts : undefined),
          rewriteUrls,
          rewriteHtml
        },
        { shouldStop: () => stopped }
      )

      return { ...rest, $ }
    })
  }
)

module.exports = PCancelable.fn(
  async (
    input,
    {
      acceptRenderedText = () => true,
      documentStallTimeout,
      documentTimeout,
      emptyCutIsPartial,
      encoding = 'utf-8',
      getBrowserless,
      getMode = defaultGetMode,
      getTemporalFile = defaultGetTemporalFile,
      gotOpts,
      headers,
      maxBodySize,
      maxDocumentSize,
      maxPdfPages,
      minVisibleText,
      mutool = defaultMutool(),
      pandoc = DEFAULT_PANDOC,
      prerender = 'auto',
      puppeteerOpts,
      retryFailedPrerender = true,
      rewriteHtml = false,
      rewriteUrls = false,
      serializeHtml = $ => ({ html: $.html() })
    } = {},
    onCancel
  ) => {
    if (!getBrowserless && prerender !== false) {
      throw TypeError(
        "Need to provide a `getBrowserless` function. Try to pass `getBrowserless: require('browserless')`"
      )
    }

    const targetUrl = String(input)
    const toEncode = htmlEncode(encoding)
    const reqMode = getMode(targetUrl, { prerender })

    const duration = timeSpan()
    let isRenderedOverLimit = false
    let isHtmlPage = false

    const promise = getContent(targetUrl, reqMode, {
      documentStallTimeout,
      documentTimeout,
      emptyCutIsPartial,
      getBrowserless,
      getTemporalFile,
      gotOpts,
      headers,
      maxBodySize,
      maxDocumentSize,
      maxPdfPages,
      mutool,
      onHtmlPage: () => {
        isHtmlPage = true
      },
      onRenderedOverLimit: () => {
        isRenderedOverLimit = true
      },
      pandoc,
      puppeteerOpts,
      rewriteUrls,
      rewriteHtml,
      toEncode
    })

    onCancel(() => promise.cancel())

    let { mode, html, $, ...payload } = await promise

    let shadowDOM = hasShadowDOM($)
    const isTextChecked = minVisibleText > 0
    const fetchedText =
      isTextChecked && isHtmlPage ? visibleTextLength($, minVisibleText) : undefined
    const lacksText = isTextChecked ? fetchedText < minVisibleText : undefined
    const rendersForShadowDOM = shadowDOM && (reqMode === 'fetch' || retryFailedPrerender)
    const rendersOnlyForText = lacksText && !rendersForShadowDOM
    const renderOpts = rendersOnlyForText
      ? { ...puppeteerOpts, timeout: (puppeteerOpts?.timeout ?? REQ_TIMEOUT) - duration() }
      : puppeteerOpts
    const hasTimeToRender = !rendersOnlyForText || renderOpts.timeout > 0

    if (
      mode === 'fetch' &&
      (lacksText || rendersForShadowDOM) &&
      hasTimeToRender &&
      !isRenderedOverLimit &&
      !payload.errorHtml &&
      getBrowserless &&
      prerender !== false
    ) {
      debug('retrying with prerender', { url: targetUrl, shadowDOM, lacksText })
      const prerenderPromise = getContent(targetUrl, 'prerender', {
        fetchFallback: false,
        getBrowserless,
        getTemporalFile,
        gotOpts,
        headers,
        maxBodySize,
        maxDocumentSize,
        mutool,
        puppeteerOpts: renderOpts,
        rewriteUrls,
        rewriteHtml,
        toEncode
      })
      onCancel(() => prerenderPromise.cancel())
      const prerenderResult = await (rendersOnlyForText
        ? resolveWithin(prerenderPromise, renderOpts.timeout)
        : prerenderPromise)
      // Same rule as the prerender 4xx fetch fallback: challenge HTML is
      // still a successful prerender, so only replace a working fetch
      // when the retry is actually usable.
      const isUsable = prerenderResult?.html && prerenderResult.statusCode < 400
      const showsMoreText = () => visibleTextLength(prerenderResult.$, minVisibleText) > fetchedText
      const replacesFetch = () =>
        !rendersOnlyForText || (showsMoreText() && acceptRenderedText(prerenderResult))
      if (isUsable && (await replacesFetch())) {
        ;({ mode, html, $, ...payload } = prerenderResult)
        shadowDOM = hasShadowDOM($)
      }
    }

    return Object.assign(payload, {
      ...serializeHtml($),
      stats: { mode, timing: duration(), shadowDOM, ...(lacksText !== undefined && { lacksText }) }
    })
  }
)

module.exports.REQ_TIMEOUT = REQ_TIMEOUT
module.exports.ABORT_TYPES = ABORT_TYPES
module.exports.PDF_SIZE_TRESHOLD = PDF_SIZE_TRESHOLD
module.exports.isFetchMode = isFetchMode
module.exports.getContent = getContent
module.exports.defaultMutool = defaultMutool
module.exports.defaultPandoc = defaultPandoc

// html-get already resolves pandoc/mutool for office and PDF conversion; expose
// the cached paths so a consumer (e.g. the microlink api markdown pipeline)
// reuses them instead of running its own `which`. Each returns undefined when
// the binary is not installed. Lazy: nothing runs until first call.
module.exports.getPandocPath = () => whichSync('pandoc')
module.exports.getMutoolPath = () => whichSync('mutool')
module.exports.extractPdf = require('./pdf').extract
module.exports.extractPdfSafe = extractSafe
module.exports.isPdf = require('./pdf').isPdf
module.exports.isPdfLink = require('./pdf').isPdfLink
module.exports.pdfToHtml = async (input, url, opts) => {
  const pdfMeta = await extractSafe(input, url, opts)
  return addHtml({
    html: '',
    url,
    headers: { 'content-type': 'application/pdf' },
    pdfMeta
  }).html()
}
