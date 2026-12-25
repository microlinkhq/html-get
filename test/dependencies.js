'use strict'

const fs = require('fs')
const path = require('path')
const test = require('ava').default

const { dependencies, devDependencies } = require('../package.json')

const HELPERS = '@metascraper/helpers'

const installedDir = name => fs.realpathSync(path.join(__dirname, '../node_modules', name))

const dependsOnHelpers = name =>
  Boolean(require(path.join(installedDir(name), 'package.json')).dependencies?.[HELPERS])

const helpersMajorFrom = dir =>
  require(require.resolve(`${HELPERS}/package.json`, { paths: [dir] })).version.split('.')[0]

test(`direct dependencies share one major of ${HELPERS}`, t => {
  const ownMajor = helpersMajorFrom(__dirname)
  const consumers = Object.keys({ ...dependencies, ...devDependencies }).filter(dependsOnHelpers)

  t.true(consumers.includes('html-urls'))

  for (const name of consumers) {
    t.is(helpersMajorFrom(installedDir(name)), ownMajor, name)
  }
})
