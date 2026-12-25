'use strict'

const { randomUUID } = require('crypto')
const { createServer } = require('net')
const { once } = require('events')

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

test('the probe gives up on a listener that never answers', async t => {
  const sockets = []
  const server = createServer(socket => sockets.push(socket)).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.teardown(() => {
    sockets.forEach(socket => socket.destroy())
    server.close()
  })

  t.is(await getContentType('127.0.0.1', server.address().port), undefined)
})
