'use strict'

const path = require('path')
const fs = require('fs')
const os = require('os')
const { promisify } = require('util')
const { gzipSync } = require('zlib')
const execFile = promisify(require('child_process').execFile)

const { runServer, test } = require('./helpers')
const getHTML = require('..')

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const SAMPLE_XLSX = path.join(__dirname, 'fixtures', 'office', 'sample.xlsx')
const SAMPLE_PDF = path.join(os.tmpdir(), 'html-get-convert-limits.pdf')
const FETCH_TIMEOUT = 5000
const SERVER_DELAY = 300
const KILL_TIMEOUT = 50

const pandoc = getHTML.defaultPandoc()
const mutool = getHTML.defaultMutool()
const withPandoc = pandoc ? test : test.skip
const withMutool = mutool ? test : test.skip

const serve = (t, contentType, body, delay = 0) =>
  runServer(t, (_, res) =>
    setTimeout(() => {
      res.setHeader('content-type', contentType)
      res.setHeader('content-length', String(body.length))
      res.end(body)
    }, delay)
  )

const serveXlsx = async (t, delay) =>
  `${await serve(t, XLSX, fs.readFileSync(SAMPLE_XLSX), delay)}sheet.xlsx`

const servePdf = async t =>
  String(await serve(t, 'application/pdf', Buffer.from('%PDF-1.4 convert-limits-fixture')))

test.before(() => fs.writeFileSync(SAMPLE_PDF, '%PDF-1.4 convert-limits-fixture'))

const openSignal = () => new AbortController().signal

const abortedSignal = () => {
  const controller = new AbortController()
  controller.abort()
  return controller.signal
}

const stalledInput = async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'html-get-convert-limits-'))
  const fifo = path.join(dir, 'input.fifo')
  await execFile('mkfifo', [fifo])
  const writer = fs.openSync(fifo, fs.constants.O_RDWR)
  t.teardown(() => {
    fs.closeSync(writer)
    fs.rmSync(dir, { recursive: true, force: true })
  })
  return fifo
}

withPandoc('pandoc is killed when its timeout passes', async t => {
  const error = await t.throwsAsync(
    pandoc('html', await stalledInput(t), { signal: openSignal(), timeout: KILL_TIMEOUT })
  )
  t.is(error.signalCode, 'SIGKILL')
})

withPandoc('pandoc is killed when its signal aborts', async t => {
  const error = await t.throwsAsync(
    pandoc('xlsx', SAMPLE_XLSX, { signal: abortedSignal(), timeout: FETCH_TIMEOUT })
  )
  t.is(error.name, 'AbortError')
})

const isAlive = pid => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    if (error.code === 'ESRCH') return false
    throw error
  }
}

const pidReading = file =>
  execFile('pgrep', ['-f', file]).then(
    ({ stdout }) => Number(stdout.split('\n')[0]),
    () => undefined
  )

const waitFor = async (read, attempts = 50) => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const value = await read()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

withPandoc('a running pandoc is killed when its signal aborts', async t => {
  const fifo = await stalledInput(t)
  const controller = new AbortController()
  const running = pandoc('html', fifo, { signal: controller.signal, timeout: FETCH_TIMEOUT })
  running.catch(() => {})
  const pid = await waitFor(() => pidReading(fifo))
  t.true(Number.isInteger(pid) && pid > 0)
  t.true(isAlive(pid))
  controller.abort()
  const error = await t.throwsAsync(running)
  t.is(error.name, 'AbortError')
  t.true(await waitFor(() => !isAlive(pid)))
})

withMutool('mutool is killed when its signal aborts', async t => {
  const error = await t.throwsAsync(
    mutool(SAMPLE_PDF, { signal: abortedSignal(), timeout: FETCH_TIMEOUT })
  )
  t.is(error.name, 'AbortError')
})

test('pandoc gets an open signal and what is left of the fetch timeout', async t => {
  let received
  await getHTML(await serveXlsx(t, SERVER_DELAY), {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT },
    pandoc: async (format, filepath, opts) => {
      received = opts
      return '<table></table>'
    }
  })
  t.false(received.signal.aborted)
  t.true(received.timeout > 0)
  t.true(received.timeout <= FETCH_TIMEOUT - SERVER_DELAY)
})

test('mutool gets an open signal and what is left of the fetch timeout', async t => {
  let received
  await getHTML(await servePdf(t), {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT },
    mutool: async (args, opts) => {
      received = opts
      return { stdout: '<p>converted</p>' }
    }
  })
  t.false(received.signal.aborted)
  t.true(received.timeout > 0)
  t.true(received.timeout <= FETCH_TIMEOUT)
})

