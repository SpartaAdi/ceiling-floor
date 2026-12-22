import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Ceiling Floor',
        short_name: 'Ceiling Floor',
        description: 'Plan your day, keep it balanced',
        theme_color: '#12382f',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        // Long-press or right-click the app icon
        shortcuts: [
          ['Today', '/'],
          ['Close the day', '/?close=today'],
          ['Week', '/#/week'],
          ['Plan', '/#/plan'],
        ].map(([name, url]) => ({ name, short_name: name, url, icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] })),
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
        // Notifications (Web Push)
        importScripts: ['push-sw.js'],
      },
    }),
  ],
})
