'use strict'

const { createServer } = require('net')
const { promisify } = require('util')
const { once } = require('events')
const path = require('path')

const { runServer, test } = require('./helpers')

const execFile = promisify(require('child_process').execFile)

const SRC = path.resolve(__dirname, '../src')

const fetchLog = async (url, gotOpts = '') => {
  const script = `require(${JSON.stringify(SRC)})(${JSON.stringify(url)}, {
    prerender: false,
    gotOpts: { retry: { limit: 0 }, timeout: 500, ${gotOpts} }
  })`
  const { stderr } = await execFile(process.execPath, ['-e', script], {
    env: { ...process.env, DEBUG: 'html-get*' }
  })
  return stderr
}

const closedPort = async () => {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  await new Promise(resolve => server.close(resolve))
  return port
}

test('a refused connect logs its code', async t => {
  const log = await fetchLog(`http://127.0.0.1:${await closedPort()}/`)
  t.regex(log, /fetch:error .*code=ECONNREFUSED/)
})

test('a refused connect to every address of a host logs its code', async t => {
  const everyFamily = `lookup: (hostname, options, callback) => callback(null, [
    { address: '127.0.0.1', family: 4 },
    { address: '::1', family: 6 }
  ])`
  const log = await fetchLog(`http://dual.test:${await closedPort()}/`, everyFamily)
  t.regex(log, /fetch:error .*code=ECONNREFUSED message=RequestError/)
})

test('a server that never answers logs a timeout code', async t => {
  const url = await runServer(t, () => {})

  const log = await fetchLog(url.href)
  t.regex(log, /fetch:error .*code=ETIMEDOUT/)
})
