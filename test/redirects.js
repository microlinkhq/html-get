'use strict'

const { getBrowserContext, runServer, test } = require('./helpers')

const getHTML = require('..')

;[true, false].forEach(prerender => {
  const mode = prerender ? 'prerender' : 'fetch'

  test(`${mode} » collect redirects`, async t => {
    const targetUrl =
      'https://test-redirect-drab.vercel.app/?url=https%3A%2F%2Ftest-redirect-drab.vercel.app%3Furl%3Dhttps%253A%252F%252Ftest-redirect-drab.vercel.app%252F%253Furl%253Dhttps%253A%252F%252Fexample.com'

    const { redirects } = await getHTML(targetUrl, {
      prerender,
      getBrowserless: () => getBrowserContext(t)
    })

    t.deepEqual(redirects, [
      {
        statusCode: 302,
        url: 'https://test-redirect-drab.vercel.app/?url=https%3A%2F%2Ftest-redirect-drab.vercel.app%3Furl%3Dhttps%253A%252F%252Ftest-redirect-drab.vercel.app%252F%253Furl%253Dhttps%253A%252F%252Fexample.com'
      },
      {
        statusCode: 302,
        url: 'https://test-redirect-drab.vercel.app/?url=https%3A%2F%2Ftest-redirect-drab.vercel.app%2F%3Furl%3Dhttps%3A%2F%2Fexample.com'
      },
      {
        statusCode: 302,
        url: 'https://test-redirect-drab.vercel.app/?url=https://example.com'
      }
    ])
  })
})

test('fetch » a redirect whose target never answers keeps the url and headers it reached', async t => {
  const server = await runServer(t, (req, res) => {
    if (req.url === '/page') return res.destroy()
    res.writeHead(302, { location: req.url === '/short' ? '/landed' : '/page', 'x-hop': req.url })
    res.end()
  })
  const { url, headers, statusCode, redirects } = await getHTML(String(new URL('/short', server)), {
    prerender: false,
    gotOpts: { retry: { limit: 0 } }
  })
  t.is(statusCode, undefined)
  t.is(new URL(url).pathname, '/landed')
  t.is(headers['x-hop'], '/landed')
  t.is(redirects.length, 2)
})

test('fetch » a refused redirect keeps its status', async t => {
  const server = await runServer(t, (_, res) => {
    res.writeHead(302, { location: '/refused' })
    res.end()
  })
  const { statusCode } = await getHTML(String(server), {
    prerender: false,
    gotOpts: {
      hooks: {
        beforeRedirect: [
          () => {
            throw new Error('refused')
          }
        ]
      }
    }
  })
  t.is(statusCode, 302)
})
