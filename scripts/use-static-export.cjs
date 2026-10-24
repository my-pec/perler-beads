/**
 * 一键切换为「纯静态导出」模式（适合丢到任意静态托管/CDN，零服务器成本）。
 * 用法：node scripts/use-static-export.cjs on | off
 * 注意：开启后 `npm start` 不可用（Next 的 output:export 不支持 next start），
 *      构建产物在 out/ 目录，用任意静态服务器托管即可。
 *
 * 实现上只认 `const nextConfig: NextConfig = {` 这一行，把 output/images 两行插进去/摘出来，
 * 不要求 nextConfig 里面有固定内容 —— 以后往 nextConfig 里加别的东西（比如 rewrites）也不会失配。
 */
const fs = require('fs');
const path = require('path');
const mode = process.argv[2];
const file = path.resolve(__dirname, '../next.config.ts');
let src = fs.readFileSync(file, 'utf8');

const OPEN_RE = /const\s+nextConfig\s*:\s*NextConfig\s*=\s*\{/;
const HAS_EXPORT_RE = /output\s*:\s*["']export["']/;

if (mode === 'on') {
  if (!OPEN_RE.test(src)) {
    console.error('未找到 `const nextConfig: NextConfig = {`，请手动修改 next.config.ts');
    process.exit(1);
  }
  if (HAS_EXPORT_RE.test(src)) {
    console.log('已经是静态导出模式');
    process.exit(0);
  }
  src = src.replace(OPEN_RE, (m) => `${m}\n  output: "export",\n  images: { unoptimized: true },`);
  fs.writeFileSync(file, src);
  console.log('已切换为静态导出模式：npm run build 后使用 out/ 目录');
} else if (mode === 'off') {
  if (!HAS_EXPORT_RE.test(src)) {
    console.log('已经是标准服务端模式');
    process.exit(0);
  }
  src = src
    .replace(/\r?\n[ \t]*output[ \t]*:[ \t]*["']export["'],[ \t]*/g, '')
    .replace(/\r?\n[ \t]*images[ \t]*:[ \t]*\{[ \t]*unoptimized[ \t]*:[ \t]*true[ \t]*\},[ \t]*/g, '');
  fs.writeFileSync(file, src);
  console.log('已切回标准服务端模式：npm run build && npm start');
} else {
  console.log('用法：node scripts/use-static-export.cjs on|off');
}
