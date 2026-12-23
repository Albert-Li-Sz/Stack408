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
    /^(?:math\/[123]-\d{4}(?:-I{1,3}|-IV|-V)?\/(?:[1-9]|1\d|2[0-4])(?:-answer)?\.webp|assets\/[\w.-]+\.(?:js|css|ttf|woff2?)|politics\/(?:questions\.json|\d{4}-q\d{1,2}-original\.png)|english\/(?:(?:index|reader)\.json|[12]-\d{4}\/(?:[1-9]|1[0-4])\.webp)|mock\/(?:index\.json|202[567]-[1-8]\/(?:[1-9]|[1-3]\d|4[0-7])(?:-answer)?\.webp)|wangdao\/(?:index\.json|[0-3]-\d+\.\d+\/[qe]\d+(?:-answer)?\.webp)|bank\/(?:LICENSE\.txt|index\.json|\d{4}\/(?:s?\d+|shared)\.webp)|(?:logo|mountains|avatar)\.svg|(?:apple-touch-icon|icon-192|icon-512|maskable)\.png|manifest\.webmanifest|(?:index|update)\.html|sw\.js)$/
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
const mocks = JSON.parse(readFileSync(root + 'mock/index.json', 'utf8'))
assert.equal(mocks.length, 24)
const mockFiles = new Set(['mock/index.json'])
for (const { edition, paper, key, points, pages } of mocks) {
  assert.match(key, /^[ABCD]{40}$/)
  assert.equal(points.length, 7)
  assert.equal(pages.length, 47)
  for (let n = 1; n <= 47; n++) {
    const prefix = 'mock/' + edition + '-' + paper + '/' + n
    mockFiles.add(prefix + '.webp')
    mockFiles.add(prefix + '-answer.webp')
  }
}
assert.equal(mockFiles.size, 1 + 2 * 1128)
assert.deepEqual(new Set([...paths].filter(path => path.startsWith('mock/'))), mockFiles)
assert.ok(worker.includes('"mock/index.json"'), 'Mock index must work offline')
const math = JSON.parse(readFileSync('src/mathIndex.json', 'utf8'))
const mathFiles = new Set()
assert.equal(Object.keys(math).length, 143)
for (const [id, { key }] of Object.entries(math)) {
  for (let n = 1; n <= key.length; n++) {
    const path = 'math/' + id + '/' + n
    mathFiles.add(path + '.webp')
    mathFiles.add(path + '-answer.webp')
  }
}
assert.equal(mathFiles.size, 2 * 3130)
assert.deepEqual(new Set([...paths].filter(path => path.startsWith('math/'))), mathFiles)
assert.match(worker, /math-[0-9a-f]{12}/)
const politics = JSON.parse(readFileSync(root + 'politics/questions.json', 'utf8')).details
assert.equal(Object.keys(politics).length, 760)
const politicalFiles = new Set(['politics/questions.json'])
for (const q of Object.values(politics)) if (q.image) politicalFiles.add(q.image.slice(2))
assert.equal(politicalFiles.size, 4)
assert.deepEqual(new Set([...paths].filter(path => path.startsWith('politics/'))), politicalFiles)
for (const file of politicalFiles) assert.ok(worker.includes(JSON.stringify(file)), 'Missing cached file ' + file)
const english = JSON.parse(readFileSync(root + 'english/index.json', 'utf8')).papers
assert.equal(english.length, 46)
const englishFiles = new Set(['english/index.json', 'english/reader.json'])
for (const { level, year, pages } of english) {
  for (let i = 1; i <= pages; i++) englishFiles.add('english/' + level + '-' + year + '/' + i + '.webp')
}
assert.equal(englishFiles.size, 637)
assert.deepEqual(new Set([...paths].filter(path => path.startsWith('english/'))), englishFiles)
assert.ok(worker.includes('"english/index.json"') && worker.includes('"english/reader.json"'))
assert.doesNotMatch(worker, /\.stack408|"(?:bank|wangdao|mock|english|math)\/[^"]+\.webp"/)
console.log('Verified static Pages build, ' + paths.size + ' public files, 3130 math, 760 politics, 2252 English, 846 CS exam, 2092 lecture and 1128 mock questions')
