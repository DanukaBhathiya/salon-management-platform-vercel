import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Same-origin calls to the API and local file storage in development.
  server: {
    proxy: {
      '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:3000',
      '/storage/v1': { target: 'http://localhost:5010', rewrite: (path) => path.replace('/storage/v1', '') },
    },
  },
  test: { environment: 'jsdom' },
});
