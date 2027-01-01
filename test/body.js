'use strict'

const { EventEmitter } = require('events')
const { PassThrough } = require('stream')
const { setImmediate } = require('timers/promises')
const test = require('ava').default

const { recordHtmlBody, limitBody } = require('../src/body')

const TARGET_URL = 'https://example.com'

const createRequest = () => {
  const req = new EventEmitter()
  req.cancelled = false
  req.resolvesWith = () => true
  req.cancel = () => {
    req.cancelled = true
  }
  return req
}

const respond = (req, contentType = 'text/html; charset=utf-8') => {
  const res = new PassThrough()
  res.url = TARGET_URL
  res.statusCode = 200
  res.headers = { 'content-type': contentType }
  res.request = { options: { followRedirect: true, throwHttpErrors: true } }
  req.emit('response', res)
  return res
}

const readBytesThenFail = async (res, bytes, drainedAfterError) => {
  res.write(Buffer.from(bytes))
  await setImmediate()
  res.setEncoding('utf8')
  res.write(Buffer.from(drainedAfterError))
  await setImmediate()
}

test('recordHtmlBody keeps the bytes read before got fails and drops what it drains after', async t => {
  const req = createRequest()
  const readHtmlBody = recordHtmlBody(req)

  await readBytesThenFail(respond(req), '<p>read', ' drained</p>')

  t.is(readHtmlBody().toString(), '<p>read')
})

test('recordHtmlBody forgets an html response once a response that is not html follows it', async t => {
  const req = createRequest()
  const readHtmlBody = recordHtmlBody(req)

  await readBytesThenFail(respond(req), '<p>first', '')
  respond(req, 'text/plain')

  t.is(readHtmlBody(), undefined)
})

test('recordHtmlBody drops the bytes of the html response before the last one', async t => {
  const req = createRequest()
  const readHtmlBody = recordHtmlBody(req)

  await readBytesThenFail(respond(req), '<p>first', '')
  await readBytesThenFail(respond(req), '<p>last', '')

  t.is(readHtmlBody().toString(), '<p>last')
})

test('recordHtmlBody ignores bytes the response before the last one sends late', async t => {
  const req = createRequest()
  const readHtmlBody = recordHtmlBody(req)

  const first = respond(req)
  await readBytesThenFail(respond(req), '<p>last', '')
  first.write(Buffer.from('<p>late'))
  await setImmediate()

  t.is(readHtmlBody().toString(), '<p>last')
})

test('limitBody does not count what got drains after it fails', async t => {
  const req = createRequest()
  const limit = limitBody(req, TARGET_URL, { maxBodySize: 8 })

  await readBytesThenFail(respond(req), '<p>read', ' drained</p>')

  t.false(limit.reached)
  t.false(req.cancelled)
})

test('limitBody stops once the bytes read pass the limit', async t => {
  const req = createRequest()
  const limit = limitBody(req, TARGET_URL, { maxBodySize: 4 })

  await readBytesThenFail(respond(req), '<p>read', '')

  t.true(limit.reached)
  t.true(req.cancelled)
})
