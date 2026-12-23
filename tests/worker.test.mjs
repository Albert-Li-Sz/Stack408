import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const scope = 'https://example.org/Stack408/'
const script = readFileSync('scripts/worker.js', 'utf8')
  .replace('__SHELL__', '["index.html","assets/index-new.js"]')
  .replace('__BUILD__', 'release')
  .replace('__IMAGES__', 'papers')
  .replace('__BOOK_IMAGES__', 'books')
  .replace('__ENGLISH_IMAGES__', 'english')
  .replace('__MATH_IMAGES__', 'math')
  .replace('__MOCK_IMAGES__', 'mocks')

function setup({ fail = false, version = 'release' } = {}) {
  const log = []
  const handlers = {}
  const latest = {
    async addAll(requests) {
      for (const request of requests) {
        assert.equal(request.cache, 'reload')
        log.push(request.url)
      }
      if (fail) throw Error('offline')
    },
    async match(url) {
      if (url === scope + 'index.html') {
        return new Response('<meta name="stack408-build" content="' + version + '">')
      }
    }
  }
  const caches = {
    open: async name => {
      if (name === 'study408-web-release') return latest
      return { match: async url => new Response(name + ' ' + url) }
    },
    match: async url => new Response('cached ' + url),
    keys: async () => [
      'study408-web-oldest', 'study408-web-previous', 'study408-math-math', 'study408-bank-papers', 'study408-wangdao-books', 'study408-mock-mocks', 'study408-english-english', 'another-app', 'study408-web-release'
    ],
    delete: async key => log.push('delete ' + key)
  }
  const self = {
    registration: { scope },
    clients: { claim: async () => log.push('claim') },
    skipWaiting: async () => log.push('skipWaiting'),
    addEventListener(type, handler) { handlers[type] = handler }
  }
  runInNewContext(script, { self, caches, URL, Request })
  function dispatch(type, fields = {}) {
    let result
    const capture = value => { result = value }
    handlers[type]({ waitUntil: capture, respondWith: capture, ...fields })
    return result
  }
  return { log, dispatch }
}

test('activate only after a complete matching shell, retaining paper images and one previous app', async () => {
  const { dispatch, log } = setup()
  await dispatch('install')
  await dispatch('activate')
  assert.deepEqual(log, [
    scope + 'index.html', scope + 'assets/index-new.js', 'skipWaiting', 'delete study408-web-oldest', 'claim'
  ])
  const messages = []
  dispatch('message', { data: { type: 'version' }, ports: [{ postMessage: value => messages.push(value) }] })
  assert.deepEqual(messages, ['release'])
})

test('failed downloads or stale CDN HTML cannot take over a working offline installation', async () => {
  for (const options of [{ fail: true }, { version: 'previous' }]) {
    const { dispatch, log } = setup(options)
    await assert.rejects(dispatch('install'))
    assert.ok(!log.includes('skipWaiting'))
  }
})

test('recovery URL always reaches the network, while normal navigation and old chunks work offline', async () => {
  const { dispatch } = setup()
  const visit = path => dispatch('fetch', { request: new Request(scope + path) })
  assert.equal(visit('update.html?refresh=1'), undefined)
  assert.match(await (await visit('?q=1')).text(), /release/)
  assert.equal(await (await visit('assets/Markdown-old.js')).text(), 'cached ' + scope + 'assets/Markdown-old.js')
})

test('Math, English, mock, lecture and exam images use independent caches', async () => {
  const { dispatch } = setup()
  for (const [path, key] of [
    ['math/3-1987-IV/22-answer.webp', 'study408-math-math'],
    ['math/1-2007/24.webp', 'study408-math-math'],
    ['math/2-1991-III/1.webp', 'study408-math-math'],
    ['english/1-1998/1.webp', 'study408-english-english'],
    ['english/2-2026/14.webp', 'study408-english-english'],
    ['bank/2026/1.webp', 'study408-bank-papers'],
    ['mock/2027-1/1.webp', 'study408-mock-mocks'],
    ['mock/2025-8/47-answer.webp', 'study408-mock-mocks'],
    ['wangdao/0-1.1/q1.webp', 'study408-wangdao-books'],
    ['wangdao/3-6.5/e1-answer.webp', 'study408-wangdao-books']
  ]) {
    const response = await dispatch('fetch', { request: new Request(scope + path) })
    assert.equal(await response.text(), key + ' ' + scope + path)
  }
})
