'use strict'

const workerThreads = require('node:worker_threads')
const { once } = require('node:events')

const { Worker } = workerThreads
const workers = []
let onWorker = () => {}

workerThreads.Worker = class extends Worker {
  constructor (...args) {
    super(...args)
    this.answers = 0
    this.on('message', () => this.answers++)
    this.exited = once(this, 'exit')
    workers.push(this)
    onWorker(this)
  }
}

const getHTML = require('../..')
const { extractPdf, extractPdfSafe, pdfToHtml } = getHTML
const { runServer, test } = require('../helpers')
const { createPdf } = require('./helpers')

const URL = 'https://example.com/paper.pdf'
const PAPER = createPdf([{ text: 'Attention Is All You Need', size: 18 }])
const PADDING = 16

const locked = Buffer.from(
  PAPER.toString('latin1').replace(
    '/Info 6 0 R',
    `/Info 6 0 R /ID [<00> <00>] /Encrypt << /Filter /Standard /V 1 /R 2 /P -4 /O <${'00'.repeat(
      32
    )}> /U <${'00'.repeat(32)}> >>`
  ),
  'latin1'
)

test.afterEach(() => {
  onWorker = () => {}
})

test.serial('a pdf is parsed in a thread of its own, never in the thread that asks', async t => {
  workers.length = 0
  const { title } = await extractPdf({ url: URL, pdf: PAPER })

  t.is(title, 'Attention Is All You Need')
  t.is(workers.length, 1)
  await workers[0].exited
  t.deepEqual(
    Object.keys(require.cache).filter(file => /unpdf|pdf\/document\.js/.test(file)),
    []
  )
})

test.serial('the bytes of the caller are intact after a read', async t => {
  const padded = Buffer.concat([Buffer.alloc(PADDING), PAPER, Buffer.alloc(PADDING)])
  const { buffer } = Uint8Array.from(padded)
  const view = new Uint8Array(buffer, PADDING, PAPER.length)

  t.is((await extractPdf({ url: URL, pdf: view })).title, 'Attention Is All You Need')
  t.deepEqual(Buffer.from(buffer), padded)
})

test.serial('a url object is accepted', async t => {
  const { title, logo } = await extractPdf({ url: new globalThis.URL(URL), pdf: PAPER })

  t.is(title, 'Attention Is All You Need')
  t.is(logo, `https://www.google.com/s2/favicons?domain_url=${encodeURIComponent(URL)}&sz=128`)
})

test.serial('without a url there is no favicon', async t => {
  const pdf = createPdf([
    { text: 'arXiv:1706.03762v7', size: 10 },
    { text: 'Attention Is All You Need', size: 18 },
    { text: 'Proceedings of Testing', size: 10 }
  ])
  const { publisher, logo } = await extractPdf({ pdf })

  t.is(publisher, 'Proceedings of Testing')
  t.is(logo, null)
})

test.serial('maxPages limits the pages the thread reads', async t => {
  t.is((await extractPdf({ url: URL, pdf: PAPER, maxPages: 1 })).title, 'Attention Is All You Need')
  t.is((await extractPdf({ url: URL, pdf: PAPER, maxPages: 0 })).title, null)
})

test.serial('a broken pdf rejects with the error of the parser', async t => {
  await t.throwsAsync(extractPdf({ url: URL, pdf: Buffer.from('%PDF-1.4 broken') }), {
    name: 'InvalidPDFException',
    message: 'Invalid PDF structure.'
  })
})

test.serial('a locked pdf rejects with the code of the parser', async t => {
  await t.throwsAsync(extractPdf({ url: URL, pdf: locked }), {
    name: 'PasswordException',
    code: 1
  })
})

test.serial('aborting the signal ends the thread before it answers', async t => {
  const controller = new AbortController()
  onWorker = () => setImmediate(() => controller.abort())
  workers.length = 0

  await t.throwsAsync(extractPdf({ url: URL, pdf: PAPER, signal: controller.signal }), {
    name: 'AbortError'
  })
  await workers[0].exited
  t.is(workers[0].answers, 0)
})

test.serial('a signal aborted before the read starts no thread', async t => {
  const signal = AbortSignal.abort()
  workers.length = 0

  await t.throwsAsync(extractPdf({ url: URL, pdf: PAPER, signal }), { name: 'AbortError' })
  t.is(await extractPdfSafe(PAPER, URL, { signal }), undefined)
  t.false((await pdfToHtml(PAPER, URL, { signal })).includes('Attention'))
  t.is(workers.length, 0)
})

test.serial('canceling getHTML ends the thread before it answers', async t => {
  const url = await runServer(t, (_, res) => {
    res.setHeader('content-type', 'application/pdf')
    res.end(PAPER)
  })
  workers.length = 0
  const created = new Promise(resolve => {
    onWorker = resolve
  })
  const promise = getHTML(`${url}paper.pdf`, { prerender: false, mutool: false })
  promise.catch(() => {})
  const worker = await created
  promise.cancel()

  await worker.exited
  t.is(worker.answers, 0)
})

test.serial('a thread that ends without an answer rejects', async t => {
  onWorker = worker => worker.terminate()
  await t.throwsAsync(extractPdf({ url: URL, pdf: PAPER }), {
    message: /exited with code \d+ before it answered/
  })
})
