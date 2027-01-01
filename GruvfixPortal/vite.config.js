import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// The Supabase URL and anon key are read from the environment (spec_cpi_orders_and_secure_login.md,
// FR-01). A build without them would ship a portal with no database, so it fails instead: on Vercel
// the failed deployment is never promoted and the previous one keeps serving.
const REQUIRED_ENV = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'];

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
    const missing = REQUIRED_ENV.filter((name) => !env[name]);
    if (missing.length) {
      throw new Error(`Build stopped: missing ${missing.join(', ')}. Set them in the Vercel project settings (or .env.local).`);
    }
  }

  return {
    plugins: [react()],
    server: {
      port: 8000
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true
    }
  };
});
