import type { CheerioAPI } from 'cheerio'
import PCancelable = require('p-cancelable')

declare namespace htmlGet {
  /**
   * Result returned by html-get
   */
  interface HtmlGetResult {
    /** The HTML content */
    html: string
    /** Response headers */
    headers: Record<string, string | string[] | undefined>
    /** Final URL after redirects */
    url: string
    /** HTTP status code */
    statusCode: number | undefined
    /** Redirect history */
    redirects: Array<{ statusCode: number; url: string }>
    /** Set when an HTML page stopped arriving part way (a timeout or a dropped connection): `html` is what arrived before it. With `emptyCutIsPartial`, also set when it stopped before any of it could be read: `html` then holds none of the body. Also set when the response was over `maxBodySize` or `maxDocumentSize`: `html` then holds what an HTML page sent before the limit, or none of the body. Also set, with none of the page in `html`, when a rendered page was over `maxBodySize` and the fetch next to it got an error */
    partial?: true
    /** The body of an HTTP error the fetch got, decoded like `html`, which holds none of it except on a 404: for detecting a block page without extracting from it */
    errorHtml?: string
    /** Statistics about the request */
    stats: {
      mode: 'fetch' | 'prerender'
      timing: number
      shadowDOM: boolean
      /** With `minVisibleText`: whether the page got by fetching, a whole HTML page answered 2xx in `fetch` mode, had less visible text than it */
      lacksText?: boolean
    }
  }

  interface HtmlGetContent extends Omit<HtmlGetResult, 'stats'> {
    /** Mode used: 'fetch' or 'prerender' */
    mode: 'fetch' | 'prerender'
    /** Parsed HTML (Cheerio) */
    $: CheerioAPI
  }

  interface ConvertOptions {
    /** Aborted when the fetch is canceled; the default runners kill the process */
    signal: AbortSignal
    /** Milliseconds left of the fetch timeout, undefined when it is not a number; the default runners kill the process after it */
    timeout?: number
  }

  type Pandoc = (
    format: string,
    filepath: string,
    options?: ConvertOptions
  ) => Promise<string | undefined>

  type Mutool = (args: string, options?: ConvertOptions) => any

  /**
   * Options for html-get
   */
  interface HtmlGetOptions {
    /** With `minVisibleText`: asked about the page a browser loaded only for its text, once it shows more visible text than the fetched one; the fetched page stays the answer unless it returns, or resolves to, a truthy value, and its error rejects the request (default: it is accepted) */
    acceptRenderedText?: (rendered: HtmlGetContent) => boolean | Promise<boolean>
    /** Milliseconds a PDF or office document may go without sending a byte; setting it lets the download take up to `documentTimeout` instead of the fetch timeout (default: the download stays within the fetch timeout) */
    documentStallTimeout?: number
    /** Finite milliseconds from the start of the fetch a PDF or office document may take, when longer than the fetch timeout */
    documentTimeout?: number
    /** Mark an HTML page partial when its body stopped arriving before any of it could be read (default: false) */
    emptyCutIsPartial?: boolean
    /** Character encoding for HTML (default: 'utf-8') */
    encoding?: string
    /** Function that returns a browserless instance (required unless prerender is false) */
    getBrowserless?: () => Promise<any>
    /** Most bytes, after decompression, read from a response that is not a PDF or office document, and most bytes of a page the browser rendered; unlimited when not finite */
    maxBodySize?: number
    /** Most bytes, after decompression, read from a PDF, or an office document (by content-type or URL extension) while pandoc is not turned off; unlimited when not finite */
    maxDocumentSize?: number
    /** Most pages, from the first, mutool draws into the html of a PDF; every page when not a positive integer */
    maxPdfPages?: number
    /** Function to determine the mode ('fetch' or 'prerender') */
    getMode?: (url: string, options: { prerender: boolean | 'auto' }) => 'fetch' | 'prerender'
    /** Function to create temporary files */
    getTemporalFile?: (input: string, ext?: string) => { path: string }
    /** Options passed to got (the HTTP client) */
    gotOpts?: Record<string, any>
    /** Request headers */
    headers?: Record<string, string>
    /** Fewest characters of visible text, whitespace aside, a page got by fetching needs not to be loaded with prerender; off when not a positive number */
    minVisibleText?: number
    /** Mutool function for PDF processing, or false to disable */
    mutool?: Mutool | false
    /** Pandoc function for office documents, or false to disable */
    pandoc?: Pandoc | false
    /** Prerender mode: true, false, or 'auto' (default) */
    prerender?: boolean | 'auto'
    /** Options passed to Puppeteer */
    puppeteerOpts?: Record<string, any>
    /** Load a page again for its custom elements when its first prerender failed (default: true) */
    retryFailedPrerender?: boolean
    /** Rewrite relative URLs to absolute */
    rewriteUrls?: boolean
    /** Rewrite common HTML meta tag mistakes */
    rewriteHtml?: boolean
    /** Function to serialize HTML (default: $ => ({ html: $.html() })) */
    serializeHtml?: ($: CheerioAPI) => { html: string }
  }

