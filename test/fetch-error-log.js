'use strict'

const { promisify } = require('util')
const path = require('path')

const { runServer, test } = require('./helpers')

const execFile = promisify(require('child_process').execFile)

const SRC = path.resolve(__dirname, '../src')
const REFUSED_PORT = 1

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

test('a refused connect logs its code', async t => {
  const log = await fetchLog(`http://127.0.0.1:${REFUSED_PORT}/`)
  t.regex(log, /fetch:error .*code=ECONNREFUSED/)
  t.notRegex(log, /errors=/)
})

test('a refused connect to every address of a host logs each attempt', async t => {
  const everyFamily = `dnsLookup: (hostname, options, callback) => callback(null, [
    { address: '127.0.0.1', family: 4 },
    { address: '::1', family: 6 }
  ])`
  const log = await fetchLog(`http://dual.test:${REFUSED_PORT}/`, everyFamily)
  t.regex(
    log,
    /fetch:error .*code=ECONNREFUSED errors="ECONNREFUSED 127\.0\.0\.1,E[A-Z]+ ::1" message=RequestError/
  )
})

test('an empty AggregateError omits errors from the log', async t => {
  const emptyAggregate = `dnsLookup: (hostname, options, callback) =>
    callback(new AggregateError([], 'empty'))`
  const log = await fetchLog('http://empty.test/', emptyAggregate)
  t.regex(log, /fetch:error .*message=empty/)
  t.notRegex(log, /errors=/)
})

test('AggregateError attempts without code or address format without undefined or throwing', async t => {
  const mixedAttempts = `dnsLookup: (hostname, options, callback) =>
    callback(new AggregateError([
      null,
      Object.assign(new Error('connect timed out'), { code: 'ETIMEDOUT' }),
      { address: '127.0.0.1' },
      new Error('tls failed')
    ], 'mixed'))`
  const log = await fetchLog('http://mixed.test/', mixedAttempts)
  t.regex(log, /fetch:error .*errors="ETIMEDOUT,127\.0\.0\.1,tls failed" message=mixed/)
})

test('a server that never answers logs a timeout code', async t => {
  const url = await runServer(t, () => {})

  const log = await fetchLog(url.href)
  t.regex(log, /fetch:error .*code=ETIMEDOUT/)
})
