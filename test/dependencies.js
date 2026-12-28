'use strict'

const { builtinModules } = require('module')
const fs = require('fs')
const path = require('path')
const test = require('ava').default

const { dependencies, devDependencies } = require('../package.json')

const isBuiltin = spec => spec.startsWith('node:') || builtinModules.includes(spec)

const packageName = spec =>
  spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]

const sourceFiles = dir =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(full)
    return entry.name.endsWith('.js') ? [full] : []
  })

const requiresIn = source => {
  const names = new Set()
  for (const match of source.matchAll(/require\(\s*(['"])([^'"]+)\1\s*\)/g)) {
    const lineStart = source.lastIndexOf('\n', match.index) + 1
    const line = source.slice(lineStart).split('\n')[0]
    if (/^\s*['"]/.test(line)) continue
    const spec = match[2]
    if (spec.startsWith('.') || isBuiltin(spec)) continue
    names.add(packageName(spec))
  }
  return [...names].sort()
}

const requiredPackages = () => {
  const names = new Set()
  for (const file of sourceFiles(path.join(__dirname, '../src'))) {
    for (const name of requiresIn(fs.readFileSync(file, 'utf8'))) names.add(name)
  }
  return [...names].sort()
}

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

test('every package the source requires is a direct dependency', t => {
  const required = requiredPackages()
  t.true(required.includes('parse5'))
  t.true(required.includes('parse5-htmlparser2-tree-adapter'))
  t.deepEqual(
    required.filter(name => !dependencies[name]),
    []
  )
})

test('a require split across lines is still a dependency', t => {
  t.deepEqual(requiresIn("require(\n  'parse5'\n)"), ['parse5'])
})
