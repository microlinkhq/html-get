'use strict'

const { readFile } = require('fs/promises')
const { resolve } = require('path')
const test = require('ava').default

const { loadFixtures } = require('./helpers')
const { scrapePdf } = require('./scrape')

const FIXTURES = resolve(__dirname, 'fixtures')

const summarize = metadata => {
  const compact = value =>
    typeof value === 'string' && value.startsWith('data:')
      ? `${value.slice(0, 21)}…${value.length}`
      : value
  return {
    ...metadata,
    image: compact(metadata.image),
    logo: compact(metadata.logo)
  }
}

for (const { url, filePath, ready } of loadFixtures(FIXTURES)) {
  const run = ready ? test : test.skip

  run(url, async t => {
    const pdf = await readFile(filePath)
    t.snapshot(summarize(await scrapePdf(pdf, url)))
  })
}