  interface GetContentOptions
    extends Pick<
      HtmlGetOptions,
      | 'documentStallTimeout'
      | 'documentTimeout'
      | 'emptyCutIsPartial'
      | 'getBrowserless'
      | 'getTemporalFile'
      | 'gotOpts'
      | 'headers'
      | 'maxBodySize'
      | 'maxDocumentSize'
      | 'maxPdfPages'
      | 'mutool'
      | 'pandoc'
      | 'puppeteerOpts'
      | 'rewriteUrls'
      | 'rewriteHtml'
    > {
    toEncode: (content: Uint8Array, contentType?: string) => string | Promise<string>
  }

  interface PdfMeta {
    title?: string | null
    author?: string | null
    authors?: string | null
    description?: string | null
    publisher?: string | null
    date?: string | null
    lang?: string | null
    image?: string | null
    logo?: string | null
  }

  /**
   * Check if a URL should use 'fetch' mode (no prerender needed)
   */
  function isFetchMode(url: string): boolean

  /**
   * Get content directly with a specific mode
   */
  function getContent(
    url: string,
    mode: 'fetch' | 'prerender',
    options: GetContentOptions
  ): PCancelable<HtmlGetContent>

  /**
   * Default mutool function (returns undefined if mutool is not installed)
   */
  function defaultMutool(): Mutool | undefined

  /**
   * Default pandoc function (returns undefined if pandoc is not installed)
   */
  function defaultPandoc(): Pandoc | undefined

  /**
   * Path of the pandoc binary, or undefined if pandoc is not installed
   */
  function getPandocPath(): string | undefined

  /**
   * Path of the mutool binary, or undefined if mutool is not installed
   */
  function getMutoolPath(): string | undefined

  /**
   * Default request timeout in milliseconds
   */
  const REQ_TIMEOUT: number

  /**
   * Default abort types for prerendering
   */
  const ABORT_TYPES: string[]

  /**
   * PDF size threshold in bytes (150KB)
   */
  const PDF_SIZE_TRESHOLD: number

  /** Read title, author, date, and the rest from PDF bytes. */
  function extractPdf(input: {
    url: string
    pdf: ArrayBuffer | ArrayBufferView
    maxPages?: number
    signal?: AbortSignal
  }): Promise<PdfMeta>

  /** `extractPdf` that returns undefined on a non-PDF or a parse error. */
  function extractPdfSafe(
    input: ArrayBuffer | ArrayBufferView,
    url: string,
    opts?: { maxPages?: number; signal?: AbortSignal }
  ): Promise<PdfMeta | undefined>

  /** `true` when the bytes start with `%PDF` (junk before the header is allowed). */
  function isPdf(input: ArrayBuffer | ArrayBufferView): boolean

  /** `true` when `url` looks like a PDF link. */
  function isPdfLink(url?: string): boolean

  /** Empty HTML document with PDF metadata stamped as meta tags. */
  function pdfToHtml(
    input: ArrayBuffer | ArrayBufferView,
    url: string,
    opts?: { maxPages?: number; signal?: AbortSignal }
  ): Promise<string>
}

/**
 * Main function to get HTML from a URL
 */
declare function htmlGet(
  targetUrl: string | URL,
  options?: htmlGet.HtmlGetOptions
): PCancelable<htmlGet.HtmlGetResult>

export = htmlGet
