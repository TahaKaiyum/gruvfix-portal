import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Since analysis #80 Phase 2 the browser reads and writes data only through the portal's own /api, so
// the build needs no database settings. For `npm run dev`, start the API too (`npm run dev:api`); the dev
// server forwards /api to it.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 8000,
    proxy: {
      '/api': 'http://127.0.0.1:3000'
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
