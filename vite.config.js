import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths (./assets/... instead of /assets/...) so the built
  // index.html also works when it is opened from disk, not just from the server.
  base: './',
  // `npm run dev` serves the screens on :5173 and forwards /api to the server.
  server: { proxy: { '/api': 'http://localhost:8787' } },
});
