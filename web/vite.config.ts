import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // api-testnet has no CORS; the browser reads REST through /rest/*.
      '/rest': {
        target: 'https://api-testnet.qore.host',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/rest/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    exclude: ['**/node_modules/**', '**/e2e/**', '**/dist/**'],
  },
});
