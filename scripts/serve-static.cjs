/**
 * 本地预览静态导出产物（out/），用于验证「上传到 Cloudflare Pages 后长什么样」。
 * 用法：node scripts/serve-static.cjs [port] [dir]
 *   node scripts/serve-static.cjs            → http://127.0.0.1:5180
 *   node scripts/serve-static.cjs 8080 out   → 自定义端口与目录
 *
 * 说明：本脚本严格还原 Cloudflare Pages 的 URL 规则，方便本地对照：
 *   - /gallery      → 200，映射到 gallery.html
 *   - /index.html   → 308 跳到 /
 *   - /foo（不存在）→ 404，用 404.html 的内容返回
 *   - /_headers、/_redirects → 404（被平台消费掉，不对外提供）
 * 最后两条尤其重要：本地放宽成 200 的话，就会漏掉「precache 清单里有 404」
 * 这种会让 Service Worker 安装失败的真问题（线上 SW 挂掉、本地却看不出来）。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const port = Number(process.argv[2]) || 5180;
const dir = path.resolve(__dirname, '..', process.argv[3] || 'out');

if (!fs.existsSync(dir)) {
  console.error(`目录不存在：${dir}\n先执行：npm run export`);
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

http
  .createServer((req, res) => {
    let pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    let file = path.join(dir, pathname);
    if (!file.startsWith(dir)) {
      res.writeHead(403).end('forbidden');
      return;
    }

    // 平台配置文件：Cloudflare 会消费掉，对外一律 404
    const base = path.basename(pathname);
    if (base === '_headers' || base === '_redirects') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found');
      return;
    }

    // clean URLs：/x.html → 308 → /x
    if (pathname.endsWith('.html') && fs.existsSync(file) && fs.statSync(file).isFile()) {
      const clean = pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
      res.writeHead(308, { Location: clean || '/' }).end();
      return;
    }

    let status = 200;
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
      // 目录优先找 index.html；没有就退到同名 .html
      // （例如 /gallery 既是文件 gallery.html，又因为有 /gallery/detail 而成了目录）
      const idx = path.join(file, 'index.html');
      const alt = `${file}.html`;
      if (fs.existsSync(idx)) file = idx;
      else if (fs.existsSync(alt)) file = alt;
      else {
        file = path.join(dir, '404.html');
        status = 404;
      }
    } else if (!fs.existsSync(file)) {
      const alt = `${file}.html`;
      const idx = path.join(file, 'index.html');
      if (fs.existsSync(alt)) file = alt;
      else if (fs.existsSync(idx)) file = idx;
      else {
        file = path.join(dir, '404.html');
        status = 404;
      }
    }
    if (!fs.existsSync(file)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found');
      return;
    }
    res.writeHead(status, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(fs.readFileSync(file));
  })
  .listen(port, '127.0.0.1', () => {
    console.log(`静态预览已启动： http://127.0.0.1:${port}  (根目录 ${dir})`);
    console.log('按 Ctrl+C 停止');
  });
