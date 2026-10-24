/**
 * 一键切换为「纯静态导出」模式（适合丢到任意静态托管/CDN，零服务器成本）。
 * 用法：node scripts/use-static-export.cjs on | off
 * 注意：开启后 `npm start` 不可用（Next 的 output:export 不支持 next start），
 *      构建产物在 out/ 目录，用任意静态服务器托管即可。
 */
const fs = require('fs');
const path = require('path');
const mode = process.argv[2];
const file = path.resolve(__dirname, '../next.config.ts');
let src = fs.readFileSync(file, 'utf8');

const OFF_RE = /const nextConfig: NextConfig = \{\r?\n\s*\/\* config options here \*\/\r?\n\};/;
const ON_RE = /const nextConfig: NextConfig = \{\r?\n\s*output: "export",\r?\n\s*images: \{ unoptimized: true \},\r?\n\};/;

if (mode === 'on') {
  if (ON_RE.test(src)) { console.log('已经是静态导出模式'); process.exit(0); }
  if (!OFF_RE.test(src)) { console.error('未找到 nextConfig 片段，请手动修改 next.config.ts'); process.exit(1); }
  src = src.replace(OFF_RE, 'const nextConfig: NextConfig = {\r\n  output: "export",\r\n  images: { unoptimized: true },\r\n};');
  fs.writeFileSync(file, src);
  console.log('已切换为静态导出模式：npm run build 后使用 out/ 目录');
} else if (mode === 'off') {
  if (!ON_RE.test(src)) { console.log('已经是标准服务端模式'); process.exit(0); }
  src = src.replace(ON_RE, 'const nextConfig: NextConfig = {\r\n  /* config options here */\r\n};');
  fs.writeFileSync(file, src);
  console.log('已切回标准服务端模式：npm run build && npm start');
} else {
  console.log('用法：node scripts/use-static-export.cjs on|off');
}
