'use strict'

const { isReachable, runServer, test } = require('./helpers')

test('the test server listens on the IPv4 loopback only', async t => {
  const { port } = await runServer(t, (_, res) => res.end())

  t.true(await isReachable('127.0.0.1', port))
  t.false(await isReachable('::1', port))
})
