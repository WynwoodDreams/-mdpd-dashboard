// Network-first for the installed app. Only immutable build assets and the
// latest HTML belong in this cache. Never store a feed, a tile or an alert.
const shell = 'mdpd-shell-v3'
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('mdpd-shell-') && name !== shell) await caches.delete(name)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin) return
  const nav = req.mode === 'navigate' && url.pathname === '/'
  if (!nav && !url.pathname.startsWith('/assets/')) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(shell)
      const key = nav ? '/' : req
      const saved = await cache.match(key)
      if (!nav && saved) return saved
      try {
        const res = await fetch(req)
        if (res.ok) await cache.put(key, res.clone()).catch(() => {})
        return res
      } catch (err) {
        if (saved) return saved
        throw err
      }
    })(),
  )
})
