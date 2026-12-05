import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The interface is built to dist/ and served by the local Montaz server (server/index.mjs).
// For hot reload while developing the UI: run `npm run server` and `npm run dev:web`, then open
// http://localhost:5173/?token=<token printed by the server>.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:5177',
      '/media': 'http://127.0.0.1:5177',
      '/thumb': 'http://127.0.0.1:5177',
      '/wave': 'http://127.0.0.1:5177',
    },
  },
});
