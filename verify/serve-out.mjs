/**
 * 本地静态服务器：把 npm run export 产出的 out/ 目录跑起来，
 * 用于发版前的实机验证（APP=http://127.0.0.1:3102/）。
 *
 * 用法：node verify/serve-out.mjs [端口]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'out');
const PORT = Number(process.argv[2] || 3102);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

if (!fs.existsSync(OUT)) {
  console.error('找不到 out/ 目录，请先跑 npm run export');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  let filePath = path.join(OUT, urlPath);
  if (!filePath.startsWith(OUT)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    const idx = path.join(filePath, 'index.html');
    // 静态导出既可能生成 dir/index.html，也可能生成 dir.html（如 gallery.html）
    if (fs.existsSync(idx)) filePath = idx;
    else if (fs.existsSync(`${filePath}.html`)) filePath = `${filePath}.html`;
    else filePath = idx;
  }
  if (!fs.existsSync(filePath) && fs.existsSync(`${filePath}.html`)) {
    filePath = `${filePath}.html`;
  }
  if (!fs.existsSync(filePath)) {
    // 静态导出没有服务端路由，未知路径回落到首页
    filePath = path.join(OUT, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('out/ 已启动：http://127.0.0.1:' + PORT + '/');
});
