import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

/* 递归复制（fs.cpSync 在部分 Node/Windows 组合上会直接崩，这里手动实现） */
function copyRec(src, dst){
  const st = fs.statSync(src);
  if (st.isDirectory()){
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src)) copyRec(path.join(src, e), path.join(dst, e));
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

/* 输出目录：默认 dist（本地自托管）；打 Pages 包时用 AMS_OUTDIR=dist-pages 分开，
   这样重打 Pages 包不会把本地正在用的 dist 覆盖成子路径版本 */
const OUT_DIR = process.env.AMS_OUTDIR || 'dist';
const OUT_ABS = path.join(__dirname, OUT_DIR);

export default defineConfig({
  root: __dirname,
  /* 站根部署用 "/"；GitHub Pages 项目页是子路径，构建时传 VITE_BASE=/ai-media-studio/ */
  base: process.env.VITE_BASE || '/',
  build: {
    outDir: OUT_DIR,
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
        const dist = OUT_ABS;
        const idx = path.join(dist, 'index.html');
        if (!fs.existsSync(idx)) return;
        fs.copyFileSync(idx, path.join(dist, '404.html'));

        /* Pages 构建：把词库与示例素材复制进 dist/static/，让演示页不依赖后端
           后端把 /static 映射到 frontend 根目录，所以成片 mp4 与参考图和根目录平级，
           这里也压平复制到 dist/static/ 根，路径才能与 video-prompts.json 对得上 */
        if (process.env.AMS_PAGES){
          const dst = path.join(dist, 'static');
          const items = ['prompts.json', 'video-prompts.json', 'demo-history.json',
            'images', 'samples', 'video-covers', 'audio-examples'];
          fs.mkdirSync(dst, { recursive: true });
          for (const it of items){
            const s = path.join(__dirname, it);
            if (fs.existsSync(s)) copyRec(s, path.join(dst, it));
          }
          // 根目录下的示例成片与参考图（参考图1.png / 结果1.mp4 …）
          const flat = fs.readdirSync(__dirname)
            .filter(f => /\.(mp4|webm)$/i.test(f) || /^参考图.*\.(png|jpe?g|webp)$/i.test(f));
          for (const f of flat) fs.copyFileSync(path.join(__dirname, f), path.join(dst, f));
          console.log(`[pages] 静态素材：目录 ${items.length} 项 + 根目录媒体 ${flat.length} 个`);
        }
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
