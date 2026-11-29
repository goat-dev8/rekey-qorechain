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
  build: {
    // G7: the landing used to ship as one 699,028-byte chunk (Vite warned
    // above 500 kB). No chunk may pass ~250 kB: heavy vendors get their
    // own chunks, and /app + /check load lazily (see App.tsx).
    chunkSizeWarningLimit: 250_000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          // ethers is imported only through its deep subpaths
          // (ethers/abi, ethers/address, ethers/crypto, ethers/utils —
          // see web/src/lib/*), so this chunk holds just the ABI coder,
          // hashing and byte helpers the page actually uses, not the
          // whole ethers bundle (providers, wallet, wordlists).
          if (id.includes('node_modules/ethers/')) return 'ethers';
          if (id.includes('node_modules/framer-motion/') || id.includes('node_modules/lenis/')) return 'motion';
          if (id.includes('node_modules/react-router')) return 'router';
          if (
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/react/') ||
            id.includes('node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
          if (id.includes('node_modules/@tanstack/')) return 'query';
          return 'vendor';
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    exclude: ['**/node_modules/**', '**/e2e/**', '**/dist/**'],
  },
});
