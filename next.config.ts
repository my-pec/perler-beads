import type { NextConfig } from "next";

const withPWA = require("next-pwa")({
  dest: "public",
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === "development",
  // workbox 的 precache 清单里只要有任意一条 URL 线上返回 4xx/5xx，
  // 整个 Service Worker 的 install 就会抛 bad-precaching-response 直接失败
  // （见 workbox-precaching/PrecacheStrategy.js 的 defaultPrecacheCacheabilityPlugin）。
  // 所以下面两份清单必须和「线上真实可访问的 URL」严格对齐。
  //
  // public/ 目录：_headers / _redirects 会被 Cloudflare Pages 平台消费掉，
  // 线上请求它们一律 404，绝不能进 precache 清单。
  // 其余几个是待清理的品牌/脚手架素材（见 BRAND-REGISTRY.md），先排除，
  // 将来真删文件时也不会连带把 SW 弄挂。
  publicExcludes: [
    "!noprecache/**/*",
    "!_headers",
    "!_redirects",
    "!website_qrcode.png",
    "!donation-qr.jpg",
    "!file.svg",
    "!globe.svg",
    "!next.svg",
    "!vercel.svg",
    "!window.svg",
  ],
  // .next 构建产物：静态导出不会输出 app-build-manifest.json，
  // 但 webpack 仍把它当资源交给 workbox → 线上 404 → SW 安装失败。
  buildExcludes: [
    /middleware-manifest\.json$/,
    /app-build-manifest\.json$/,
  ],
  runtimeCaching: [
    {
      urlPattern: /^https?.*/,
      handler: "NetworkFirst",
      options: {
        cacheName: "offlineCache",
        expiration: {
          maxEntries: 200,
          maxAgeSeconds: 30 * 24 * 60 * 60,
        },
      },
    },
  ],
});

const nextConfig: NextConfig = {
  /* config options here */
};

export default withPWA(nextConfig);
