import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';

// --background in src/index.css is oklch(1 0 0), which is #ffffff.
const BACKGROUND = '#ffffff';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt', // a waiting worker never activates on its own
      injectRegister: false, // main.tsx registers through virtual:pwa-register
      manifest: {
        id: '/app',
        name: 'Hanji',
        short_name: 'Hanji',
        description: 'Research-informed Japanese vocabulary and kanji review.',
        lang: 'en',
        display: 'standalone',
        start_url: '/app',
        scope: '/',
        theme_color: BACKGROUND,
        background_color: BACKGROUND,
        icons: [
          { src: '/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        sourcemap: false,
        runtimeCaching: [], // nothing is cached at runtime, so no API response can be
      },
      devOptions: { enabled: false }, // the worker exists only in a production build
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: true } },
  },
  build: { target: 'es2023', minify: 'esbuild', sourcemap: true },
});
