'use strict'

const path = require('path')
const fs = require('fs')
const os = require('os')

const { runServer, test } = require('./helpers')

const OUTPUT_DELAY_SECONDS = 0.3
const LATE_TEXT = 'written after the converter exited'

const exitsBeforeItsOutput = output => `#!/bin/sh
(sleep ${OUTPUT_DELAY_SECONDS}; echo '${output}') &
exit 0
`

const fakeMutool = exitsBeforeItsOutput(`<div id="page1"><p>${LATE_TEXT}</p></div>`)

const fakePandoc = `#!/bin/sh
if [ "$2" = "--list-input-formats" ]; then
  echo docx
  exit 0
fi
if [ "$2" = "--version" ]; then
  echo "pandoc 3.6"
  exit 0
fi
${exitsBeforeItsOutput(`<html><body><p>${LATE_TEXT}</p></body></html>`).replace('#!/bin/sh\n', '')}`

const withFakeConverter = async (name, script, fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'html-get-converter-output-'))
  fs.writeFileSync(path.join(dir, name), script, { mode: 0o755 })
  const originalPath = process.env.PATH
  process.env.PATH = `${dir}${path.delimiter}${originalPath}`
  const entry = require.resolve('..')
  delete require.cache[entry]
  try {
    await fn(require('..'))
  } finally {
    process.env.PATH = originalPath
    delete require.cache[entry]
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const serve = (t, contentType, body) =>
  runServer(t, (_, res) => {
    res.setHeader('content-type', contentType)
    res.end(body)
  })

test.serial('mutool output written after the process exits is kept', async t => {
  const url = await serve(t, 'application/pdf', '%PDF-1.4\n%%EOF\n')
  await withFakeConverter('mutool', fakeMutool, async getHTML => {
    const { html } = await getHTML(`${url}doc.pdf`, { prerender: false })
    t.true(html.includes(LATE_TEXT))
  })
})

test.serial('pandoc output written after the process exits is kept', async t => {
  const url = await serve(
    t,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'PK fake docx'
  )
  await withFakeConverter('pandoc', fakePandoc, async getHTML => {
    const { html } = await getHTML(`${url}doc.docx`, { prerender: false })
    t.true(html.includes(LATE_TEXT))
  })
})
