import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = 'dist-pages/'
const files = readdirSync(root, { recursive: true, withFileTypes: true })
const paths = new Set()
for (const item of files) {
  if (item.isDirectory()) continue
  const path = relative(root, join(item.parentPath, item.name)).replaceAll('\\', '/')
  assert.ok(item.isFile(), 'Unexpected link: ' + path)
  assert.match(
    path,
    /^(?:assets\/[\w.-]+\.(?:js|css|ttf|woff2?)|wangdao\/(?:index\.json|[0-3]-\d+\.\d+\/[qe]\d+(?:-answer)?\.webp)|bank\/(?:LICENSE\.txt|index\.json|\d{4}\/(?:s?\d+|shared)\.webp)|(?:logo|mountains|avatar)\.svg|(?:apple-touch-icon|icon-192|icon-512|maskable)\.png|manifest\.webmanifest|(?:index|update)\.html|sw\.js)$/
  )
  paths.add(path)
}
for (const file of ['index.html', 'manifest.webmanifest', 'sw.js', 'bank/LICENSE.txt', 'bank/index.json']) {
  assert.ok(paths.has(file), file)
}
const index = readFileSync(root + 'index.html', 'utf8')
const worker = readFileSync(root + 'sw.js', 'utf8')
assert.equal(readFileSync(root + 'update.html', 'utf8'), index)
assert.doesNotMatch(worker, /update\.html/)
const build = index.match(/name="stack408-build" content="([0-9a-f]{12})"/)?.[1]
assert.ok(build && worker.includes(build), 'Offline worker and entry point must agree on the build')
const bank = JSON.parse(readFileSync(root + 'bank/index.json', 'utf8'))
assert.equal(Object.values(bank).flat().length, 846)
for (const [year, questions] of Object.entries(bank)) {
  for (const q of questions) {
    assert.ok(paths.has('bank/' + year + '/' + q.number + '.webp'))
    if (+year <= 2023 || q.number > 40) assert.ok(paths.has('bank/' + year + '/s' + q.number + '.webp'))
  }
}
const units = JSON.parse(readFileSync(root + 'wangdao/index.json', 'utf8'))
assert.equal(units.length, 101)
const expected = new Set(['wangdao/index.json'])
for (const unit of units) {
  assert.match(unit.id, /^[0-3]-\d+\.\d+$/)
  for (const question of unit.questions) {
    assert.match(question.ref, /^[eq]\d+$/)
    const prefix = 'wangdao/' + unit.id + '/' + question.ref
    expected.add(prefix + '.webp')
    expected.add(prefix + '-answer.webp')
  }
}
assert.equal(expected.size, 1 + 2 * 2092)
assert.deepEqual(new Set([...paths].filter(path => path.startsWith('wangdao/'))), expected)
assert.ok(worker.includes('"wangdao/index.json"'), 'Book index must work offline')
assert.doesNotMatch(worker, /\.stack408|"(?:bank|wangdao)\/[^"]+\.webp"/)
console.log('Verified static Pages build, ' + paths.size + ' public files, 846 exam and 2092 book questions')
