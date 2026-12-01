import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  base: './',
  plugins: [vue()],
  build: {
    outDir: '../web/next',
    emptyOutDir: true,
  },
  server: {
    port: 5179,
    watch: {
      ignored: ['**/.*.tmpdir/**', '**/*.tmp'],
    },
    proxy: {
      '/api': { target: 'http://127.0.0.1:5178', changeOrigin: true },
      '/data': { target: 'http://127.0.0.1:5178', changeOrigin: true },
      '/cloud': {
        target: process.env.CLOUD_TARGET || 'https://58.87.104.12:8443',
        changeOrigin: true,
        secure: false,
        rewrite: (p) => p.replace(/^\/cloud/, ''),
      },
    },
  },
});
