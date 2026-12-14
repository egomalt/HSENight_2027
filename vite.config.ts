import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pages from './website/routes.json' with { type: 'json' };

export default defineConfig({
  appType: 'mpa',
  plugins: [
    react(),
    {
      name: 'site-entries',
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          const incoming = request as { url?: string };
          if (incoming.url) {
            const url = new URL(incoming.url, 'http://localhost');
            const path = url.pathname.replace(/\/$/, '') || '/';
            if (path === '/admin') incoming.url = '/admin.html' + url.search;
            else if (pages.includes(path)) incoming.url = '/index.html' + url.search;
          }
          next();
        });
      },
    },
  ],
  build: { rollupOptions: { input: ['index.html', 'admin.html'] } },
  server: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
});
