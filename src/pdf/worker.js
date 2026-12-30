'use strict'

const { parentPort, workerData } = require('node:worker_threads')

const { readDocument } = require('./document')
const { getMedia } = require('./media')

const read = async ({ pdf, maxPages, url }) => {
  try {
    const { images, ...document } = await readDocument(pdf, { maxPages })
    return { document: { ...document, media: getMedia(images, { url }) } }
  } catch ({ name, message, code }) {
    return { error: { name, message, code } }
  }
}

read(workerData).then(answer => parentPort.postMessage(answer))
