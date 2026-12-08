import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'admin-entry',
      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          const incoming = request as { url?: string };
          if (incoming.url && /^\/admin\/?(?:\?|$)/.test(incoming.url)) {
            incoming.url = incoming.url.replace(/^\/admin\/?/, '/admin.html');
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
