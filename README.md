<div align="center">
  <img src="https://github.com/microlinkhq/cdn/raw/master/dist/logo/banner.png#gh-light-mode-only" alt="microlink logo">
  <img src="https://github.com/microlinkhq/cdn/raw/master/dist/logo/banner-dark.png#gh-dark-mode-only" alt="microlink logo">
  <br>
  <br>
</div>

![Last version](https://img.shields.io/github/tag/microlinkhq/html-get.svg?style=flat-square)
[![Coverage Status](https://img.shields.io/coveralls/microlinkhq/html-get.svg?style=flat-square)](https://coveralls.io/github/microlinkhq/html-get)
[![NPM Status](https://img.shields.io/npm/dm/html-get.svg?style=flat-square)](https://www.npmjs.org/package/html-get)

> Get the HTML from any website, fine-tuned for correction & speed.

## Features

- Get HTML markup for any URL, including images, video, audio, pdf, or office documents (docx, xlsx, pptx, odt, rtf, epub).
- Block ads tracker or any non-necessary network subrequest.
- Handle unreachable or timeout URLs gracefully.
- Ensure HTML markup is appropriately encoded.

**html-get** takes advantage of [puppeteer](https://github.com/GoogleChrome/puppeteer) headless technology when is needed, such as client-side apps that needs to be prerender.

## Install

```bash
$ npm install browserless puppeteer html-get --save
```

## Usage

```js
const createBrowserless = require('browserless')
const getHTML = require('html-get')

// Spawn Chromium process once
const browserlessFactory = createBrowserless()

// Kill the process when Node.js exit
process.on('exit', () => {
  console.log('closing resources!')
  browserlessFactory.close()
})

const getContent = async url => {
  // create a browser context inside Chromium process
  const browserContext = browserlessFactory.createContext()
  const getBrowserless = () => browserContext
  const result = await getHTML(url, { getBrowserless })
  // close the browser context after it's used
  await getBrowserless((browser) => browser.destroyContext())
  return result
}

getContent('https://example.com')
  .then(content => {
    console.log(content)
    process.exit()
  })
  .catch(error => {
    console.error(error)
    process.exit(1)
  })
```

### Command Line

```
$ npx html-get https://example.com
```

## API

### getHTML(url, [options])

#### url

*Required*<br>
Type: `string`

The target URL for getting the HTML markup.

#### options

##### documentStallTimeout

Type: `number`<br>
Default: none, the download stays within the fetch timeout

The time, in milliseconds, that a PDF or office document may go without sending a byte. Setting it lets the download take up to [documentTimeout](#documenttimeout) once the response says it is a document, instead of stopping at the fetch timeout (`gotOpts.timeout`).

```js
getHTML(url, {
  prerender: false,
  gotOpts: { timeout: 9500 },
  documentTimeout: 90000,
  documentStallTimeout: 8000
})
```

Here a page, or a server that sends no headers, is still cut at 9.5s. A PDF that keeps sending is read for up to 90s, its conversion included, and one that stops sending is cut 8s after its last byte, never before 9.5s.

It does nothing without a `documentTimeout` longer than the fetch timeout, on an HTTP error got throws on, or in the fetch that runs next to a [prerender](#prerender). Once a download has been lengthened, a retry waits for its headers no longer than the fetch timeout, its hooks included, and none is waited for or started past the document timeout. A `timeout` set by the `afterResponse` hook that starts a retry is kept, even past that limit. Before a download is lengthened, got retries as it always does.

##### documentTimeout

Type: `number`<br>
Default: the fetch timeout (`gotOpts.timeout`)

The time, in milliseconds from the start of the fetch, that a PDF or office document may take once its response says it is one. It covers mutool or pandoc, and the page by page image search. It only lengthens the fetch timeout, never shortens it. A non-finite document timeout leaves the deadline unchanged, as does a fetch timeout that is not a number. The download itself stays within the fetch timeout, unless [documentStallTimeout](#documentstalltimeout) is set.

A caller that keeps the fetch short to retry a blocked page elsewhere can still let a document convert: a 151MB scanned PDF of 688 pages downloads in 2.7s and takes mutool 6.3s, more than a 9.5s fetch timeout leaves.

##### emptyCutIsPartial

Type: `boolean`<br>
Default: `false`

Mark an HTML page `partial: true` when its body stopped arriving (a timeout or a dropped connection) before any of it could be read: no byte arrived, or the bytes that did are in a charset that cannot be decoded. Its `html` holds none of the body.

Without this option, an HTML page cut by a timeout or a dropped connection is `partial: true` only when some of its body could be read. A page cut before that answers the same empty `html` as a complete empty page, with no mark, so a caller cannot tell a page that failed to arrive from one that has no content. With or without the option, such a cut does not mark a response that stopped before its headers, a response that is not HTML, or an HTTP error got throws on. Under [prerender](#prerender) it marks the answer when the browser fails and the fetch running next to it was cut this way.

##### maxBodySize

Type: `number`<br>
Default: no limit

The most bytes, after decompression, read from a response that is not a PDF or office document. A response whose `content-length` is over it is not read at all, unless it is compressed, since `content-length` then counts compressed bytes. Any other response stops once its decoded body passes the limit.

A response over the limit still answers its `url`, `statusCode` and `headers`. It is marked `partial: true`, whatever its content type. An HTML page keeps what was read before the limit. An HTML page with nothing read, or in a charset that cannot be decoded, and anything else answer an `html` with none of the body: for a media type, the `<video>`, `<audio>` or `<img>` element that links to the URL. The `afterResponse` hooks in `gotOpts` do not run for it, because the body never finishes.

Under [prerender](#prerender) it also holds the page the browser rendered, which can be far larger than the response it came from. A rendered page over the limit is not parsed. html-get answers with the response the fetch read, and when that fetch got an error, with the status and headers of the rendered page, an empty `html` and `partial: true`.

A PDF converted to more `html` than the limit loses the `style` of its lines, and nothing else. mutool writes the position, font and color of each line, so most of that `html` is styles: a 694 page PDF of 5.7MB gave 53MB with 2.3MB of text, and 5MB without styles. The text is never cut, so the `html` can still be over the limit. It is for reading, not for showing: in a browser, the lines of a page without positions are drawn on top of each other.

Without it, a URL that answers a large file (a video, an archive) is held whole in memory: a 300MB `video/mp4` raised the peak RSS by 950MB. With a 32MB limit it raised it by 3MB when the response had a `content-length`, and by 71MB when it did not.

##### maxDocumentSize

Type: `number`<br>
Default: no limit

The same limit as [maxBodySize](#maxbodysize), for a PDF or office document, which html-get converts and so reads whole. A response is a document when its `content-type` is `application/pdf`, or when it is an office file and [pandoc](#pandoc) is not turned off. An office file has an office `content-type`, or a URL that ends in an office extension while its `content-type` is neither a web nor a media type: a `/notes.docx` served as `text/html`, `application/xhtml+xml`, `application/json`, `image/*`, `audio/*` or `video/*` is a page, and gets `maxBodySize`. With `pandoc: false` an office file is read as a page, so it gets `maxBodySize`, and so does an office file the fetch that runs alongside [prerender](#prerender) reads, since that fetch converts nothing. The default pandoc counts as on even where the binary is missing: it is found only once the body is read, and the limit must be chosen when the headers arrive. Those are labels the server or the URL chooses, so without this limit anyone can make html-get read a file of any size by sending it as `application/pdf` or by adding `.docx` to its URL. A document over the limit answers an empty `html` and is not converted.

##### maxPdfPages

Type: `number`<br>
Default: every page

The most pages, from the first, that mutool draws into the `html` of a PDF. Any value that is not a positive integer draws every page. The `og:image` search is not limited by it: it still draws up to the first 20 pages, one at a time, until it finds an image.

A caller that reads only the metadata of a PDF needs its first pages, not the whole document: the title, author and description the PDF declares are read from the file, and a description it lacks from its first paragraphs. Over 20 PDFs from production traffic whose whole conversion finished, a metadata reader answered the same fields from the first 20 pages as from every page. A 1,377 page manual took mutool 20.5s to draw whole on a production pod, into 16MB of HTML, and 79ms for its first 20 pages. The `html` is then those pages only, so a caller that reads the whole text (markdown, a selector over the document) leaves it unset.

##### encoding

Type: `string`
Default: `'utf-8'`

It ensures the HTML markup is encoded to the encoded value provided.

The value will be passes to [`html-encode`](https://github.com/kikobeats/html-encode) 

##### getBrowserless

*Required*<br>
Type: `function`

A function that should return a [browserless](https://browserless.js.org/) instance to be used for interact with puppeteer:

##### getMode

Type: `function`

It determines the strategy to use based on the `url`, being the possibles values `'fetch'` or `'prerender'` .

##### getTemporalFile

Type: `function`

It receives the URL and the file extension, and returns `{ path }` for a file html-get writes the fetched PDF or office document to, and the converted HTML of a large PDF. Every call must return a new path: two fetches of the same URL at once would otherwise read each other's file. The default is a random name in `os.tmpdir()`.

html-get removes every file it asked for once the fetch ends, whether the conversion succeeded, failed or was canceled.

##### gotOpts

Type: `object`

It passes configuration object to [got 16](https://www.npmjs.com/package/got) under `'fetch'` strategy. `timeout` and `retry` also accept a number, for `timeout.request` and `retry.limit`.

##### headers

Type: `object`

Request headers that will be passed to fetch/prerender process.

##### minVisibleText

Type: `number`<br>
Default: `undefined`

The fewest characters of visible text a page got by fetching needs. A page with fewer is loaded with `prerender`, as a page with a custom element is (see [prerender](#prerender)): its HTML is the shell of an app, and the content arrives when a browser runs it.

Visible text is the text inside `<body>`, without whitespace and zero-width characters, and without what a browser does not show there: what is inside `<script>`, `<style>`, `<noscript>`, `<template>` (unless it declares a shadow root), `<title>`, `<datalist>`, `<iframe>`, `<audio>`, `<video>`, `<canvas>` and the like, inside an element with the `hidden` attribute or an inline `display: none` or `content-visibility: hidden`, and inside a `<dialog>` that is not open. An inline `visibility: hidden` is counted, since an element inside can set itself visible again. So a "You need to enable JavaScript" notice does not count. Only the markup is read: not stylesheets, nor which children a shadow root shows. Counting stops at the minimum, so a page with text is not walked whole.

It applies to a whole HTML page (a response with no `content-type` that holds HTML is one) answered with a 2xx status and requested in `fetch` mode: the websites of the `auto` list, or what [getMode](#getmode) sends to `fetch`. It does not happen when `prerender` is `false`, on a response that is not HTML, on a `206`, on a page cut before its end (before its first byte too), or on a page whose `prerender` load failed and fell back to the fetch. The fetch keeps its own `gotOpts.timeout`. The browser load gets what the fetch left of `puppeteerOpts.timeout`: it is not started once that time is spent, and it is dropped when that time ends, the wait for `getBrowserless` included, so the load never makes the answer take longer than that timeout. The fetched page stays the answer when the load is dropped or fails, answers 4xx or 5xx, shows no more visible text than the fetch did, or is refused by [acceptRenderedText](#acceptrenderedtext): a load that gains nothing is most often a login wall or a challenge. The loaded page has `hidden` on what a stylesheet hides (see [prerender](#prerender)), so that text is not counted in it, and a load still under the minimum has to show more than the fetched markup held. A page that also has a custom element is loaded as such a page is, with its whole timeout, and its load is the answer whatever text it shows.

With this option, `stats.lacksText` says whether the fetched page had less visible text than the minimum.

##### acceptRenderedText

Type: `function`<br>
Default: `() => true`

With [minVisibleText](#minvisibletext), a function asked about the page a browser loaded only because the fetched one had too little visible text, once that load shows more visible text than the fetch did. It receives the loaded page (`url`, `html`, its Cheerio `$`, `statusCode`, `headers`, `redirects`) and returns, or resolves to, whether that load is the answer. The fetched page stays the answer when it is not.

Use it to keep a fetch that worked when the site answers a browser with a challenge: such a page has more text than the shell of an app, and a status of 200.

It is not asked about a load that failed, answered 4xx or 5xx or shows no more text, which keep the fetch anyway, nor about a page loaded for its custom element. The time it takes is not part of `puppeteerOpts.timeout`. An error it throws, or rejects with, rejects the request.

##### mutool

Type: `function`|`boolean`<br>
Default: `source code`

It returns a function that receives that executes [mutool](https://mupdf.com/) binary for turning PDF files into HTML markup.

It can explicitly disabled passing `false`.

A custom function receives the arguments and `{ signal, timeout }`: `timeout` is what is left of the fetch timeout, and `signal` aborts when the fetch is canceled. The default runner kills mutool with `SIGKILL` on either. With [maxPdfPages](#maxpdfpages), the arguments that convert the PDF end with the page range after the file: `<file> 1-20`.

The PDF is converted with `-O preserve-images=no`, because mutool otherwise inlines every image as base64: a 151MB scanned PDF of 688 pages became 232MB of HTML, and parsing it took a 7GB heap. MuPDF 1.19 accepts the option and ignores it; 1.28 honors it (the same PDF is 35MB of HTML).

The PDF reader only looks at page one and skips images of more than 400x400 pixels in total, with a side under 16px, or used as stencil masks. When it finds none for `og:image`, mutool draws the PDF one page at a time, up to the first 20, and the first image it inlines in a page becomes `og:image`: the image a metadata reader picked from the inlined HTML before. A custom function receives `<file> <page>` for those calls and must resolve `{ stdout }` with mutool's HTML, whose `<div id="pageN">` tells the search which page it got; output without it ends the search.

The PDF reader runs in a [worker thread](https://nodejs.org/api/worker_threads.html), one per PDF, so a page full of images does not block the event loop of the caller. The thread ends with the PDF, or when the fetch is canceled; `extractPdf`, `extractPdfSafe` and `pdfToHtml` end it when their `signal` aborts. Starting it takes tens of milliseconds and it holds its own copy of the reader, about 12MB, and the number of threads is not capped: a caller that reads many PDFs at once limits them itself. Under the Node.js permission model it needs `--allow-worker`.

##### pandoc

Type: `function`|`boolean`<br>
Default: `source code`

It returns a function that executes the [pandoc](https://pandoc.org/) binary for turning office documents (docx, xlsx, pptx, odt, rtf, epub) into HTML markup.

The default runner runs pandoc in its sandbox (`--sandbox`), so a converted document only embeds what it contains. Pandoc older than 3.6 does not sandbox resource embedding, so there the document is converted without embedding any resource, its own images included.

The format is resolved from the response content-type, falling back to the URL extension.

It can be explicitly disabled passing `false`.

A custom function receives `(format, filepath, { signal, timeout })`, with the same meaning as for `mutool`. The default runner kills pandoc with `SIGKILL` on either, so a conversion never outlives its fetch: pandoc has no limit of its own, and a 4.5MB spreadsheet once took it 34s and 10.9GB.

##### prerender

Type: `boolean`|`string`<br>
Default: `'auto'`

Enable or disable prerendering as mechanism for getting the HTML markup explicitly.

The value `auto` means that that internally use a list of websites that don't need to use prerendering by default. This list is used for speedup the process, using `fetch` mode for these websites.

See [getMode parameter](#getMode) for know more.

A page got by fetching that has a custom element (a tag whose name has a hyphen, outside SVG and MathML) is loaded with `prerender`, since its content can live in a shadow root. This covers a page requested in `fetch` mode, and one whose `prerender` load failed, or answered 4xx or 5xx, and fell back to the fetch that ran next to it (see [retryFailedPrerender](#retryfailedprerender)). It does not happen when `prerender` is `false`, the fetch answered an HTTP error, or the page the browser rendered was over [maxBodySize](#maxbodysize), since a second load would be over it too.

A page got by fetching with less visible text than [minVisibleText](#minvisibletext) is loaded with `prerender` too, when that option is set.

Neither of these second loads fetches the page again next to the browser: the fetched page is already there to fall back to.

A prerendered page comes back with the `hidden` attribute on every element the browser does not show (`display: none`, `visibility: hidden` or `opacity: 0`), so a closed cookie banner or modal is skipped by readers that honor `hidden`, such as Readability and defuddle. Only the outermost hidden element is marked. An element hidden with `visibility: hidden` is walked into when a descendant sets `visibility: visible`, and its own text is wrapped in a `<span hidden>`. Shadow DOM content is judged by its rendered shadow tree and marked in the flattened copy that is returned. Content inside a collapsed tab or accordion is marked too. `fetch` mode returns the HTML as served.

##### retryFailedPrerender

Type: `boolean`<br>
Default: `true`

Whether a page with a custom element whose `prerender` load fell back to the fetch is loaded in the browser a second time. The second load can succeed where the first failed, and costs another browser load when it does not. Set it to `false` to return the fetch after the first load. It does not affect pages requested in `fetch` mode.

##### puppeteerOpts

Type: `object`

It passes coniguration object to [puppeteer](https://www.npmjs.com/package/puppeteer) under `'prerender'` strategy.

##### rewriteUrls

Type: `boolean`<br>
Default: `false`

When is `true`, it will be rewritten CSS/HTML relatives URLs present in the HTML markup into absolutes.

##### rewriteHtml

Type: `boolean`<br>
Default: `false`

When is `true`, it will rewrite some common mistake related with HTML meta tags.

##### serializeHtml

It determines how HTML should be serialied before returning.

It's serialized `$ => ({ html: $.html() })` by default.

### Response

An HTTP error the fetch got gives an `html` that holds none of the error page, so nothing is extracted from it. That is fetch mode, and prerender mode when the browser fails and the fetch running next to it got the error. A 404 is the exception: its page is the site's own answer, as prerender mode already returns it, so its body is the `html`. The body of any HTTP error, decoded the same way, is in `errorHtml`, for telling a block page (such as Cloudflare's "Sorry, you have been blocked") from a plain error. It holds a complete body only: it is missing when the error had no body, its body was over its size limit (`maxDocumentSize` for a document, `maxBodySize` otherwise), stopped arriving (a timeout or a dropped connection) or could not be decoded, or no answer arrived.

## The cloud API solution

If you don't want to run the browsers yourself, the [Microlink HTML API](https://microlink.io/html) returns the HTML of any URL after JavaScript runs. It [starts for free](https://microlink.io/free).

## License

**html-get** © [Microlink](https://microlink.io), released under the [MIT](https://github.com/microlinkhq/html-get/blob/master/LICENSE.md) License.<br>
Authored and maintained by [Kiko Beats](https://kikobeats.com) with help from [contributors](https://github.com/microlinkhq/html-get/contributors).

> [microlink.io](https://microlink.io) · GitHub [microlinkhq](https://github.com/microlinkhq) · X [@microlinkhq](https://x.com/microlinkhq)
