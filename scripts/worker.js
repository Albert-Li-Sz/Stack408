const prefix = 'study408-'
const app = prefix + 'web-__BUILD__'
const images = prefix + 'bank-__IMAGES__'
const shell = __SHELL__
const picture = /^(?:bank\/\d{4}\/(?:s?\d+|shared)|wangdao\/[0-3]-\d+\.\d+\/[eq]\d+(?:-answer)?)\.webp$/
const url = path => new URL(path, self.registration.scope).href

self.addEventListener('install', event => {
  event.waitUntil(caches.open(app).then(cache => cache.addAll(shell.map(path =>
    new Request(url(path), { cache: 'reload' })))))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== app && key !== images) await caches.delete(key)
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
      const cache = await caches.open(images)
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
  }
})

// Cache a paper only when explicitly requested. Report success after all writes finish.
self.addEventListener('message', event => {
  if (event.data?.type !== 'download') return
  const paths = event.data.paths
  if (!Array.isArray(paths) || paths.some(p => typeof p !== 'string' || !p.startsWith('./') || !picture.test(p.slice(2)))) return
  event.waitUntil((async () => {
    const cache = await caches.open(images)
    const queue = [...paths]
    let completed = 0
    async function download() {
      while (queue.length) {
        const href = url(queue.pop())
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
