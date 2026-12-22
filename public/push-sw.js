/* Push handlers, imported into the generated service worker (see vite.config.ts). */
self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data ? event.data.text() : '' }
  }
  const title = payload.title || 'Ceiling Floor'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || '',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag || 'note',
      data: { url: payload.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const w of wins) {
        try {
          // Take the open app to the right screen, e.g. Close the day
          const at = await w.navigate(url)
          return await (at || w).focus()
        } catch {
          // This window can't be moved; try the next, or open a new one
        }
      }
      return self.clients.openWindow(url)
    })(),
  )
})
