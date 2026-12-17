/* 运行时部署配置（由构建产物原样复制到 dist 根）
 *
 * 本地/服务器整站部署：保持为空对象 {}，前端全部走同源相对路径。
 * GitHub Pages 版：在 gh-pages 分支里把本文件替换为下面的形式，然后重新构建或直接覆盖 dist 里的同名文件。
 *
 *   window.__AMS__ = {
 *     apiBase: "https://后端域名",          // 留空 = 同源
 *     assetBase: "https://后端域名/static/", // 词库/示例媒体的位置
 *     hideSettings: true                     // 公网演示版隐藏「设置」页
 *   };
 */
window.__AMS__ = window.__AMS__ || {};
