# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

## 3.5.0 (2027-01-02)


### Features

* let the caller refuse a page loaded only for its text ([#373](https://github.com/microlinkhq/html-get/issues/373)) ([50b73ae](https://github.com/microlinkhq/html-get/commit/50b73ae6ade61992690db8ab22276b0150e26ada))

### 3.4.1 (2027-01-02)


### Bug Fixes

* keep the fetched page unless the browser shows more text, within one timeout ([#372](https://github.com/microlinkhq/html-get/issues/372)) ([a7a67df](https://github.com/microlinkhq/html-get/commit/a7a67df991ecdb4161508ca911c2201ef41cf6c2))

## 3.4.0 (2027-01-02)


### Features

* load a fetched page with no visible text in the browser ([#371](https://github.com/microlinkhq/html-get/issues/371)) ([e280c17](https://github.com/microlinkhq/html-get/commit/e280c1795e6e88fcbdaf9277340b8fdf194f043b))

## 3.3.0 (2027-01-02)


### Features

* **fetch:** let a document download past the fetch timeout ([#369](https://github.com/microlinkhq/html-get/issues/369)) ([f40d2fc](https://github.com/microlinkhq/html-get/commit/f40d2fc5197c59a54f514086f7dc48c862eafae9))

## 3.2.0 (2027-01-01)


### Features

* **fetch:** mark a page cut before its first byte as partial ([#368](https://github.com/microlinkhq/html-get/issues/368)) ([1485eea](https://github.com/microlinkhq/html-get/commit/1485eea04f639dc5643911c3cd9f51f399281140))

### 3.1.10 (2026-12-31)

### 3.1.9 (2026-12-30)

### 3.1.8 (2026-12-30)


### Bug Fixes

* **prerender:** hold the rendered page to maxBodySize ([#364](https://github.com/microlinkhq/html-get/issues/364)) ([8e44e88](https://github.com/microlinkhq/html-get/commit/8e44e88aa7530d21422a10416e623fb0cff8bd5b))

### 3.1.7 (2026-12-30)

### 3.1.6 (2026-12-29)


### Bug Fixes

* **test:** validate PDF fixtures on download and skip non-PDFs ([#361](https://github.com/microlinkhq/html-get/issues/361)) ([e7e8604](https://github.com/microlinkhq/html-get/commit/e7e86042f0759cc11a30d7c648edbd337e70ddac)), closes [#50](https://github.com/microlinkhq/html-get/issues/50) [#339](https://github.com/microlinkhq/html-get/issues/339)

### 3.1.5 (2026-12-29)


### Bug Fixes

* **body:** mark a size refusal partial for every content type ([#362](https://github.com/microlinkhq/html-get/issues/362)) ([5cf4f51](https://github.com/microlinkhq/html-get/commit/5cf4f513051a9c86cb0a98eb09623a997d2f9477))

### 3.1.4 (2026-12-29)


### Bug Fixes

* **html:** upgrade parse5 to 8 and stop re-parsing rewritten stylesheets ([#360](https://github.com/microlinkhq/html-get/issues/360)) ([cccbc59](https://github.com/microlinkhq/html-get/commit/cccbc591832437e286e6bc56d41d73084747bdc9))

### 3.1.3 (2026-12-28)

### 3.1.2 (2026-12-28)

### 3.1.1 (2026-12-28)


### Bug Fixes

* **html:** resolve quoted css urls and speed up url rewriting ([#354](https://github.com/microlinkhq/html-get/issues/354)) ([2410ce6](https://github.com/microlinkhq/html-get/commit/2410ce688d5e8b4b4e738246b06887405af09544))

## 3.1.0 (2026-12-28)


### Features

* add retryFailedPrerender to skip the second browser load ([#353](https://github.com/microlinkhq/html-get/issues/353)) ([66272fd](https://github.com/microlinkhq/html-get/commit/66272fd6ab323a4986e8054c6051b30d415d8998))

### 3.0.1 (2026-12-25)

## 3.0.0 (2026-12-25)


### ⚠ BREAKING CHANGES

* `gotOpts` follows got 16: `lookup` is now `dnsLookup`, and
`beforeRetry` hooks receive the error instead of the options. A redirect whose target
never answers has no `statusCode`, instead of the status of the redirect.

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>

* fix: let got decide what a fetched page retries

A custom calculateDelay lost the http error and its body, a hook retry of a
retried status was thrown away, cancel left hook retries running and a
followRedirect function read as true.

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* test: lock the page request conditions

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* fix: record the partial html a hook retry does not throw on

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* test: cover a bare hook retry and cancel without a stream

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* fix: retry, abort and follow redirects as got's promise api does

With throwHttpErrors false a retryable status was not retried, a signal
did not abort while a hook ran and a followRedirect function was asked twice.

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* test: lock the redirect answer and the abort listener cleanup

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* fix: abort while got waits to retry

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* fix: run no further hook once the request is aborted or cancelled

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* fix: judge a hook-built redirect and watch the signal of the running attempt

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* fix: keep the headers and pdf size check of a compressed response

got 16 drops content-encoding and content-length once it decompresses, so a
compressed pdf over the threshold went through mutool stdout.

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* test: a chunked response gets no length header

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* fix: answer cached responses and drop the options of an abandoned hook retry

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

* fix: keep each hook retry's options on its own error

Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>

### Features

* move to got 16 ([#351](https://github.com/microlinkhq/html-get/issues/351)) ([4a24fd7](https://github.com/microlinkhq/html-get/commit/4a24fd70eb7199b1ffd0082234f4d5f5f3e22b40))

## 2.32.0 (2026-12-21)


### Features

* add maxPdfPages to draw only the first pages of a PDF ([#349](https://github.com/microlinkhq/html-get/issues/349)) ([ddd0c1e](https://github.com/microlinkhq/html-get/commit/ddd0c1e876d18227ab559eb981e39cf37da4cb86))

### 2.31.6 (2026-12-19)


### Bug Fixes

* log the error of each address a failed fetch tried ([#348](https://github.com/microlinkhq/html-get/issues/348)) ([b93de7d](https://github.com/microlinkhq/html-get/commit/b93de7d6bc21261d9fa888da21c0266bc6831c45))

### 2.31.5 (2026-12-19)


### Bug Fixes

* log the error code of a failed fetch ([#347](https://github.com/microlinkhq/html-get/issues/347)) ([e436e64](https://github.com/microlinkhq/html-get/commit/e436e641e30869854b20284b50cb2fcd1440d13c))

### 2.31.4 (2026-12-19)


### Bug Fixes

* **html:** leave a stringified undefined or null out of url rewriting ([#346](https://github.com/microlinkhq/html-get/issues/346)) ([112695a](https://github.com/microlinkhq/html-get/commit/112695aa958a938aae379c05f76619eb676a4038)), closes [microlinkhq/metascraper#977](https://github.com/microlinkhq/metascraper/issues/977)

### 2.31.3 (2026-12-18)


### Bug Fixes

* **fetch:** answer a 404 page as the html ([#345](https://github.com/microlinkhq/html-get/issues/345)) ([68142f5](https://github.com/microlinkhq/html-get/commit/68142f5f02ecb61af0c6349b4d1f9217e6f54401))

### 2.31.2 (2026-12-17)


### Bug Fixes

* **html:** leave an empty src, poster or data out of url rewriting ([#344](https://github.com/microlinkhq/html-get/issues/344)) ([bdac20e](https://github.com/microlinkhq/html-get/commit/bdac20e242d296f69fa2e18db26723cb4304769a))

### 2.31.1 (2026-12-17)

## 2.31.0 (2026-12-16)


### Features

* **fetch:** keep the body of an http error as errorHtml ([#343](https://github.com/microlinkhq/html-get/issues/343)) ([3303042](https://github.com/microlinkhq/html-get/commit/33030427e757b72ffd0d2b66ce1a635dd2045008))

### 2.30.10 (2026-12-11)

### 2.30.9 (2026-12-10)

### 2.30.8 (2026-12-10)

### 2.30.7 (2026-12-10)

### 2.30.6 (2026-12-09)

### 2.30.5 (2026-12-09)


### Bug Fixes

* answer a cut body with the response that was cut ([#333](https://github.com/microlinkhq/html-get/issues/333)) ([45d711e](https://github.com/microlinkhq/html-get/commit/45d711e5c7a7bf7247202e0653f6cfb5c9f7c153))

### 2.30.4 (2026-12-07)


### Bug Fixes

* **fetch:** keep only raw bytes when a compressed body is cut ([#332](https://github.com/microlinkhq/html-get/issues/332)) ([5634ebc](https://github.com/microlinkhq/html-get/commit/5634ebc6e33373c9cf28207fc6ea5932186d7e13))

### 2.30.3 (2026-12-07)


### Bug Fixes

* keep converter output and redirects that flaky full-suite runs lost ([#331](https://github.com/microlinkhq/html-get/issues/331)) ([2342e7d](https://github.com/microlinkhq/html-get/commit/2342e7d30c05de31222479d1a6234a4987f3544d)), closes [#328](https://github.com/microlinkhq/html-get/issues/328)

### 2.30.2 (2026-12-06)


### Bug Fixes

* **util:** read a content-type behind byte-order marks ([#329](https://github.com/microlinkhq/html-get/issues/329)) ([e2010c5](https://github.com/microlinkhq/html-get/commit/e2010c501d924fcd5942f2f4f75cfe8a361b84c6))

### 2.30.1 (2026-12-06)

## 2.30.0 (2026-12-06)


### Features

* **fetch:** stop reading a response over maxBodySize or maxDocumentSize ([#325](https://github.com/microlinkhq/html-get/issues/325)) ([a2f63ba](https://github.com/microlinkhq/html-get/commit/a2f63bafe6fbf7928ede1a4f173f8b575b88b1bd))

## 2.29.0 (2026-12-06)


### Features

* **prerender:** mark browser-hidden elements with the hidden attribute ([#324](https://github.com/microlinkhq/html-get/issues/324)) ([7e62b0a](https://github.com/microlinkhq/html-get/commit/7e62b0a38ce6769ac9a564b0217b80f8443148e6)), closes [microlinkhq/browserless#1069](https://github.com/microlinkhq/browserless/issues/1069)

### 2.28.2 (2026-12-06)


### Bug Fixes

* **fetch:** keep the html read before a stalled body times out ([#323](https://github.com/microlinkhq/html-get/issues/323)) ([2aec9f4](https://github.com/microlinkhq/html-get/commit/2aec9f48f7de87c06a38ebad6315759e9a7106e5))

### 2.28.1 (2026-12-03)


### Bug Fixes

* **html:** keep a text or json body as escaped text ([#321](https://github.com/microlinkhq/html-get/issues/321)) ([09fe5de](https://github.com/microlinkhq/html-get/commit/09fe5deba3756ae1d5f186d053219688a2c4c1b4))

## 2.28.0 (2026-11-26)


### Features

* **fetch:** documentTimeout lets a pdf or office document convert past the fetch timeout ([#320](https://github.com/microlinkhq/html-get/issues/320)) ([9902497](https://github.com/microlinkhq/html-get/commit/9902497f497464ffa1022bd839de2622acf18c66))

### 2.27.24 (2026-11-26)


### Bug Fixes

* **pdf:** convert without inlined images, read og:image page by page ([#319](https://github.com/microlinkhq/html-get/issues/319)) ([03abffa](https://github.com/microlinkhq/html-get/commit/03abffa196ec2d37269e830d3013a75964d71053))

### 2.27.23 (2026-11-23)


### Bug Fixes

* **fetch:** kill pandoc and mutool when the fetch times out or is canceled ([#318](https://github.com/microlinkhq/html-get/issues/318)) ([4464eee](https://github.com/microlinkhq/html-get/commit/4464eeec7d8ece9206b8e5f27ad2f9c1696a8948))

### 2.27.22 (2026-11-21)


### Bug Fixes

* **prerender:** keep the headers of the http error the fetch got ([#317](https://github.com/microlinkhq/html-get/issues/317)) ([7750204](https://github.com/microlinkhq/html-get/commit/77502044d58e6e3765e885a9fa3369547dde0794))

### 2.27.21 (2026-11-19)


### Bug Fixes

* **fetch:** report the url that answered an http error ([#316](https://github.com/microlinkhq/html-get/issues/316)) ([5392bc2](https://github.com/microlinkhq/html-get/commit/5392bc26bd60cb2d874a7f0261669f8e749ccb86))

### 2.27.20 (2026-11-17)

### 2.27.19 (2026-11-06)

### 2.27.18 (2026-11-02)

### 2.27.17 (2026-10-30)


### Bug Fixes

* **fetch:** inherit the URL fragment across redirects ([#309](https://github.com/microlinkhq/html-get/issues/309)) ([b5e33f3](https://github.com/microlinkhq/html-get/commit/b5e33f3fadde53dd538cc1c20c0a3048266a0863)), closes [#209](https://github.com/microlinkhq/html-get/issues/209)

### 2.27.16 (2026-10-29)


### Bug Fixes

* **types:** describe the CommonJS export with export = ([#307](https://github.com/microlinkhq/html-get/issues/307)) ([b7ee8f0](https://github.com/microlinkhq/html-get/commit/b7ee8f02aecefe035df7dc051361cd2e2ea1e7bd))

### 2.27.15 (2026-10-28)


### Bug Fixes

* declare the real minimum Node.js version ([#306](https://github.com/microlinkhq/html-get/issues/306)) ([0a45642](https://github.com/microlinkhq/html-get/commit/0a45642520bb9ec6d6f3095068e37f691ebc565f))

### 2.27.14 (2026-10-28)

### 2.27.13 (2026-10-27)

### 2.27.12 (2026-10-19)

### 2.27.11 (2026-10-15)

### 2.27.10 (2026-10-13)

### 2.27.9 (2026-10-13)

### 2.27.8 (2026-10-13)

### 2.27.7 (2026-10-13)

### 2.27.6 (2026-10-13)

### 2.27.5 (2026-10-05)

### 2.27.4 (2026-09-21)

### 2.27.3 (2026-09-16)

### 2.27.2 (2026-09-15)


### Bug Fixes

* use @kikobeats/got to support Node.js 24.20 ([#286](https://github.com/microlinkhq/html-get/issues/286)) ([d23c6ce](https://github.com/microlinkhq/html-get/commit/d23c6ceebd540d409d61af8eb7203918c437b88e)), closes [nodejs/node#64847](https://github.com/nodejs/node/issues/64847)

### 2.27.1 (2026-08-24)

## 2.27.0 (2026-08-22)


### Features

* stamp PDF metadata into HTML ([#280](https://github.com/microlinkhq/html-get/issues/280)) ([4fc9bf8](https://github.com/microlinkhq/html-get/commit/4fc9bf8944e25ad6296d8f9ea67d001c3378ffec))

### 2.26.13 (2026-08-21)

### 2.26.12 (2026-08-20)


### Bug Fixes

* keep first fetch when shadow-DOM prerender falls back ([#278](https://github.com/microlinkhq/html-get/issues/278)) ([a22b7af](https://github.com/microlinkhq/html-get/commit/a22b7af917c7372def7af30e1afbd896c0346e2b)), closes [#276](https://github.com/microlinkhq/html-get/issues/276) [#277](https://github.com/microlinkhq/html-get/issues/277)

### 2.26.11 (2026-08-20)


### Bug Fixes

* keep first fetch when shadow-DOM prerender falls back ([#278](https://github.com/microlinkhq/html-get/issues/278)) ([a22b7af](https://github.com/microlinkhq/html-get/commit/a22b7af917c7372def7af30e1afbd896c0346e2b)), closes [#276](https://github.com/microlinkhq/html-get/issues/276) [#277](https://github.com/microlinkhq/html-get/issues/277)

### 2.26.10 (2026-08-18)


### Bug Fixes

* keep fetch when shadow-DOM prerender retry is 4xx ([#277](https://github.com/microlinkhq/html-get/issues/277)) ([de35952](https://github.com/microlinkhq/html-get/commit/de35952147c8941bbfeb0d90802ed0c8d2b8947b)), closes [#276](https://github.com/microlinkhq/html-get/issues/276)

### 2.26.9 (2026-08-17)


### Bug Fixes

* fall back to fetch when prerender returns 4xx ([#276](https://github.com/microlinkhq/html-get/issues/276)) ([c4b1ab4](https://github.com/microlinkhq/html-get/commit/c4b1ab432d74935e250798957017e599e6180788))

### 2.26.8 (2026-08-12)

### 2.26.7 (2026-08-10)


### Bug Fixes

* don't infer the date from response headers ([#274](https://github.com/microlinkhq/html-get/issues/274)) ([cea9616](https://github.com/microlinkhq/html-get/commit/cea9616a69e5ffe4ee65257e48fc9b7553fd5cff))

### 2.26.6 (2026-08-10)

### 2.26.5 (2026-08-07)


### Bug Fixes

* fall back when mutool fails instead of returning empty HTML ([#272](https://github.com/microlinkhq/html-get/issues/272)) ([32202ad](https://github.com/microlinkhq/html-get/commit/32202add8fbc6224b9f40e955a01faaf48151d7e)), closes [#265](https://github.com/microlinkhq/html-get/issues/265)

### 2.26.4 (2026-08-03)

### 2.26.3 (2026-08-03)

### 2.26.2 (2026-07-30)

### 2.26.1 (2026-07-30)

## 2.26.0 (2026-07-03)


### Features

* **auto-domains:** fetch-mode houzz to surface 429 block ([#267](https://github.com/microlinkhq/html-get/issues/267)) ([a1845d9](https://github.com/microlinkhq/html-get/commit/a1845d9090fb48f5501ed2ee0090660dad4466e4))

## 2.25.0 (2026-07-02)


### Features

* expose getPandocPath/getMutoolPath to reuse resolved binary paths ([#266](https://github.com/microlinkhq/html-get/issues/266)) ([f459ce1](https://github.com/microlinkhq/html-get/commit/f459ce11f6dba33d14a0d6b5f15202e2dbb6a0d5))

### 2.24.11 (2026-07-02)


### Bug Fixes

* avoid silent empty HTML when pandoc cannot convert office files ([#265](https://github.com/microlinkhq/html-get/issues/265)) ([b0e84df](https://github.com/microlinkhq/html-get/commit/b0e84dfba60f1716f0e5421546e38b461c155662))

### 2.24.10 (2026-07-01)

### 2.24.9 (2026-07-01)

### 2.24.8 (2026-06-30)


### Bug Fixes

* respect explicit prerender:false over shadow DOM auto-upgrade ([#260](https://github.com/microlinkhq/html-get/issues/260)) ([7a7f7f0](https://github.com/microlinkhq/html-get/commit/7a7f7f000d3bea1a9201988b112fde210591e4b6))

### 2.24.7 (2026-06-19)

### 2.24.6 (2026-06-15)


### Bug Fixes

* avoid shadow DOM false positives and preserve fetch on retry failure ([#257](https://github.com/microlinkhq/html-get/issues/257)) ([7ae46cb](https://github.com/microlinkhq/html-get/commit/7ae46cb276317422fd897381e24d82c51654cf07))

### 2.24.5 (2026-06-10)

### 2.24.4 (2026-06-09)

### 2.24.3 (2026-06-07)


### Bug Fixes

* rewrite all relative CSS URLs, not just root-relative ([#255](https://github.com/microlinkhq/html-get/issues/255)) ([aa663b1](https://github.com/microlinkhq/html-get/commit/aa663b163c9bf45a72da640bc19e64b4f348803a)), closes [#236](https://github.com/microlinkhq/html-get/issues/236)

### 2.24.2 (2026-06-07)


### Bug Fixes

* include statusCode and redirects when both prerender and fetch fail ([#254](https://github.com/microlinkhq/html-get/issues/254)) ([b0020ab](https://github.com/microlinkhq/html-get/commit/b0020ab7f4153f661c15b3ff175bfe9c55774bf1)), closes [#237](https://github.com/microlinkhq/html-get/issues/237)

### 2.24.1 (2026-06-07)

## 2.24.0 (2026-06-07)


### Features

* auto-prerender when shadow DOM detected in fetch ([#253](https://github.com/microlinkhq/html-get/issues/253)) ([7b22ce4](https://github.com/microlinkhq/html-get/commit/7b22ce4b42c939a1ab6a595d4376ed7577ffdeee))

## 2.23.0 (2026-06-07)


### Features

* handle shadow dom ([#252](https://github.com/microlinkhq/html-get/issues/252)) ([7a4f6d2](https://github.com/microlinkhq/html-get/commit/7a4f6d26a6d5a4e10dea3191bce77296018c8b1c))

### 2.22.3 (2026-06-07)

### [2.22.2](https://github.com/microlinkhq/html-get/compare/v2.22.1...v2.22.2) (2026-03-28)

### [2.22.1](https://github.com/microlinkhq/html-get/compare/v2.22.0...v2.22.1) (2026-03-23)

## [2.22.0](https://github.com/microlinkhq/html-get/compare/v2.21.21...v2.22.0) (2026-03-06)


### Features

* add TypeScript type definitions ([#239](https://github.com/microlinkhq/html-get/issues/239)) ([a0689fd](https://github.com/microlinkhq/html-get/commit/a0689fd1ad00099725b2365e96bdb5e9b32d218d))


### Bug Fixes

* handle comma duplicate ([#240](https://github.com/microlinkhq/html-get/issues/240)) ([e2f0689](https://github.com/microlinkhq/html-get/commit/e2f0689f61dcf1cd396d79ad01f7ea1c2fbd2049))

### [2.21.22](https://github.com/microlinkhq/html-get/compare/v2.21.21...v2.21.22) (2026-03-03)

### 2.21.21 (2026-01-30)

### 2.21.20 (2026-01-27)

### 2.21.19 (2026-01-26)

### 2.21.18 (2026-01-23)


### Bug Fixes

* handle break line in content-type ([#233](https://github.com/microlinkhq/html-get/issues/233)) ([878fecd](https://github.com/microlinkhq/html-get/commit/878fecd7674c4dc1f96001046ab398b666db4b85))

### 2.21.17 (2026-01-07)


### Bug Fixes

* typo in postinstall script ([#232](https://github.com/microlinkhq/html-get/issues/232)) ([2d3aaea](https://github.com/microlinkhq/html-get/commit/2d3aaeaccd6e5c043c88f9cfc277f0fd0600a24e))

### 2.21.16 (2025-12-28)

### 2.21.15 (2025-12-23)

### 2.21.14 (2025-11-22)

### 2.21.13 (2025-10-30)

### 2.21.12 (2025-10-14)

### 2.21.11 (2025-09-04)

### 2.21.10 (2025-08-13)

### 2.21.9 (2025-08-06)

### 2.21.8 (2025-06-30)

### 2.21.7 (2025-06-09)

### 2.21.6 (2025-06-09)

### 2.21.5 (2025-05-20)

### [2.21.4](https://github.com/microlinkhq/html-get/compare/v2.21.3...v2.21.4) (2025-04-29)

### 2.21.3 (2025-04-12)

### 2.21.2 (2025-03-28)

### 2.21.1 (2025-03-13)

## 2.21.0 (2025-03-13)


### Features

* improve pdf handling ([#215](https://github.com/microlinkhq/html-get/issues/215)) ([a9d9bbf](https://github.com/microlinkhq/html-get/commit/a9d9bbf640155775418f759c2fc7110e5c81ca65))

## [2.20.0](https://github.com/microlinkhq/html-get/compare/v2.18.5...v2.20.0) (2025-03-02)


### Features

* add `serializeHtml` ([6018775](https://github.com/microlinkhq/html-get/commit/60187753fcd4b636c152f3e6d3091cc0c59d00fb))
* **html:** better url rewrite ([#213](https://github.com/microlinkhq/html-get/issues/213)) ([e261c9c](https://github.com/microlinkhq/html-get/commit/e261c9cb39972a4cc7791f0b0a7927650f13cb74))

## 2.19.0 (2025-02-28)


### Features

* **html:** better url rewrite ([#213](https://github.com/microlinkhq/html-get/issues/213)) ([e261c9c](https://github.com/microlinkhq/html-get/commit/e261c9cb39972a4cc7791f0b0a7927650f13cb74))

### 2.18.5 (2025-01-13)

### 2.18.4 (2025-01-08)

### 2.18.3 (2025-01-08)

### 2.18.2 (2025-01-04)

### 2.18.1 (2024-12-31)

## 2.18.0 (2024-12-05)


### Features

* add redirects ([#210](https://github.com/microlinkhq/html-get/issues/210)) ([54cfe61](https://github.com/microlinkhq/html-get/commit/54cfe610e6dd3fd463e5af9b9252eabc66b59936))

### 2.17.2 (2024-10-19)

### 2.17.1 (2024-10-18)

## 2.17.0 (2024-10-18)


### Features

* add `rewriteHtml` ([#207](https://github.com/microlinkhq/html-get/issues/207)) ([ec99777](https://github.com/microlinkhq/html-get/commit/ec99777a91869c679309f7747573e734ed8e5e73))

### 2.16.11 (2024-09-15)


### Bug Fixes

* don't pipe stderr to stdout ([#206](https://github.com/microlinkhq/html-get/issues/206)) ([6b6b4cb](https://github.com/microlinkhq/html-get/commit/6b6b4cbf97791f6495d1c1bc60fe5dadf3dee318))

### 2.16.10 (2024-09-08)

### 2.16.9 (2024-08-12)

### 2.16.8 (2024-06-20)

### 2.16.7 (2024-06-06)

### 2.16.6 (2024-05-31)

### 2.16.5 (2024-05-31)

### 2.16.4 (2024-05-09)

### 2.16.3 (2024-03-14)


### Bug Fixes

* HTML should be a string ([#201](https://github.com/microlinkhq/html-get/issues/201)) ([f62cbb2](https://github.com/microlinkhq/html-get/commit/f62cbb22de64cc81543b871f38f67e8a3ebd8c99))

### 2.16.2 (2024-03-02)

### 2.16.1 (2024-02-26)

## [2.16.0](https://github.com/microlinkhq/html-get/compare/v2.15.1...v2.16.0) (2024-02-17)


### Features

* **html:** remove localhost alike URLs ([#193](https://github.com/microlinkhq/html-get/issues/193)) ([3cf2927](https://github.com/microlinkhq/html-get/commit/3cf2927d532a832f1a0736474b6a7412d8f40b94))

### [2.15.1](https://github.com/microlinkhq/html-get/compare/v2.15.0...v2.15.1) (2024-02-08)

## [2.15.0](https://github.com/microlinkhq/html-get/compare/v2.14.4...v2.15.0) (2024-01-24)


### Features

* turn PDF into HTML ([#189](https://github.com/microlinkhq/html-get/issues/189)) ([cbf0835](https://github.com/microlinkhq/html-get/commit/cbf08353440cb55ff37aa1434860eb5db5d65fea))

### 2.14.4 (2024-01-18)


### Bug Fixes

* content-type is undefined ([#187](https://github.com/microlinkhq/html-get/issues/187)) ([1839b42](https://github.com/microlinkhq/html-get/commit/1839b4246f5111665fc9ba8d78ffa6bb86dfd05c))

### 2.14.3 (2024-01-18)


### Bug Fixes

* media URL with HTML markup ([8564529](https://github.com/microlinkhq/html-get/commit/8564529823910c3a18ca40a9109d91ebee7f6e4a))

### 2.14.2 (2024-01-16)


### Bug Fixes

* avoid to encode media URLs ([#185](https://github.com/microlinkhq/html-get/issues/185)) ([c93c083](https://github.com/microlinkhq/html-get/commit/c93c0839e61704a825ecdc1dcc7f1bc64a64adf6))

### 2.14.1 (2024-01-16)

## 2.14.0 (2024-01-06)


### Features

* don't prerender for Twitter ([62bcafe](https://github.com/microlinkhq/html-get/commit/62bcafef070d5c72c87c4fc26df8b8f958c6ef84))

### 2.13.15 (2024-01-01)

### 2.13.14 (2023-12-21)

### 2.13.13 (2023-12-18)


### Bug Fixes

* remove redundant setTimeout ([#181](https://github.com/microlinkhq/html-get/issues/181)) ([f265414](https://github.com/microlinkhq/html-get/commit/f265414442133927b4c6b149909e4442a55c0928))

### 2.13.12 (2023-12-18)

### 2.13.11 (2023-12-08)

### 2.13.10 (2023-11-24)

### 2.13.9 (2023-11-11)

### 2.13.8 (2023-10-09)

### 2.13.7 (2023-10-08)


### Bug Fixes

* invoke function ([2c80be4](https://github.com/microlinkhq/html-get/commit/2c80be4325bb8ace57e0709f36ac3affd5cd5cdf))

### 2.13.6 (2023-10-08)

### 2.13.5 (2023-10-08)

### 2.13.4 (2023-09-19)

### 2.13.3 (2023-09-05)

### 2.13.2 (2023-08-17)

### 2.13.1 (2023-08-10)

## 2.13.0 (2023-08-05)


### Features

* add type markup property for video/audio ([#168](https://github.com/microlinkhq/html-get/issues/168)) ([d8a33ed](https://github.com/microlinkhq/html-get/commit/d8a33ed52cd408cedcbe41c003148d7f76c893f6))

## 2.12.0 (2023-08-05)


### Features

* better timestamp inference ([#167](https://github.com/microlinkhq/html-get/issues/167)) ([6973d25](https://github.com/microlinkhq/html-get/commit/6973d25b96d0c8a01104a8981fbeef9e1f4029bc))

### 2.11.6 (2023-07-21)


### Bug Fixes

* ensure domain is not falsy ([#166](https://github.com/microlinkhq/html-get/issues/166)) ([e42dcf7](https://github.com/microlinkhq/html-get/commit/e42dcf7012c358635c545bb6e15f51392971a1a1))

### 2.11.5 (2023-07-19)

### 2.11.4 (2023-07-17)

### 2.11.3 (2023-06-19)

### 2.11.2 (2023-06-19)

### 2.11.1 (2023-06-06)

## 2.11.0 (2023-06-03)


### Features

* make it cancelable ([#163](https://github.com/microlinkhq/html-get/issues/163)) ([c1d4aa8](https://github.com/microlinkhq/html-get/commit/c1d4aa8cbf9b71827f459df5757474449c9311d0))

### 2.10.7 (2023-06-03)

### 2.10.6 (2023-05-15)


### Bug Fixes

* signal-exit export ([#160](https://github.com/microlinkhq/html-get/issues/160)) ([7a73175](https://github.com/microlinkhq/html-get/commit/7a731758ed4d2c2090b9cc7290c4742c65d0c9c9))

### 2.10.5 (2023-05-13)

### 2.10.4 (2023-05-02)

### [2.10.3](https://github.com/microlinkhq/html-get/compare/v2.10.2...v2.10.3) (2023-03-29)

### 2.10.2 (2023-03-28)

### 2.10.1 (2023-03-28)


### Bug Fixes

* pass a URL instance ([#158](https://github.com/microlinkhq/html-get/issues/158)) ([0c51c64](https://github.com/microlinkhq/html-get/commit/0c51c646089f5ace1bed273ee51399cd63348f47))

## 2.10.0 (2023-03-06)


### Features

* abort images by default ([#157](https://github.com/microlinkhq/html-get/issues/157)) ([7794404](https://github.com/microlinkhq/html-get/commit/7794404be273f44a37b3cb5ce7f40b0002ad85f7))

### 2.9.33 (2023-03-05)

### 2.9.32 (2023-03-04)

### 2.9.31 (2023-02-26)

### 2.9.30 (2023-02-26)

### 2.9.29 (2023-02-07)

### 2.9.28 (2023-01-04)

### 2.9.27 (2022-12-11)

### 2.9.26 (2022-11-28)

### 2.9.25 (2022-11-21)

### 2.9.24 (2022-11-11)

### 2.9.23 (2022-09-26)

### 2.9.22 (2022-08-13)

### 2.9.21 (2022-06-27)

### 2.9.20 (2022-06-14)

### 2.9.19 (2022-06-07)

### 2.9.18 (2022-05-29)

### 2.9.17 (2022-05-29)

### 2.9.16 (2022-05-02)

### [2.9.16-0](https://github.com/microlinkhq/html-get/compare/v2.9.15...v2.9.16-0) (2022-05-02)


### Bug Fixes

* ensure to rewrite relative non root URLs ([d8d3996](https://github.com/microlinkhq/html-get/commit/d8d399604a21e6f4b9e647ef87ab5967d23c5684))

### 2.9.15 (2022-05-02)


### Bug Fixes

* linter ([1f32f3b](https://github.com/microlinkhq/html-get/commit/1f32f3b5cfa06a8d0225bf0a7789ca16fe901591))

### 2.9.14 (2022-04-04)

### 2.9.13 (2022-03-28)

### 2.9.12 (2022-03-14)

### 2.9.11 (2022-02-25)

### [2.9.10](https://github.com/microlinkhq/html-get/compare/v2.9.10-beta.0...v2.9.10) (2022-02-10)

### [2.9.10-beta.0](https://github.com/microlinkhq/html-get/compare/v2.9.9...v2.9.10-beta.0) (2022-02-06)

### 2.9.9 (2022-01-29)

### 2.9.8 (2021-12-15)

### 2.9.7 (2021-12-01)


### Bug Fixes

* sort ([7bf5c81](https://github.com/microlinkhq/html-get/commit/7bf5c81380c7f7a4f1d5b7c688da3f9368a25e6d))

### 2.9.6 (2021-10-25)

### [2.9.5](https://github.com/microlinkhq/html-get/compare/v2.9.4...v2.9.5) (2021-09-08)


### Bug Fixes

* ensure reponse is a buffer ([842ed98](https://github.com/microlinkhq/html-get/commit/842ed98f713be107ee7a4b945d89e60376df6209))

### [2.9.4](https://github.com/microlinkhq/html-get/compare/v2.9.3...v2.9.4) (2021-09-08)

### 2.9.3 (2021-09-04)

### 2.9.2 (2021-08-16)

### 2.9.1 (2021-08-03)

## [2.9.0](https://github.com/microlinkhq/html-get/compare/v2.8.25...v2.9.0) (2021-06-29)


### Features

* provide getBrowserless is mandatory ([28bed9a](https://github.com/microlinkhq/html-get/commit/28bed9a7563db6e91961a75e4e4826d607be5ed9))


### Bug Fixes

* linter ([cac07e3](https://github.com/microlinkhq/html-get/commit/cac07e30ac312ca3a20508e5a221510e974ddfeb))

### [2.8.25](https://github.com/microlinkhq/html-get/compare/v2.8.24...v2.8.25) (2021-06-25)

### [2.8.24](https://github.com/microlinkhq/html-get/compare/v2.8.23...v2.8.24) (2021-06-17)

### [2.8.23](https://github.com/microlinkhq/html-get/compare/v2.8.22...v2.8.23) (2021-06-15)

### [2.8.22](https://github.com/microlinkhq/html-get/compare/v2.8.21...v2.8.22) (2021-05-31)

### [2.8.21](https://github.com/microlinkhq/html-get/compare/v2.8.20...v2.8.21) (2021-03-30)

### [2.8.20](https://github.com/microlinkhq/html-get/compare/v2.8.19...v2.8.20) (2021-03-10)

### [2.8.19](https://github.com/microlinkhq/html-get/compare/v2.8.18...v2.8.19) (2021-02-24)

### [2.8.18](https://github.com/microlinkhq/html-get/compare/v2.8.17...v2.8.18) (2021-02-16)

### [2.8.17](https://github.com/microlinkhq/html-get/compare/v2.8.16...v2.8.17) (2021-02-08)

### [2.8.16](https://github.com/microlinkhq/html-get/compare/v2.8.15...v2.8.16) (2021-01-30)

### [2.8.15](https://github.com/microlinkhq/html-get/compare/v2.8.14...v2.8.15) (2021-01-30)

### [2.8.14](https://github.com/microlinkhq/html-get/compare/v2.8.13...v2.8.14) (2021-01-25)

### [2.8.13](https://github.com/microlinkhq/html-get/compare/v2.8.12...v2.8.13) (2021-01-12)


### Bug Fixes

* ensure reflected timeout is half timeout ([f6ae775](https://github.com/microlinkhq/html-get/commit/f6ae7758f499c869e8b6b5e3a076df4ac37b4166))
* setup browserless.evaluate timeout properly ([aa24bb5](https://github.com/microlinkhq/html-get/commit/aa24bb53bffb084ddcbadb53e42a9a73017741eb))
* setup default timeout when is necessary ([9d8b033](https://github.com/microlinkhq/html-get/commit/9d8b033714323261402101475298772b05e41244))

### [2.8.12](https://github.com/microlinkhq/html-get/compare/v2.8.11...v2.8.12) (2020-12-23)

### [2.8.11](https://github.com/microlinkhq/html-get/compare/v2.8.10...v2.8.11) (2020-12-17)

### [2.8.10](https://github.com/microlinkhq/html-get/compare/v2.8.9...v2.8.10) (2020-11-10)

### [2.8.9](https://github.com/microlinkhq/html-get/compare/v2.8.8...v2.8.9) (2020-11-04)


### Bug Fixes

* linter ([987af59](https://github.com/microlinkhq/html-get/commit/987af59d4022c020d82a2bdeaa4f80a837c8f906))

### [2.8.8](https://github.com/microlinkhq/html-get/compare/v2.8.7...v2.8.8) (2020-10-21)

### [2.8.7](https://github.com/microlinkhq/html-get/compare/v2.8.6...v2.8.7) (2020-10-12)

### [2.8.6](https://github.com/microlinkhq/html-get/compare/v2.8.5...v2.8.6) (2020-09-19)

### [2.8.5](https://github.com/microlinkhq/html-get/compare/v2.8.4...v2.8.5) (2020-09-16)

### [2.8.4](https://github.com/microlinkhq/html-get/compare/v2.8.3...v2.8.4) (2020-09-04)

### [2.8.3](https://github.com/microlinkhq/html-get/compare/v2.8.2...v2.8.3) (2020-09-03)

### [2.8.2](https://github.com/microlinkhq/html-get/compare/v2.8.1...v2.8.2) (2020-08-24)

### [2.8.1](https://github.com/microlinkhq/html-get/compare/v2.8.0...v2.8.1) (2020-08-24)

## [2.8.0](https://github.com/microlinkhq/html-get/compare/v2.7.32...v2.8.0) (2020-08-24)


### Features

* add rewriteUrls parameter ([9cd5095](https://github.com/microlinkhq/html-get/commit/9cd5095fa0729078703c4f356175767ab6fb0ab7)), closes [#92](https://github.com/microlinkhq/html-get/issues/92)


### Bug Fixes

* linter ([f5e620c](https://github.com/microlinkhq/html-get/commit/f5e620ce553827789dd486b97716a978483be44e))

### [2.7.32](https://github.com/microlinkhq/html-get/compare/v2.7.31...v2.7.32) (2020-08-23)


### Bug Fixes

* handle invalid URLs ([2725796](https://github.com/microlinkhq/html-get/commit/27257965fc89fd989244328204083cad8308fd25))

### [2.7.31](https://github.com/microlinkhq/html-get/compare/v2.7.30...v2.7.31) (2020-08-23)

### [2.7.30](https://github.com/microlinkhq/html-get/compare/v2.7.29...v2.7.30) (2020-08-11)

### [2.7.29](https://github.com/microlinkhq/html-get/compare/v2.7.28...v2.7.29) (2020-07-29)

### [2.7.28](https://github.com/microlinkhq/html-get/compare/v2.7.27...v2.7.28) (2020-07-22)


### Bug Fixes

* linter ([6745da7](https://github.com/microlinkhq/html-get/commit/6745da7a973b8e669dff8b58d8c0f1c8719af925))

### [2.7.27](https://github.com/microlinkhq/html-get/compare/v2.7.26...v2.7.27) (2020-07-22)

### [2.7.26](https://github.com/microlinkhq/html-get/compare/v2.7.25...v2.7.26) (2020-07-20)

### [2.7.25](https://github.com/microlinkhq/html-get/compare/v2.7.24...v2.7.25) (2020-07-20)

### [2.7.24](https://github.com/microlinkhq/html-get/compare/v2.7.23...v2.7.24) (2020-07-16)

### [2.7.23](https://github.com/microlinkhq/html-get/compare/v2.7.22...v2.7.23) (2020-07-09)

### [2.7.22](https://github.com/microlinkhq/html-get/compare/v2.7.21...v2.7.22) (2020-07-08)

### [2.7.21](https://github.com/microlinkhq/html-get/compare/v2.7.20...v2.7.21) (2020-07-05)

### [2.7.20](https://github.com/microlinkhq/html-get/compare/v2.7.19...v2.7.20) (2020-07-04)

### [2.7.19](https://github.com/microlinkhq/html-get/compare/v2.7.18...v2.7.19) (2020-06-30)


### Bug Fixes

* linter ([51a77e7](https://github.com/microlinkhq/html-get/commit/51a77e7335e1d2766ca9157de4a32c166003769b))

### [2.7.18](https://github.com/microlinkhq/html-get/compare/v2.7.17...v2.7.18) (2020-06-30)

### [2.7.17](https://github.com/microlinkhq/html-get/compare/v2.7.16...v2.7.17) (2020-06-25)

### [2.7.16](https://github.com/microlinkhq/html-get/compare/v2.7.15...v2.7.16) (2020-06-25)

### [2.7.15](https://github.com/microlinkhq/html-get/compare/v2.7.14...v2.7.15) (2020-06-11)


### Bug Fixes

* linter ([59f267b](https://github.com/microlinkhq/html-get/commit/59f267b802ecba4c7e25c32dbcebad827853be87))

### [2.7.14](https://github.com/microlinkhq/html-get/compare/v2.7.13...v2.7.14) (2020-06-10)


### Bug Fixes

* explicit disable prerender ([72cfdaf](https://github.com/microlinkhq/html-get/commit/72cfdaf2be42c9e77d4c9c2491ce393f1943c711))
* linter ([2fc84a1](https://github.com/microlinkhq/html-get/commit/2fc84a10e05d4369eaec5e8eec9b62a011a3f4c9))

### [2.7.13](https://github.com/microlinkhq/html-get/compare/v2.7.12...v2.7.13) (2020-06-09)

### [2.7.12](https://github.com/microlinkhq/html-get/compare/v2.7.11...v2.7.12) (2020-06-07)

### [2.7.11](https://github.com/microlinkhq/html-get/compare/v2.7.10...v2.7.11) (2020-06-07)

### [2.7.10](https://github.com/microlinkhq/html-get/compare/v2.7.9...v2.7.10) (2020-06-07)


### Bug Fixes

* avoid rewrite inline javascript ([b6baa7c](https://github.com/microlinkhq/html-get/commit/b6baa7c4793be75b9e70547876ba0f289110070e))

### [2.7.9](https://github.com/microlinkhq/html-get/compare/v2.7.8...v2.7.9) (2020-06-07)


### Bug Fixes

* use new keyword ([8c7d28f](https://github.com/microlinkhq/html-get/commit/8c7d28fb50f6c6de9e23a08c9ecb698300eaebac))

### [2.7.8](https://github.com/microlinkhq/html-get/compare/v2.7.7...v2.7.8) (2020-06-07)

### [2.7.7](https://github.com/microlinkhq/html-get/compare/v2.7.6...v2.7.7) (2020-06-07)

### [2.7.6](https://github.com/microlinkhq/html-get/compare/v2.7.5...v2.7.6) (2020-06-06)


### Bug Fixes

* linter ([7e1d3c1](https://github.com/microlinkhq/html-get/commit/7e1d3c1f01e86a7febc991318d98dd7c07ef82dc))

### [2.7.5](https://github.com/microlinkhq/html-get/compare/v2.7.4...v2.7.5) (2020-06-06)

### [2.7.4](https://github.com/microlinkhq/html-get/compare/v2.7.3...v2.7.4) (2020-06-06)


### Bug Fixes

* ensure to don't rewrite selectors into urls ([a9aecd6](https://github.com/microlinkhq/html-get/commit/a9aecd6d5ef7e204b2fd19821dd25b20ff1a20a7))
* linter ([89d3777](https://github.com/microlinkhq/html-get/commit/89d3777e82dc8b38cf9e34d050eb58d51634d27b))

### [2.7.3](https://github.com/microlinkhq/html-get/compare/v2.7.2...v2.7.3) (2020-06-03)


### Bug Fixes

* better way to handle a date ([673cf3c](https://github.com/microlinkhq/html-get/commit/673cf3ca5d41123fa0f096043126c7ab9d3b4a5f))

### [2.7.2](https://github.com/microlinkhq/html-get/compare/v2.7.1...v2.7.2) (2020-06-03)


### Bug Fixes

* linter ([2f31844](https://github.com/microlinkhq/html-get/commit/2f31844788a7a3de52b1da66ac2d2494420b1f1a))

### [2.7.1](https://github.com/microlinkhq/html-get/compare/v2.7.0...v2.7.1) (2020-06-03)

## [2.7.0](https://github.com/microlinkhq/html-get/compare/v2.6.3...v2.7.0) (2020-06-03)

### [2.6.3](https://github.com/microlinkhq/html-get/compare/v2.6.2...v2.6.3) (2020-06-01)


### Bug Fixes

* linter ([028bc8e](https://github.com/microlinkhq/html-get/commit/028bc8ea29f4aae3c9744b13997c269831950b61))
* prevent inject twice ([ec9720a](https://github.com/microlinkhq/html-get/commit/ec9720a7e27b11b2008cbe25a53ca0c8c3d2d165))

### [2.6.2](https://github.com/microlinkhq/html-get/compare/v2.6.1...v2.6.2) (2020-06-01)


### Bug Fixes

* linter ([10f3945](https://github.com/microlinkhq/html-get/commit/10f3945235105e479fa12900edab6636d404cf0c))

### [2.6.1](https://github.com/microlinkhq/html-get/compare/v2.6.0...v2.6.1) (2020-06-01)

## [2.6.0](https://github.com/microlinkhq/html-get/compare/v2.5.0...v2.6.0) (2020-06-01)


### Features

* rewrite urls inside css ([52ff754](https://github.com/microlinkhq/html-get/commit/52ff75443be91c6b0b2b8277465511d7337ddefa))

## [2.5.0](https://github.com/microlinkhq/html-get/compare/v2.4.18...v2.5.0) (2020-06-01)


### Features

* remove non necessary he dependency ([d2a33ae](https://github.com/microlinkhq/html-get/commit/d2a33ae9723be5fcae22218d570b1dc5a4f088f0))
* rewrite urls into absolute ([29efdb9](https://github.com/microlinkhq/html-get/commit/29efdb98e868b6e7b79b8f4438f0799322f29efc))


### Bug Fixes

* linter ([820e019](https://github.com/microlinkhq/html-get/commit/820e01936fa8c23c568fec9a0d78b6b71901b0bc))

### [2.4.18](https://github.com/microlinkhq/html-get/compare/v2.4.16...v2.4.18) (2020-05-31)

### [2.4.17](https://github.com/microlinkhq/html-get/compare/v2.4.16...v2.4.17) (2020-05-31)

### [2.4.16](https://github.com/microlinkhq/html-get/compare/v2.4.15...v2.4.16) (2020-05-30)

### [2.4.15](https://github.com/microlinkhq/html-get/compare/v2.4.14...v2.4.15) (2020-05-25)

### [2.4.14](https://github.com/microlinkhq/html-get/compare/v2.4.13...v2.4.14) (2020-05-25)

### [2.4.13](https://github.com/microlinkhq/html-get/compare/v2.4.12...v2.4.13) (2020-05-25)

### [2.4.12](https://github.com/microlinkhq/html-get/compare/v2.4.11...v2.4.12) (2020-05-19)


### Bug Fixes

* remove .only ([ef498da](https://github.com/microlinkhq/html-get/commit/ef498da1ab94bd63ced63cb109b79559370a39a5))

### [2.4.11](https://github.com/microlinkhq/html-get/compare/v2.4.10...v2.4.11) (2020-05-18)

### [2.4.10](https://github.com/microlinkhq/html-get/compare/v2.4.9...v2.4.10) (2020-05-16)


### Bug Fixes

* linter ([4a64268](https://github.com/microlinkhq/html-get/commit/4a642682e3550eae881750527dbeb5d237193fac))

### [2.4.9](https://github.com/microlinkhq/html-get/compare/v2.4.8...v2.4.9) (2020-05-10)

### [2.4.8](https://github.com/microlinkhq/html-get/compare/v2.4.7...v2.4.8) (2020-05-08)


### Bug Fixes

* bind req properly ([b9982ff](https://github.com/microlinkhq/html-get/commit/b9982ff0b5e2a909e086a68b45b9e2a2ad727ad8))
* linter ([a45c748](https://github.com/microlinkhq/html-get/commit/a45c74881fa8e93b0873abd26bd0aaa7d130027b))

### [2.4.7](https://github.com/microlinkhq/html-get/compare/v2.4.6...v2.4.7) (2020-05-04)

### [2.4.6](https://github.com/microlinkhq/html-get/compare/v2.4.5...v2.4.6) (2020-04-26)


### Bug Fixes

* linter ([3ef2d33](https://github.com/microlinkhq/html-get/commit/3ef2d33618f8d241c99c74a52e2993cc6f47089f))

### [2.4.5](https://github.com/microlinkhq/html-get/compare/v2.4.4...v2.4.5) (2020-04-21)

### [2.4.4](https://github.com/microlinkhq/html-get/compare/v2.4.3...v2.4.4) (2020-04-16)

### [2.4.3](https://github.com/microlinkhq/html-get/compare/v2.4.2...v2.4.3) (2020-03-26)

### [2.4.2](https://github.com/microlinkhq/html-get/compare/v2.4.1...v2.4.2) (2020-03-12)

### [2.4.1](https://github.com/microlinkhq/html-get/compare/v2.4.0...v2.4.1) (2020-03-06)

## [2.4.0](https://github.com/microlinkhq/html-get/compare/v2.3.10...v2.4.0) (2020-03-06)


### Features

* expose status code ([b66c1e0](https://github.com/microlinkhq/html-get/commit/b66c1e0365690f0526540f1e612c5f9b97f6b430))


### Bug Fixes

* linter ([b70ae44](https://github.com/microlinkhq/html-get/commit/b70ae44a17e45994b3f1324f2c69aa87a4c56072))

### [2.3.10](https://github.com/microlinkhq/html-get/compare/v2.3.9...v2.3.10) (2020-02-25)

### [2.3.9](https://github.com/microlinkhq/html-get/compare/v2.3.8...v2.3.9) (2020-02-23)

### [2.3.8](https://github.com/microlinkhq/html-get/compare/v2.3.7...v2.3.8) (2020-02-23)


### Bug Fixes

* linter ([7aa80e5](https://github.com/microlinkhq/html-get/commit/7aa80e5de99effa89da00bdb824f73e62055744a))
* setup shell ([25695a6](https://github.com/microlinkhq/html-get/commit/25695a68fc913b5872c85434ec1d93f5da5bae9f))
* throw an abort error if response is not present ([78fd15f](https://github.com/microlinkhq/html-get/commit/78fd15fa0a0ba3974b65829a6974e97e413bd6db))

### [2.3.7](https://github.com/microlinkhq/html-get/compare/v2.3.6...v2.3.7) (2020-02-21)

### [2.3.6](https://github.com/microlinkhq/html-get/compare/v2.3.5...v2.3.6) (2020-02-19)

### [2.3.5](https://github.com/microlinkhq/html-get/compare/v2.3.4...v2.3.5) (2020-02-19)


### Bug Fixes

* cli url ([ee41128](https://github.com/microlinkhq/html-get/commit/ee411282c1fd63ae4b87609852c19d3f529f4907))

### [2.3.4](https://github.com/microlinkhq/html-get/compare/v2.3.3...v2.3.4) (2020-02-14)

### [2.3.3](https://github.com/microlinkhq/html-get/compare/v2.3.2...v2.3.3) (2020-02-10)

### [2.3.2](https://github.com/microlinkhq/html-get/compare/v2.3.1...v2.3.2) (2020-02-07)

### [2.3.1](https://github.com/microlinkhq/html-get/compare/v2.3.0...v2.3.1) (2020-02-02)


### Bug Fixes

* linter ([73e0d17](https://github.com/microlinkhq/html-get/commit/73e0d17dd8ee8db253425521418e7d42e5a6a1c1))

## [2.3.0](https://github.com/microlinkhq/html-get/compare/v2.2.33...v2.3.0) (2020-02-02)


### Features

* update dependencies ([fb9ea1e](https://github.com/microlinkhq/html-get/commit/fb9ea1e2b4c8389b8e6166f2ad849224a945d61e))

### [2.2.33](https://github.com/microlinkhq/html-get/compare/v2.2.32...v2.2.33) (2020-01-16)

### [2.2.32](https://github.com/microlinkhq/html-get/compare/v2.2.31...v2.2.32) (2020-01-08)

### [2.2.31](https://github.com/microlinkhq/html-get/compare/v2.2.30...v2.2.31) (2020-01-02)

### [2.2.30](https://github.com/microlinkhq/html-get/compare/v2.2.29...v2.2.30) (2019-11-09)

### [2.2.29](https://github.com/microlinkhq/html-get/compare/v2.2.28...v2.2.29) (2019-11-01)


### Bug Fixes

* linter ([a7f40fe](https://github.com/microlinkhq/html-get/commit/a7f40fe39ed195dc71bc3500cd29bc0ca1ddf996))

### [2.2.28](https://github.com/microlinkhq/html-get/compare/v2.2.27...v2.2.28) (2019-10-31)

### [2.2.27](https://github.com/microlinkhq/html-get/compare/v2.2.26...v2.2.27) (2019-10-14)

### [2.2.26](https://github.com/microlinkhq/html-get/compare/v2.2.25...v2.2.26) (2019-10-03)

### [2.2.25](https://github.com/microlinkhq/html-get/compare/v2.2.24...v2.2.25) (2019-10-02)


### Build System

* round ms ([af68289](https://github.com/microlinkhq/html-get/commit/af68289))



### [2.2.24](https://github.com/microlinkhq/html-get/compare/v2.2.23...v2.2.24) (2019-09-30)


### Build System

* add wikipedia ([c08d0a7](https://github.com/microlinkhq/html-get/commit/c08d0a7))



### [2.2.23](https://github.com/microlinkhq/html-get/compare/v2.2.22...v2.2.23) (2019-09-25)


### Build System

* **deps:** update tldts requirement from ~5.4.1 to ~5.5.0 ([0b3f7c0](https://github.com/microlinkhq/html-get/commit/0b3f7c0))
* **deps:** update tldts requirement from ~5.4.1 to ~5.5.0 ([#57](https://github.com/microlinkhq/html-get/issues/57)) ([cc7dfe8](https://github.com/microlinkhq/html-get/commit/cc7dfe8))



### [2.2.22](https://github.com/microlinkhq/html-get/compare/v2.2.21...v2.2.22) (2019-09-23)


### Build System

* update dependencies ([0593ab3](https://github.com/microlinkhq/html-get/commit/0593ab3))



### [2.2.21](https://github.com/microlinkhq/html-get/compare/v2.2.20...v2.2.21) (2019-09-13)


### Build System

* **deps:** update @metascraper/helpers requirement ([15a4f36](https://github.com/microlinkhq/html-get/commit/15a4f36))
* **deps:** update @metascraper/helpers requirement from ~5.6.6… ([#56](https://github.com/microlinkhq/html-get/issues/56)) ([d84a9f7](https://github.com/microlinkhq/html-get/commit/d84a9f7))



### [2.2.20](https://github.com/microlinkhq/html-get/compare/v2.2.19...v2.2.20) (2019-09-02)


### Build System

* tweak timeout timing ([657aecc](https://github.com/microlinkhq/html-get/commit/657aecc))



### [2.2.19](https://github.com/microlinkhq/html-get/compare/v2.2.18...v2.2.19) (2019-08-29)



### [2.2.18](https://github.com/microlinkhq/html-get/compare/v2.2.17...v2.2.18) (2019-08-29)



### [2.2.17](https://github.com/microlinkhq/html-get/compare/v2.2.16...v2.2.17) (2019-08-29)



### [2.2.16](https://github.com/microlinkhq/html-get/compare/v2.2.15...v2.2.16) (2019-08-29)


### Build System

* update dependencies ([cde658b](https://github.com/microlinkhq/html-get/commit/cde658b))



### [2.2.15](https://github.com/microlinkhq/html-get/compare/v2.2.14...v2.2.15) (2019-08-25)


### Build System

* increment default timeout ([9609527](https://github.com/microlinkhq/html-get/commit/9609527))



### [2.2.14](https://github.com/microlinkhq/html-get/compare/v2.2.13...v2.2.14) (2019-08-12)


### Build System

* **deps:** update reachable-url requirement from ~1.1.8 to ~1.2… ([#54](https://github.com/microlinkhq/html-get/issues/54)) ([dffcb50](https://github.com/microlinkhq/html-get/commit/dffcb50))
* **deps:** update reachable-url requirement from ~1.1.8 to ~1.2.0 ([1c6d216](https://github.com/microlinkhq/html-get/commit/1c6d216))



### [2.2.13](https://github.com/microlinkhq/html-get/compare/v2.2.12...v2.2.13) (2019-08-12)


### Build System

* set html charset ([1ec92ad](https://github.com/microlinkhq/html-get/commit/1ec92ad))



### [2.2.12](https://github.com/microlinkhq/html-get/compare/v2.2.11...v2.2.12) (2019-07-31)


### Build System

* **deps:** update write-json-file requirement from ~4.1.0 to ~4… ([#53](https://github.com/microlinkhq/html-get/issues/53)) ([f62afa6](https://github.com/microlinkhq/html-get/commit/f62afa6))
* **deps:** update write-json-file requirement from ~4.1.0 to ~4.2.0 ([452fcfa](https://github.com/microlinkhq/html-get/commit/452fcfa))



### [2.2.11](https://github.com/microlinkhq/html-get/compare/v2.2.10...v2.2.11) (2019-07-11)


### Build System

* **deps:** update @metascraper/helpers requirement ([fa8e5c8](https://github.com/microlinkhq/html-get/commit/fa8e5c8))
* **deps:** update @metascraper/helpers requirement from ~5.5.0… ([#52](https://github.com/microlinkhq/html-get/issues/52)) ([33a2583](https://github.com/microlinkhq/html-get/commit/33a2583))



### [2.2.10](https://github.com/microlinkhq/html-get/compare/v2.2.9...v2.2.10) (2019-07-04)


### Build System

* **deps:** update tldts requirement from ~5.1.0 to ~5.3.0 ([c778854](https://github.com/microlinkhq/html-get/commit/c778854))
* **deps:** update tldts requirement from ~5.1.0 to ~5.3.0 ([#51](https://github.com/microlinkhq/html-get/issues/51)) ([425dfe5](https://github.com/microlinkhq/html-get/commit/425dfe5))



### [2.2.9](https://github.com/microlinkhq/html-get/compare/v2.2.8...v2.2.9) (2019-06-30)



### [2.2.8](https://github.com/microlinkhq/html-get/compare/v2.2.7...v2.2.8) (2019-06-30)


### Bug Fixes

* text --> txt ([a9c6f24](https://github.com/microlinkhq/html-get/commit/a9c6f24))



### [2.2.7](https://github.com/microlinkhq/html-get/compare/v2.2.6...v2.2.7) (2019-06-21)


### Build System

* update dependencies ([82e61b8](https://github.com/microlinkhq/html-get/commit/82e61b8))



### [2.2.6](https://github.com/microlinkhq/html-get/compare/v2.2.5...v2.2.6) (2019-06-20)


### Build System

* add more html compatible mime types ([4a2d392](https://github.com/microlinkhq/html-get/commit/4a2d392))



### [2.2.5](https://github.com/microlinkhq/html-get/compare/v2.2.4...v2.2.5) (2019-06-19)


### Build System

* update travis ([92ad2df](https://github.com/microlinkhq/html-get/commit/92ad2df))



### [2.2.4](https://github.com/microlinkhq/html-get/compare/v2.2.3...v2.2.4) (2019-06-12)


### Build System

* update dependencies ([f0ff053](https://github.com/microlinkhq/html-get/commit/f0ff053))



### [2.2.3](https://github.com/microlinkhq/html-get/compare/v2.2.2...v2.2.3) (2019-06-12)


### Build System

* update dependencies ([c256817](https://github.com/microlinkhq/html-get/commit/c256817))



### [2.2.2](https://github.com/microlinkhq/html-get/compare/v2.2.1...v2.2.2) (2019-06-12)


### Bug Fixes

* setup default content type ([00615c4](https://github.com/microlinkhq/html-get/commit/00615c4))


### Tests

* update ([aaa7107](https://github.com/microlinkhq/html-get/commit/aaa7107))
* use a valid mp4 video url ([5b1ecfd](https://github.com/microlinkhq/html-get/commit/5b1ecfd))



### [2.2.1](https://github.com/microlinkhq/html-get/compare/v2.2.0...v2.2.1) (2019-05-31)


### Build System

* remove pass host ([43f3af3](https://github.com/microlinkhq/html-get/commit/43f3af3))



## [2.2.0](https://github.com/microlinkhq/html-get/compare/v2.1.5...v2.2.0) (2019-05-30)


### Features

* expose .getDomainWithoutSuffix method ([c1d87da](https://github.com/microlinkhq/html-get/commit/c1d87da))



### [2.1.5](https://github.com/microlinkhq/html-get/compare/v2.1.4...v2.1.5) (2019-05-20)


### Build System

* change git-authors-cli position ([d75aedd](https://github.com/microlinkhq/html-get/commit/d75aedd))



### [2.1.4](https://github.com/microlinkhq/html-get/compare/v2.1.3...v2.1.4) (2019-05-17)


### Bug Fixes

* require URL constructor ([72a4bc3](https://github.com/microlinkhq/html-get/commit/72a4bc3))



### [2.1.3](https://github.com/microlinkhq/html-get/compare/v2.1.2...v2.1.3) (2019-05-17)


### Build System

* determinate host from reachable url ([4c468d7](https://github.com/microlinkhq/html-get/commit/4c468d7))



### [2.1.2](https://github.com/microlinkhq/html-get/compare/v2.1.0...v2.1.2) (2019-05-16)


### Bug Fixes

* add scripts to files ([4fc3cb8](https://github.com/microlinkhq/html-get/commit/4fc3cb8))


### Build System

* short error log ([f08a9ee](https://github.com/microlinkhq/html-get/commit/f08a9ee))



### [2.1.1](https://github.com/microlinkhq/html-get/compare/v2.1.0...v2.1.1) (2019-05-16)


### Bug Fixes

* add scripts to files ([4fc3cb8](https://github.com/microlinkhq/html-get/commit/4fc3cb8))



<a name="2.1.0"></a>
# [2.1.0](https://github.com/microlinkhq/html-get/compare/v2.0.18...v2.1.0) (2019-05-16)


### Features

* Improve domains auto detection ([#50](https://github.com/microlinkhq/html-get/issues/50)) ([782446d](https://github.com/microlinkhq/html-get/commit/782446d))



## [2.0.18](https://github.com/microlinkhq/html-get/compare/v2.0.17...v2.0.18) (2019-05-09)


### Build System

* update copy ([8c6306e](https://github.com/microlinkhq/html-get/commit/8c6306e))



### [2.0.17](https://github.com/Kikobeats/html-get/compare/v2.0.16...v2.0.17) (2019-05-07)


### Bug Fixes

* **package:** update @metascraper/helpers to version 5.1.0 ([7bff17c](https://github.com/Kikobeats/html-get/commit/7bff17c))
* **package:** update @metascraper/helpers to version 5.2.0 ([e3eef70](https://github.com/Kikobeats/html-get/commit/e3eef70))
* **package:** update time-span to version 3.1.0 ([1001609](https://github.com/Kikobeats/html-get/commit/1001609))
* command ([fc18507](https://github.com/Kikobeats/html-get/commit/fc18507))


### Build System

* add og:type as metadata ([57bd613](https://github.com/Kikobeats/html-get/commit/57bd613))
* add og:type as metadata ([#48](https://github.com/Kikobeats/html-get/issues/48)) ([32c45bb](https://github.com/Kikobeats/html-get/commit/32c45bb))
* update dependencies ([70ca8f1](https://github.com/Kikobeats/html-get/commit/70ca8f1))
* use html detection based on file type ([c5e099e](https://github.com/Kikobeats/html-get/commit/c5e099e))
* use html detection based on headers and content ([27d52c6](https://github.com/Kikobeats/html-get/commit/27d52c6))



<a name="2.0.16"></a>
## [2.0.16](https://github.com/microlinkhq/html-get/compare/v2.0.15...v2.0.16) (2019-04-01)



<a name="2.0.15"></a>
## [2.0.15](https://github.com/microlinkhq/html-get/compare/v2.0.14...v2.0.15) (2019-03-31)


### Bug Fixes

* **package:** update mem to version 4.3.0 ([a13ff0c](https://github.com/microlinkhq/html-get/commit/a13ff0c))



<a name="2.0.14"></a>
## [2.0.14](https://github.com/microlinkhq/html-get/compare/v2.0.13...v2.0.14) (2019-03-31)


### Bug Fixes

* **package:** update p-cancelable to version 2.0.0 ([1543cf1](https://github.com/microlinkhq/html-get/commit/1543cf1))



<a name="2.0.13"></a>
## [2.0.13](https://github.com/microlinkhq/html-get/compare/v2.0.12...v2.0.13) (2019-03-26)


### Bug Fixes

* don't throw an error on cancel ([98cddef](https://github.com/microlinkhq/html-get/commit/98cddef))



<a name="2.0.12"></a>
## [2.0.12](https://github.com/microlinkhq/html-get/compare/v2.0.10...v2.0.12) (2019-03-17)


### Bug Fixes

* **package:** update [@metascraper](https://github.com/metascraper)/helpers to version 5.0.0 ([138879a](https://github.com/microlinkhq/html-get/commit/138879a))
* **package:** update mem to version 4.2.0 ([60f8b90](https://github.com/microlinkhq/html-get/commit/60f8b90))
* **package:** update p-cancelable to version 1.1.0 ([2631d34](https://github.com/microlinkhq/html-get/commit/2631d34))
* **package:** update time-span to version 3.0.0 ([b53deef](https://github.com/microlinkhq/html-get/commit/b53deef))



<a name="2.0.11"></a>
## [2.0.11](https://github.com/microlinkhq/html-get/compare/v2.0.10...v2.0.11) (2019-03-08)


### Bug Fixes

* **package:** update p-cancelable to version 1.1.0 ([2631d34](https://github.com/microlinkhq/html-get/commit/2631d34))
* **package:** update time-span to version 3.0.0 ([b53deef](https://github.com/microlinkhq/html-get/commit/b53deef))



<a name="2.0.10"></a>
## [2.0.10](https://github.com/microlinkhq/html-get/compare/v2.0.9...v2.0.10) (2019-01-25)


### Bug Fixes

* remove timeout ([a02046f](https://github.com/microlinkhq/html-get/commit/a02046f)), closes [#13](https://github.com/microlinkhq/html-get/issues/13)



<a name="2.0.9"></a>
## [2.0.9](https://github.com/microlinkhq/html-get/compare/v2.0.8...v2.0.9) (2019-01-17)


### Bug Fixes

* **package:** update got to version 9.6.0 ([bcb3b9e](https://github.com/microlinkhq/html-get/commit/bcb3b9e))



<a name="2.0.8"></a>
## [2.0.8](https://github.com/microlinkhq/html-get/compare/v2.0.7...v2.0.8) (2019-01-14)


### Bug Fixes

* add missing dev dependency ([26b51ca](https://github.com/microlinkhq/html-get/commit/26b51ca))



<a name="2.0.7"></a>
## [2.0.7](https://github.com/microlinkhq/html-get/compare/v2.0.6...v2.0.7) (2019-01-10)


### Bug Fixes

* **package:** update [@metascraper](https://github.com/metascraper)/helpers to version 4.9.0 ([14bf5f0](https://github.com/microlinkhq/html-get/commit/14bf5f0))



<a name="2.0.6"></a>
## [2.0.6](https://github.com/microlinkhq/html-get/compare/v2.0.5...v2.0.6) (2019-01-07)


### Bug Fixes

* **package:** update browserless to version 5.1.0 ([338d339](https://github.com/microlinkhq/html-get/commit/338d339))



<a name="2.0.5"></a>
## [2.0.5](https://github.com/microlinkhq/html-get/compare/v2.0.4...v2.0.5) (2019-01-07)


### Bug Fixes

* **package:** update browserless to version 5.0.0 ([f946861](https://github.com/microlinkhq/html-get/commit/f946861))



<a name="2.0.4"></a>
## [2.0.4](https://github.com/microlinkhq/html-get/compare/v2.0.3...v2.0.4) (2018-12-19)



<a name="2.0.3"></a>
## [2.0.3](https://github.com/microlinkhq/html-get/compare/v2.0.2...v2.0.3) (2018-12-19)


### Bug Fixes

* **package:** update got to version 9.5.0 ([3780bf7](https://github.com/microlinkhq/html-get/commit/3780bf7))



<a name="2.0.2"></a>
## [2.0.2](https://github.com/microlinkhq/html-get/compare/v2.0.1...v2.0.2) (2018-12-17)


### Bug Fixes

* correct html markup ([2c1f925](https://github.com/microlinkhq/html-get/commit/2c1f925))



<a name="2.0.1"></a>
## [2.0.1](https://github.com/microlinkhq/html-get/compare/v2.0.0...v2.0.1) (2018-12-16)


### Bug Fixes

* remove og image from template ([96d139b](https://github.com/microlinkhq/html-get/commit/96d139b))



<a name="2.0.0"></a>
# [2.0.0](https://github.com/microlinkhq/html-get/compare/v1.6.5...v2.0.0) (2018-12-16)


### Features

* Ensure to resolve media URLs ([61aee97](https://github.com/microlinkhq/html-get/commit/61aee97))


### BREAKING CHANGES

* Rename fetchMode → getMode



<a name="1.6.5"></a>
## [1.6.5](https://github.com/microlinkhq/html-get/compare/v1.6.4...v1.6.5) (2018-12-11)


### Bug Fixes

* require url ([6981590](https://github.com/microlinkhq/html-get/commit/6981590))



<a name="1.6.4"></a>
## [1.6.4](https://github.com/microlinkhq/html-get/compare/v1.6.3...v1.6.4) (2018-12-11)



<a name="1.6.3"></a>
## [1.6.3](https://github.com/microlinkhq/html-get/compare/v1.6.2...v1.6.3) (2018-12-11)


### Bug Fixes

* **package:** update got to version 9.4.0 ([5a2f3dd](https://github.com/microlinkhq/html-get/commit/5a2f3dd))



<a name="1.6.2"></a>
## [1.6.2](https://github.com/microlinkhq/html-get/compare/v1.6.1...v1.6.2) (2018-12-01)


### Bug Fixes

* increase timeout ([ae81e61](https://github.com/microlinkhq/html-get/commit/ae81e61))



<a name="1.6.1"></a>
## [1.6.1](https://github.com/microlinkhq/html-get/compare/v1.6.0...v1.6.1) (2018-12-01)


### Bug Fixes

* ensure call cancel fn properly ([ee0d9fe](https://github.com/microlinkhq/html-get/commit/ee0d9fe))



<a name="1.6.0"></a>
# [1.6.0](https://github.com/microlinkhq/html-get/compare/v1.5.1...v1.6.0) (2018-11-30)


### Features

* better url encoding ([07b3990](https://github.com/microlinkhq/html-get/commit/07b3990))



<a name="1.5.1"></a>
## [1.5.1](https://github.com/microlinkhq/html-get/compare/v1.5.0...v1.5.1) (2018-11-19)


### Bug Fixes

* add bin folder to npm ([f1f3cf3](https://github.com/microlinkhq/html-get/commit/f1f3cf3))



<a name="1.5.0"></a>
# [1.5.0](https://github.com/microlinkhq/html-get/compare/v1.4.5...v1.5.0) (2018-11-19)


### Features

* add cli ([aeff0a4](https://github.com/microlinkhq/html-get/commit/aeff0a4))
* ensure url is encoded ([8ae42b3](https://github.com/microlinkhq/html-get/commit/8ae42b3))



<a name="1.4.5"></a>
## [1.4.5](https://github.com/microlinkhq/html-get/compare/v1.4.4...v1.4.5) (2018-11-17)


### Bug Fixes

* ensure to decode HTML entities ([d47fd4e](https://github.com/microlinkhq/html-get/commit/d47fd4e))



<a name="1.4.4"></a>
## [1.4.4](https://github.com/microlinkhq/html-get/compare/v1.4.3...v1.4.4) (2018-11-17)



<a name="1.4.3"></a>
## [1.4.3](https://github.com/microlinkhq/html-get/compare/v1.4.2...v1.4.3) (2018-11-15)


### Bug Fixes

* **package:** update browserless to version 4.2.0 ([25085e4](https://github.com/microlinkhq/html-get/commit/25085e4))



<a name="1.4.2"></a>
## [1.4.2](https://github.com/microlinkhq/html-get/compare/v1.4.1...v1.4.2) (2018-10-30)


### Bug Fixes

* **package:** update got to version 9.3.0 ([39d8774](https://github.com/microlinkhq/html-get/commit/39d8774))



<a name="1.4.1"></a>
## 1.4.1 (2018-10-30)



<a name="1.4.0"></a>
# 1.4.0 (2018-10-24)



<a name="1.3.6"></a>
## 1.3.6 (2018-10-23)


### Bug Fixes

* remove youtube from auto domains ([5f20ed0](https://github.com/microlinkhq/html-get/commit/5f20ed0))



<a name="1.3.5"></a>
## 1.3.5 (2018-10-23)



<a name="1.3.4"></a>
## 1.3.4 (2018-10-23)



<a name="1.3.3"></a>
## 1.3.3 (2018-10-14)



<a name="1.3.2"></a>
## 1.3.2 (2018-10-09)



<a name="1.3.1"></a>
## 1.3.1 (2018-10-09)



<a name="1.3.0"></a>
# 1.3.0 (2018-09-25)



<a name="1.2.0"></a>
# 1.2.0 (2018-09-23)



<a name="1.1.3"></a>
## 1.1.3 (2018-09-23)



<a name="1.1.2"></a>
## 1.1.2 (2018-09-18)



<a name="1.1.1"></a>
## 1.1.1 (2018-09-16)



<a name="1.1.0"></a>
# 1.1.0 (2018-09-12)



<a name="1.0.11"></a>
## 1.0.11 (2018-09-10)


### Bug Fixes

* **package:** update got to version 9.2.0 ([183ec72](https://github.com/microlinkhq/html-get/commit/183ec72))



<a name="1.0.10"></a>
## 1.0.10 (2018-08-29)


### Bug Fixes

* **package:** update browserless to version 4.1.0 ([bb9b68c](https://github.com/microlinkhq/html-get/commit/bb9b68c))
* **package:** update got to version 9.1.0 ([065bd3d](https://github.com/microlinkhq/html-get/commit/065bd3d))



<a name="1.0.9"></a>
## 1.0.9 (2018-08-07)


### Bug Fixes

* **package:** update got to version 9.0.0 ([33e5d52](https://github.com/microlinkhq/html-get/commit/33e5d52))



<a name="1.0.8"></a>
## 1.0.8 (2018-07-23)



<a name="1.0.7"></a>
## 1.0.7 (2018-06-30)



<a name="1.0.6"></a>
## 1.0.6 (2018-06-29)



<a name="1.0.5"></a>
## 1.0.5 (2018-06-29)



<a name="1.0.4"></a>
## 1.0.4 (2018-06-29)



<a name="1.4.0"></a>
# 1.4.0 (2018-10-24)

* Add debug logs ([c419eed](https://github.com/microlinkhq/html-get/commit/c419eed))
* Add timeout for ping ([db1913f](https://github.com/microlinkhq/html-get/commit/db1913f))
* Add url resolution ([43fa92c](https://github.com/microlinkhq/html-get/commit/43fa92c))
* Adjust timeouts ([c5da87e](https://github.com/microlinkhq/html-get/commit/c5da87e))
* Release 1.3.7 ([d429c89](https://github.com/microlinkhq/html-get/commit/d429c89))
* Update scripts ([24b93f1](https://github.com/microlinkhq/html-get/commit/24b93f1))



<a name="1.3.7"></a>
## 1.3.7 (2018-10-24)

* Add debug logs ([c419eed](https://github.com/microlinkhq/html-get/commit/c419eed))
* Add timeout for ping ([db1913f](https://github.com/microlinkhq/html-get/commit/db1913f))
* Add url resolution ([43fa92c](https://github.com/microlinkhq/html-get/commit/43fa92c))
* Adjust timeouts ([c5da87e](https://github.com/microlinkhq/html-get/commit/c5da87e))



<a name="1.3.6"></a>
## 1.3.6 (2018-10-23)

* fix: remove youtube from auto domains ([5f20ed0](https://github.com/microlinkhq/html-get/commit/5f20ed0))



<a name="1.3.5"></a>
## 1.3.5 (2018-10-23)

* Migrate linter staged ([3b140f9](https://github.com/microlinkhq/html-get/commit/3b140f9))



<a name="1.3.4"></a>
## 1.3.4 (2018-10-23)

* Increment prerender time to 8s ([342f4ce](https://github.com/microlinkhq/html-get/commit/342f4ce))



<a name="1.3.3"></a>
## 1.3.3 (2018-10-14)

* Ensure always return domain ([07e4184](https://github.com/microlinkhq/html-get/commit/07e4184))



<a name="1.3.2"></a>
## 1.3.2 (2018-10-09)

* Remove Amazon ([99f4481](https://github.com/microlinkhq/html-get/commit/99f4481))



<a name="1.3.1"></a>
## 1.3.1 (2018-10-09)

* Add Amazon as fetch mode ([bebb03c](https://github.com/microlinkhq/html-get/commit/bebb03c))
* Update dependencies ([1bae7ef](https://github.com/microlinkhq/html-get/commit/1bae7ef))



<a name="1.3.0"></a>
# 1.3.0 (2018-09-25)

* Use timeout for  version ([2664d51](https://github.com/microlinkhq/html-get/commit/2664d51))



<a name="1.2.0"></a>
# 1.2.0 (2018-09-23)

* Sort domains based on ranking ([d905800](https://github.com/microlinkhq/html-get/commit/d905800))



<a name="1.1.3"></a>
## 1.1.3 (2018-09-23)

* Bind context ([ae0971b](https://github.com/microlinkhq/html-get/commit/ae0971b))



<a name="1.1.2"></a>
## 1.1.2 (2018-09-18)

* Resolve req properly under prerender timeout ([c63ebe9](https://github.com/microlinkhq/html-get/commit/c63ebe9))



<a name="1.1.1"></a>
## 1.1.1 (2018-09-16)

* Reflect fetch on prerender ([ea2d230](https://github.com/microlinkhq/html-get/commit/ea2d230))



<a name="1.1.0"></a>
# 1.1.0 (2018-09-12)

* Add hard timeout ([c0e39b3](https://github.com/microlinkhq/html-get/commit/c0e39b3))



<a name="1.0.11"></a>
## 1.0.11 (2018-09-10)

* Lock standard version ([1ce4e76](https://github.com/microlinkhq/html-get/commit/1ce4e76))
* Reflect fetch mode used on the output ([5d926fe](https://github.com/microlinkhq/html-get/commit/5d926fe))
* fix(package): update got to version 9.2.0 ([183ec72](https://github.com/microlinkhq/html-get/commit/183ec72))



<a name="1.0.10"></a>
## 1.0.10 (2018-08-29)

* fix(package): update browserless to version 4.1.0 ([bb9b68c](https://github.com/microlinkhq/html-get/commit/bb9b68c))
* fix(package): update got to version 9.1.0 ([065bd3d](https://github.com/microlinkhq/html-get/commit/065bd3d))



<a name="1.0.9"></a>
## 1.0.9 (2018-08-07)

* fix(package): update got to version 9.0.0 ([33e5d52](https://github.com/microlinkhq/html-get/commit/33e5d52))



<a name="1.0.8"></a>
## 1.0.8 (2018-07-23)

* Fix cancel fetch ([aff43a4](https://github.com/microlinkhq/html-get/commit/aff43a4))



<a name="1.0.7"></a>
## 1.0.7 (2018-06-30)

* Fix typo ([126a8d2](https://github.com/microlinkhq/html-get/commit/126a8d2))
* Update deps ([aa08a96](https://github.com/microlinkhq/html-get/commit/aa08a96))



<a name="1.0.6"></a>
## 1.0.6 (2018-06-29)

* Unify browserless instance ([40aae0e](https://github.com/microlinkhq/html-get/commit/40aae0e))



<a name="1.0.5"></a>
## 1.0.5 (2018-06-29)

* Rename ([a6240ec](https://github.com/microlinkhq/html-get/commit/a6240ec))



<a name="1.0.4"></a>
## 1.0.4 (2018-06-29)

* Lazy browserless initialization ([47f69da](https://github.com/microlinkhq/html-get/commit/47f69da))
* Update ([184ae17](https://github.com/microlinkhq/html-get/commit/184ae17))
* Update copy ([af3d011](https://github.com/microlinkhq/html-get/commit/af3d011))
* Update README.md ([df3799b](https://github.com/microlinkhq/html-get/commit/df3799b))
* docs(readme): add Greenkeeper badge ([b80cd1e](https://github.com/microlinkhq/html-get/commit/b80cd1e))



<a name="1.0.3"></a>
## 1.0.3 (2018-06-28)

* Expose create browserless ([7b487e5](https://github.com/microlinkhq/html-get/commit/7b487e5))



<a name="1.0.2"></a>
## 1.0.2 (2018-06-28)

* Add puppeteer as peer dependency ([48b0ec8](https://github.com/microlinkhq/html-get/commit/48b0ec8))
* Update README.md ([4425c3c](https://github.com/microlinkhq/html-get/commit/4425c3c))



<a name="1.0.1"></a>
## 1.0.1 (2018-06-26)

* Add default puppeteer config ([373f8c4](https://github.com/microlinkhq/html-get/commit/373f8c4))
* Update README.md ([7661915](https://github.com/microlinkhq/html-get/commit/7661915))
* Update README.md ([fd93e9a](https://github.com/microlinkhq/html-get/commit/fd93e9a))



<a name="1.0.0"></a>
# 1.0.0 (2018-06-26)

* First commit ([f60248e](https://github.com/microlinkhq/html-get/commit/f60248e))
* Rename ([800d199](https://github.com/microlinkhq/html-get/commit/800d199))
