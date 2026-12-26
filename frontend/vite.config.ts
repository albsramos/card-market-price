import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

// Isolation lets the models use several CPU threads. On other hosts, public/isolation.js adds them.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig(({ mode }) => ({
  // `make artifact` builds a copy for a page that can't be at the root of its site or reach other ones.
  base: mode === 'artifact' ? './' : '/',
  plugins: [
    react(),
    VitePWA({
      disable: mode === 'artifact',
      registerType: 'autoUpdate',
      manifest: {
        name: 'Card Market Price',
        short_name: 'Card Price',
        description: 'Point your camera at Pokémon cards and see what they sell for.',
        display: 'standalone',
        theme_color: '#0c0e10',
        background_color: '#0c0e10',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg}'],
        importScripts: ['isolation.js'],
        // Large files are cached on first use instead of delaying the install.
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\.(onnx|wasm|bin|json)$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'recognition' },
          },
          {
            urlPattern: /^https:\/\/assets\.tcgdex\.net\//,
            handler: 'CacheFirst',
            options: { cacheName: 'card-pictures', expiration: { maxEntries: 500 } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  worker: { format: 'es' },
  server: { headers: isolation },
  preview: { headers: isolation },
  test: { environment: 'jsdom', globals: true, setupFiles: ['./src/test/setup.ts'] },
}));
