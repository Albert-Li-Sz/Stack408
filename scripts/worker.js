const prefix = 'study408-'
const build = '__BUILD__'
const app = prefix + 'web-' + build
const images = prefix + 'bank-__IMAGES__'
const bookImages = prefix + 'wangdao-__BOOK_IMAGES__'
const mockImages = prefix + 'mock-__MOCK_IMAGES__'
const englishImages = prefix + 'english-__ENGLISH_IMAGES__'
const mathImages = prefix + 'math-__MATH_IMAGES__'
const imageCache = path => caches.open(path.startsWith('math/') ? mathImages : path.startsWith('english/') ? englishImages : path.startsWith('mock/') ? mockImages :
  path.startsWith('wangdao/') ? bookImages : images)
const shell = __SHELL__
const picture = /^(?:math\/[123]-\d{4}(?:-I{1,3}|-IV|-V)?\/(?:[1-9]|1\d|2[0-4])(?:-answer)?|english\/[12]-\d{4}\/(?:[1-9]|1[0-4])|bank\/\d{4}\/(?:s?\d+|shared)|(?:wangdao\/[0-3]-\d+\.\d+\/[eq]\d+|mock\/202[567]-[1-8]\/(?:[1-9]|[1-3]\d|4[0-7]))(?:-answer)?)\.webp$/
const url = path => new URL(path, self.registration.scope).href

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(app)
    await cache.addAll(shell.map(path => new Request(url(path), { cache: 'reload' })))
    // A CDN can briefly serve the previous HTML while a deploy is propagating.
    const html = await cache.match(url('index.html'))
    if (!html || !(await html.text()).includes('name="stack408-build" content="' + build + '"')) {
      throw Error('The offline entry does not match this build')
    }
    // Switch future navigations only once a complete replacement is available.
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    // Open tabs can still lazy-load the previous Markdown bundle after activation.
    const previous = keys.filter(key => key.startsWith(prefix + 'web-') && key !== app).at(-1)
    for (const key of keys) {
      if (key.startsWith(prefix) && ![app, previous, images, bookImages, mockImages, englishImages, mathImages].includes(key)) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return
  const path = req.url.slice(self.registration.scope.length).split('?')[0]
  if (picture.test(path)) {
    event.respondWith((async () => {
      const cache = await imageCache(path)
      const cached = await cache.match(url(path))
      if (cached) return cached
      const response = await fetch(req)
      if (response.ok && response.headers.get('Content-Type')?.startsWith('image/')) {
        await cache.put(url(path), response.clone()).catch(() => {})
      }
      return response
    })())
  } else if (shell.includes(path) || path === '') {
    event.respondWith(caches.open(app).then(async cache => (await cache.match(url(path || 'index.html'))) || fetch(req)))
  } else if (path.startsWith('assets/')) {
    event.respondWith(caches.match(url(path)).then(cached => cached || fetch(req)))
  }
})

self.addEventListener('message', event => {
  if (event.data?.type === 'version') {
    event.ports[0]?.postMessage(build)
    return
  }
  // Explicit offline downloads report success after all writes finish.
  if (event.data?.type !== 'download') return
  const paths = event.data.paths
  if (!Array.isArray(paths) || paths.some(p => typeof p !== 'string' || !p.startsWith('./') || !picture.test(p.slice(2)))) return
  event.waitUntil((async () => {
    const queue = paths.map(path => path.slice(2))
    let completed = 0
    async function download() {
      while (queue.length) {
        const path = queue.pop()
        const cache = await imageCache(path)
        const href = url(path)
        if (!(await cache.match(href))) {
          const response = await fetch(href)
          if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/')) throw Error()
          await cache.put(href, response)
        }
        event.ports[0].postMessage(++completed)
      }
    }
    const jobs = await Promise.allSettled(Array.from({ length: 5 }, download))
    event.ports[0].postMessage(jobs.every(j => j.status === 'fulfilled') ? 'done' : 'error')
  })())
})
