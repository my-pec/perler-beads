#!/usr/bin/env node
/**
 * 构建前清空 out/。
 *
 * 为什么需要：Next 的静态导出不会删掉上一次构建留下的旧文件，
 * out/ 里残留的 dev chunk（/_next/static/development/*、pages/_app 等）
 * 会被 build-sw.cjs 扫进 precache 清单，部署后 SW 白白缓存一堆死资源。
 * 清空后再构建，precache 清单只包含本次产物。
 */
const fs = require('fs');
const path = require('path');

const OUT = path.resolve(__dirname, '../out');
fs.rmSync(OUT, { recursive: true, force: true });
console.log('✔ 已清空 out/');

// .next 也要清：Next 15 在增量构建时可能因为上次的 diagnostics 目录被删而报
// "ENOENT: .next/diagnostics/build-diagnostics.json"，整个构建直接失败。
// 但 Windows 上可能有残留的构建进程还占着文件，删不掉也不能因此让构建失败——
// 删不掉就跳过，让 Next 自己在新的目录里重建。
const NEXT = path.resolve(__dirname, '../.next');
try {
  fs.rmSync(NEXT, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  console.log('✔ 已清空 .next/');
} catch (e) {
  console.log(`⚠ .next 未能完全清空（${e.code || e.message}），继续构建`);
}