test('a pdf over the size threshold gets the output arguments and the time left', async t => {
  let received
  const body = Buffer.alloc(getHTML.PDF_SIZE_TRESHOLD + 1)
  body.write('%PDF-1.4 ')
  await getHTML(String(await serve(t, 'application/pdf', body)), {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT },
    mutool: async (args, opts) => {
      received = { args, opts }
    }
  })
  t.true(received.args.includes('-o '))
  t.false(received.opts.signal.aborted)
  t.true(received.opts.timeout > 0)
  t.true(received.opts.timeout <= FETCH_TIMEOUT)
})

test('a compressed pdf is measured against the size threshold once decoded', async t => {
  let received
  const body = Buffer.alloc(getHTML.PDF_SIZE_TRESHOLD + 1)
  body.write('%PDF-1.4 ')
  const compressed = gzipSync(body)
  const url = await runServer(t, (_, res) => {
    res.writeHead(200, {
      'content-type': 'application/pdf',
      'content-encoding': 'gzip',
      'content-length': compressed.length
    })
    res.end(compressed)
  })

  await getHTML(String(url), {
    prerender: false,
    mutool: async args => {
      received = args
    }
  })

  t.true(received.includes('-o '))
})

test('canceling getHTML aborts a conversion in progress', async t => {
  let converting
  const started = new Promise(resolve => {
    converting = resolve
  })
  const promise = getHTML(await serveXlsx(t), {
    prerender: false,
    pandoc: (format, filepath, { signal }) => {
      converting(signal)
      return new Promise(() => {})
    }
  })
  promise.catch(() => {})
  const signal = await started
  t.false(signal.aborted)
  promise.cancel()
  t.true(signal.aborted)
})

test('a fetch timeout that is not a number leaves the conversion unbounded', async t => {
  let received
  await getHTML(await serveXlsx(t), {
    prerender: false,
    gotOpts: { timeout: { request: FETCH_TIMEOUT } },
    pandoc: async (format, filepath, opts) => {
      received = opts
      return '<table></table>'
    }
  })
  t.is(received.timeout, undefined)
})

test('a fractional fetch timeout still hands an integer timeout to the converter', async t => {
  let received
  await getHTML(await serveXlsx(t), {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT + 0.5 },
    pandoc: async (format, filepath, opts) => {
      received = opts
      return '<table></table>'
    }
  })
  t.true(Number.isInteger(received.timeout))
})

test.serial('a conversion that starts after the deadline gets a 1ms timeout', async t => {
  const start = Date.now()
  let jump = false
  const realNow = Date.now
  Date.now = () => (jump ? start + 120000 : start)
  t.teardown(() => {
    Date.now = realNow
  })
  let received
  const url = await runServer(t, (_, res) => {
    jump = true
    const body = fs.readFileSync(SAMPLE_XLSX)
    res.setHeader('content-type', XLSX)
    res.setHeader('content-length', String(body.length))
    res.end(body)
  })
  await getHTML(`${url}sheet.xlsx`, {
    prerender: false,
    gotOpts: { timeout: FETCH_TIMEOUT },
    pandoc: async (format, filepath, opts) => {
      received = opts
      return '<table></table>'
    }
  })
  t.is(received.timeout, 1)
})

const encodedAfter = async (t, { cancel }) => {
  let encoded = false
  let converting
  const started = new Promise(resolve => {
    converting = resolve
  })
  const promise = getHTML.getContent(await serveXlsx(t), 'fetch', {
    getTemporalFile: (input, ext) => ({
      path: path.join(os.tmpdir(), `html-get-convert-limits.${ext}`)
    }),
    toEncode: () => {
      encoded = true
      return ''
    },
    pandoc: (format, filepath, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')))
        converting()
        if (!cancel) reject(new Error('conversion failed'))
      })
  })
  promise.catch(() => {})
  await started
  if (cancel) promise.cancel()
  await new Promise(resolve => setTimeout(resolve, 50))
  return encoded
}

test('a failed conversion falls back to the raw file', async t => {
  t.true(await encodedAfter(t, { cancel: false }))
})

test('a canceled conversion does not fall back to the raw file', async t => {
  t.false(await encodedAfter(t, { cancel: true }))
})

