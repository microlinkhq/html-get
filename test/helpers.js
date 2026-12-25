'use strict'

const { default: listen } = require('async-listen')
const browserless = require('@browserless/test')
const dateRegex = require('regex-iso-date')
const { createServer } = require('http')
const { connect } = require('net')
const test = require('ava').default
const pretty = require('pretty')
const path = require('path')
const fs = require('fs')

test.after.always(() => browserless.getBrowser().close())

const getBrowserContext = (...args) => browserless.getBrowserContext(...args)

const createHeaders = name => contentType => ({
  [name]: contentType
})

const closeServer = server => require('util').promisify(server.close.bind(server))()

const fixture = name => fs.readFileSync(path.join(__dirname, '/fixtures/', name))

const runServer = async (t, fn) => {
  const server = createServer(fn)
  const url = await listen(server, { host: '127.0.0.1', port: 0 })
  t.teardown(() => closeServer(server))
  return url
}

const runFixtureServer = async (t, fixturePath) =>
  runServer(t, (_, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(fixture(fixturePath))
  })

const isReachable = (host, port) =>
  new Promise(resolve => {
    const socket = connect({ host, port })
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })

const prettyHtml = html => pretty(html, { ocd: true }).replace(dateRegex(), '{DATE}')

module.exports = {
  createHeaders,
  getBrowserContext,
  isReachable,
  prettyHtml,
  runFixtureServer,
  runServer,
  test
}
