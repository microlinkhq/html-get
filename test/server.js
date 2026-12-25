'use strict'

const { randomUUID } = require('crypto')

const { getContentType, runServer, test } = require('./helpers')

test('the test server listens on the IPv4 loopback only', async t => {
  const marker = `text/plain; id=${randomUUID()}`
  const { port } = await runServer(t, (_, res) => {
    res.setHeader('content-type', marker)
    res.end()
  })

  t.is(await getContentType('127.0.0.1', port), marker)
  t.not(await getContentType('::1', port), marker)
})
