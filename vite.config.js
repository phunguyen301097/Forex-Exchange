import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  base: '/',
  worker: { format: 'es' },
  build: { modulePreload: { polyfill: false }, chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  // chạy thử trên máy: /api chuyển tới máy chủ server/dev.js
  server: { proxy: { '/api': `http://localhost:${process.env.API_PORT || 3001}` } },
});
