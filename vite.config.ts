import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Ceiling Floor Miss',
        short_name: 'Routine',
        description: 'Daily Ceiling • Floor • Miss routine tracker',
        theme_color: '#0A2540',
        background_color: '#0A2540',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        // Long-press / right-click the app icon (Android, Chrome & Edge on Mac/Windows)
        shortcuts: [
          { name: 'Today', short_name: 'Today', url: '/?tab=today', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Search', short_name: 'Search', url: '/?search=1', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Dashboard', short_name: 'Dashboard', url: '/?tab=dashboard', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Weekly Review', short_name: 'Review', url: '/?tab=review', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
        ],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        // Daily reminder notifications (Web Push)
        importScripts: ['push-sw.js'],
      },
    }),
  ],
})
