import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const scope = 'https://example.org/Stack408/'
const script = readFileSync('scripts/worker.js', 'utf8')
  .replace('__SHELL__', '["index.html","assets/index-new.js"]')
  .replace('__BUILD__', 'release')
  .replace('__IMAGES__', 'papers')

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
    open: async () => latest,
    match: async url => new Response('cached ' + url),
    keys: async () => [
      'study408-web-oldest', 'study408-web-previous', 'study408-bank-papers', 'another-app', 'study408-web-release'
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
