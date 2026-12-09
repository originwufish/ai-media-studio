import { defineConfig } from 'vite';

export default defineConfig({
  root: __dirname,
  base: '/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // 产物文件名带 hash，改代码 = 新文件名 = 浏览器必然重新加载
    rollupOptions: {
      input: 'index.html',
    },
  },
  server: {
    // 开发时代理后端 API，避免跨域
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/ws': { target: 'ws://127.0.0.1:8080', ws: true },
      '/output': 'http://127.0.0.1:8080',
      '/voices': 'http://127.0.0.1:8080',
      '/static': 'http://127.0.0.1:8080',
    },
  },
});
