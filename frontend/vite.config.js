import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

export default defineConfig({
  root: __dirname,
  /* 站根部署用 "/"；GitHub Pages 项目页是子路径，构建时传 VITE_BASE=/ai-media-studio/ */
  base: process.env.VITE_BASE || '/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // 产物文件名带 hash，改代码 = 新文件名 = 浏览器必然重新加载
    rollupOptions: {
      input: 'index.html',
    },
  },
  plugins: [
    {
      /* GitHub Pages 没有 SPA 回退，深链或刷新会 404；构建完把 index.html 复一份当 404 页 */
      name: 'ams-pages-404',
      closeBundle(){
        const dist = path.join(__dirname, 'dist');
        const idx = path.join(dist, 'index.html');
        if (fs.existsSync(idx)) fs.copyFileSync(idx, path.join(dist, '404.html'));
      },
    },
  ],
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