const DOCUMENT_TIMEOUT = 60000
const SLOW_CONVERSION = 400
const SHORT_FETCH_TIMEOUT = 200

const timeoutOf = async (url, runner, opts) => {
  let received
  await getHTML(url, {
    prerender: false,
    ...opts,
    ...runner(received$ => {
      received = received$
    })
  })
  return received.timeout
}

const mutoolRunner = record => ({
  mutool: async (args, opts) => {
    record(opts)
    return { stdout: '<p>converted</p>' }
  }
})

const pandocRunner = record => ({
  pandoc: async (format, filepath, opts) => {
    record(opts)
    return '<table></table>'
  }
})

test('a pdf gets the document timeout when it is longer than the fetch timeout', async t => {
  const timeout = await timeoutOf(await servePdf(t), mutoolRunner, {
    gotOpts: { timeout: FETCH_TIMEOUT },
    documentTimeout: DOCUMENT_TIMEOUT
  })
  t.true(timeout > FETCH_TIMEOUT)
  t.true(timeout <= DOCUMENT_TIMEOUT)
})

test('an office document gets the document timeout when it is longer than the fetch timeout', async t => {
  const timeout = await timeoutOf(await serveXlsx(t, SERVER_DELAY), pandocRunner, {
    gotOpts: { timeout: FETCH_TIMEOUT },
    documentTimeout: DOCUMENT_TIMEOUT
  })
  t.true(timeout > FETCH_TIMEOUT)
  t.true(timeout <= DOCUMENT_TIMEOUT - SERVER_DELAY)
})

test('a document timeout shorter than the fetch timeout keeps the fetch timeout', async t => {
  const timeout = await timeoutOf(await servePdf(t), mutoolRunner, {
    gotOpts: { timeout: FETCH_TIMEOUT },
    documentTimeout: FETCH_TIMEOUT / 10
  })
  t.true(timeout > FETCH_TIMEOUT / 10)
  t.true(timeout <= FETCH_TIMEOUT)
})

test('a document timeout leaves an unbounded fetch timeout unbounded', async t => {
  const timeout = await timeoutOf(await servePdf(t), mutoolRunner, {
    gotOpts: { timeout: { request: FETCH_TIMEOUT } },
    documentTimeout: DOCUMENT_TIMEOUT
  })
  t.is(timeout, undefined)
})

test('a non-finite document timeout keeps the fetch timeout', async t => {
  const timeout = await timeoutOf(await servePdf(t), mutoolRunner, {
    gotOpts: { timeout: FETCH_TIMEOUT },
    documentTimeout: Infinity
  })
  t.true(timeout > 0)
  t.true(timeout <= FETCH_TIMEOUT)
})

test('a document timeout does not lengthen the download', async t => {
  let converted = false
  const started = Date.now()
  const { html } = await getHTML(
    String(
      await serve(
        t,
        'application/pdf',
        Buffer.from('%PDF-1.4 convert-limits-fixture'),
        SHORT_FETCH_TIMEOUT + 300
      )
    ),
    {
      prerender: false,
      gotOpts: { timeout: SHORT_FETCH_TIMEOUT, retry: { limit: 0 } },
      documentTimeout: DOCUMENT_TIMEOUT,
      mutool: async () => {
        converted = true
        return { stdout: '<p>converted</p>' }
      }
    }
  )
  t.false(converted)
  t.false(html.includes('converted'))
  t.true(Date.now() - started < SHORT_FETCH_TIMEOUT + 2000)
})

const convertsWithin = (url, opts) =>
  getHTML(url, {
    prerender: false,
    gotOpts: { timeout: SHORT_FETCH_TIMEOUT },
    ...opts,
    mutool: (args, { timeout }) =>
      new Promise((resolve, reject) => {
        const timers = {}
        timers.done = setTimeout(() => {
          clearTimeout(timers.kill)
          resolve({ stdout: '<p>converted</p>' })
        }, SLOW_CONVERSION)
        timers.kill = setTimeout(() => {
          clearTimeout(timers.done)
          reject(new Error('killed at the deadline'))
        }, timeout)
      })
  })

test('a conversion slower than the fetch timeout finishes within the document timeout', async t => {
  const { html } = await convertsWithin(await servePdf(t), { documentTimeout: DOCUMENT_TIMEOUT })
  t.true(html.includes('converted'))
})

test('without a document timeout a conversion slower than the fetch timeout is cut', async t => {
  const { html } = await convertsWithin(await servePdf(t))
  t.false(html.includes('converted'))
})
