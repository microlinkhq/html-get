import getHTML from '../index.js'
import type {
  HtmlGetResult,
  HtmlGetContent,
  HtmlGetOptions,
  GetContentOptions,
  PdfMeta,
  Pandoc,
  Mutool
} from '../index.js'

const options: HtmlGetOptions = { prerender: false, rewriteUrls: true, pandoc: false, documentTimeout: 60000, retryFailedPrerender: false }
const request = getHTML('https://example.com', options)
request.cancel()
const result: HtmlGetResult = await request
const status: number | undefined = result.statusCode
const mode: 'fetch' | 'prerender' = result.stats.mode
const shadowDOM: boolean = result.stats.shadowDOM
const partial: true | undefined = result.partial
const errorHtml: string | undefined = result.errorHtml

const contentOptions: GetContentOptions = { mutool: false, documentTimeout: 60000, maxPdfPages: 20, toEncode: (content: Uint8Array) => new TextDecoder().decode(content) }
const content: HtmlGetContent = await getHTML.getContent('https://example.com', 'fetch', contentOptions)
const title: string = content.$('title').text()

const meta: PdfMeta | undefined = await getHTML.extractPdfSafe(new Uint8Array(), 'https://example.com/a.pdf')
const pandoc: Pandoc | undefined = getHTML.defaultPandoc()
const mutool: Mutool | undefined = getHTML.defaultMutool()
const paths: Array<string | undefined> = [getHTML.getPandocPath(), getHTML.getMutoolPath()]
const flags: boolean[] = [getHTML.isFetchMode('https://example.com'), getHTML.isPdf(new Uint8Array()), getHTML.isPdfLink('https://example.com/a.pdf')]
const numbers: number[] = [getHTML.REQ_TIMEOUT, getHTML.PDF_SIZE_TRESHOLD]
const abortTypes: string[] = getHTML.ABORT_TYPES
const html: string = await getHTML.pdfToHtml(new Uint8Array(), 'https://example.com/a.pdf')
const extracted: PdfMeta = await getHTML.extractPdf({ url: 'https://example.com/a.pdf', pdf: new Uint8Array() })

console.log(status, mode, shadowDOM, partial, errorHtml, title, meta, pandoc, mutool, paths, flags, numbers, abortTypes, html, extracted)

type HasDefault = 'default' extends keyof typeof getHTML ? true : false
const hasDefault: HasDefault = false

// @ts-expect-error the result has no top-level mode, it lives in stats
console.log(result.mode, hasDefault)
// @ts-expect-error the module exports no htmlGet member
console.log(getHTML.htmlGet)
// @ts-expect-error the serialized result has no Cheerio instance
console.log(result.$)
getHTML('https://example.com', { maxBodySize: 32 * 1024 * 1024, maxDocumentSize: 256 * 1024 * 1024 })

// @ts-expect-error maxBodySize is a number of bytes
getHTML('https://example.com', { maxBodySize: '32MB' })
// @ts-expect-error maxDocumentSize is a number of bytes
getHTML('https://example.com', { maxDocumentSize: '256MB' })

getHTML('https://example.com', { maxPdfPages: 20 })

// @ts-expect-error maxPdfPages is a number of pages
getHTML('https://example.com', { maxPdfPages: '20' })

// @ts-expect-error documentTimeout is a number of milliseconds
getHTML('https://example.com', { documentTimeout: '60s' })

getHTML('https://example.com', { impit: false })
getHTML('https://example.com', { impit: { getProxyUrl: async () => 'http://127.0.0.1:8080', omitHeaders: ['user-agent'] } })

// @ts-expect-error impit is turned off with false, true says nothing
getHTML('https://example.com', { impit: true })
// @ts-expect-error a proxy function always returns a URL
getHTML('https://example.com', { impit: { getProxyUrl: () => undefined } })

getHTML(new URL('https://example.com'))

// @ts-expect-error without toEncode, fetch mode drops the response
getHTML.getContent('https://example.com', 'fetch', {})
