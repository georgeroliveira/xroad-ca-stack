import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: true,
    // Local dev: proxy API + static cert/crl downloads to the running stack.
    proxy: {
      '/api':     { target: 'http://localhost:8888', changeOrigin: true },
      '/health':  { target: 'http://localhost:8888', changeOrigin: true },
      '/metrics': { target: 'http://localhost:8888', changeOrigin: true },
      '/certs':   { target: 'http://localhost:8888', changeOrigin: true },
      '/crl':     { target: 'http://localhost:8888', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'charts': ['chart.js'],
        },
      },
    },
  },
});
