'use strict'

const { Worker } = require('node:worker_threads')
const { once } = require('node:events')
const path = require('node:path')

const WORKER_PATH = path.join(__dirname, 'worker.js')

const exitBeforeAnswer = async worker => {
  const [exitCode] = await once(worker, 'exit')
  throw new Error(`The PDF worker exited with code ${exitCode} before it answered`)
}

const readInWorker = async (bytes, { maxPages, signal, url }) => {
  signal?.throwIfAborted()
  const pdf = bytes.slice()
  const worker = new Worker(WORKER_PATH, {
    workerData: { pdf, maxPages, url: url && String(url) },
    transferList: [pdf.buffer]
  })
  try {
    const [{ document, error }] = await Promise.race([
      once(worker, 'message', { signal }),
      exitBeforeAnswer(worker)
    ])
    if (error) throw Object.assign(new Error(), error)
    return document
  } finally {
    worker.terminate()
  }
}

module.exports = { readInWorker }
