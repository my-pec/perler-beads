#!/usr/bin/env node
/**
 * 静态导出后生成 Service Worker。
 *
 * 为什么不用 next-pwa：
 *   next-pwa 5.6 与 Next 15 的 output:"export" 组合会在 Collecting page data
 *   阶段报 PageNotFoundError /_document，导致静态导出直接失败。
 *   这里改为构建后扫描 out/，自己写一份最小的 precache + 离线回退 SW，
 *   能力覆盖「安装 / 离线打开 / 静态资源缓存」，并且完全可控。
 *
 * 产物：
 *   out/sw.js            Service Worker
 *   out/sw-precache.json  precache 清单（部署脚本用来逐条自检）
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'out');

if (!fs.existsSync(OUT)) {
  console.error('✖ 找不到 out/，请先执行静态导出构建');
  process.exit(1);
}

function walk(dir, list = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, list);
    else list.push(full);
  }
  return list;
}

const allFiles = walk(OUT);

/** 这些文件不进 precache：SW 自身、旧 workbox 产物、平台消费的配置、校验清单 */
const IGNORE = new Set([
  'sw.js',
  'sw-precache.json',
  '_headers',
  '_redirects',
  // ── SEO 基线（PRELAUNCH §2.1 的联动要求，2026-10-28）──────────────────────
  // 这四个只有搜索引擎和 IM 的抓取器会消费，浏览器与 PWA 永远用不到。
  // 预缓存它们的代价：og 图约 80KB 会随每次部署全员重下一遍（cacheName 掺了
  // Date.now()，见下面），而整个 out/ 才 2MB 出头；收益是 0。
  // 更要紧的是 T-19：清单里任何一条线上 404，整个 SW 就装不上。
  'robots.txt',
  'sitemap.xml',
  'og-default.jpg',
  'og-default.png', // 生成器按体积在两种编码间择优，两个名字都挡一下
]);
const isIgnored = (rel) =>
  IGNORE.has(rel) ||
  rel.startsWith('workbox-') ||
  // IndexNow 的密钥文件名是随机 32 位十六进制，不能写死进上面的 Set
  /^[0-9a-f]{32}\.txt$/.test(rel) ||
  // 元数据路由（app/robots.ts、app/sitemap.ts）会连带产出两个没人加载的 client chunk
  rel.startsWith('_next/static/chunks/app/robots.txt/') ||
  rel.startsWith('_next/static/chunks/app/sitemap.xml/') ||
  // ⚠️ 上面的 IGNORE 是**根级精确匹配**。二期若把这些文件挪进子目录
  // （例如 seo/og-default.png），这里不改就会静默回到预缓存，没人会发现。
  // 静态导出产物里不该出现这两类；万一 out/ 没清干净也不让它们进 precache
  rel.startsWith('_next/static/development/') ||
  rel.startsWith('_next/static/chunks/pages/');

function toUrl(rel) {
  if (rel === 'index.html') return '/';
  if (rel.endsWith('.html')) return `/${rel.slice(0, -5)}`;
  return `/${rel}`;
}

const precache = [];
let totalBytes = 0;
for (const file of allFiles) {
  const rel = path.relative(OUT, file).replace(/\\/g, '/');
  if (isIgnored(rel)) continue;
  if (rel.endsWith('.map')) continue;
  precache.push(toUrl(rel));
  totalBytes += fs.statSync(file).size;
}

const unique = [...new Set(precache)].sort();
const fingerprint = crypto
  .createHash('sha256')
  .update(unique.join('|'))
  .update(String(totalBytes))
  .update(String(Date.now()))
  .digest('hex')
  .slice(0, 10);
const cacheName = `perler-${fingerprint}`;

const sw = `/* 由 scripts/build-sw.cjs 生成，请勿手改 */
const CACHE = ${JSON.stringify(cacheName)};
const PRECACHE = ${JSON.stringify(unique)};

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(PRECACHE.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'reload' });
        if (res.ok) await cache.put(url, res);
      } catch (_) {
        /* 单个资源失败不阻塞安装；离线时缺哪条就少哪条 */
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 账号/权益/画廊接口必须走网络，不能吃缓存
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) {
          const cache = await caches.open(CACHE);
          cache.put(url.pathname === '/' ? '/' : req, res.clone());
        }
        return res;
      } catch (_) {
        return (
          (await caches.match(req)) ||
          (await caches.match(url.pathname)) ||
          (await caches.match('/')) ||
          Response.error()
        );
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) {
      // stale-while-revalidate：先给缓存，同时后台更新
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((cache) => cache.put(req, res.clone()));
        })
        .catch(() => {});
      return cached;
    }
    try {
      const res = await fetch(req);
      if (res.ok) {
        const cache = await caches.open(CACHE);
        cache.put(req, res.clone());
      }
      return res;
    } catch (_) {
      return Response.error();
    }
  })());
});
`;

fs.writeFileSync(path.join(OUT, 'sw.js'), sw);
fs.writeFileSync(path.join(OUT, 'sw-precache.json'), JSON.stringify(unique, null, 2));

// 清掉旧 next-pwa 留下的 workbox 运行时，避免部署后残留无主文件
for (const file of allFiles) {
  if (/workbox-.*\.js$/.test(file)) {
    try {
      fs.unlinkSync(file);
    } catch (_) {
      /* 忽略 */
    }
  }
}

console.log(`✔ 已生成 out/sw.js（缓存 ${unique.length} 条，约 ${(totalBytes / 1048576).toFixed(2)} MB）`);
