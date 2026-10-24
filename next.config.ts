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
      // 后端接口必须 NetworkOnly。
      // 下面的兜底规则是 ^https?.* + NetworkFirst + 30 天，会把 /api/ 的响应也缓存起来：
      // 用户升级会员后仍然看到旧权益、鉴权信息也会落进缓存。
      // 而且 NetworkFirst 会先等网络，网络不好时每个接口都要卡十几秒才回落。
      urlPattern: /\/api\/|workers\.dev/,
      handler: "NetworkOnly",
    },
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

// 开发模式才注册：/api/* → 本地 wrangler dev。
// 生产环境走 Pages Functions 的同源转发（functions/api/[[path]].ts），
// 所以这里在构建时不注册任何 rewrite，避免静态导出时的告警。
const devApiProxy =
  process.env.NODE_ENV === "development"
    ? {
        async rewrites() {
          return [
            {
              source: "/api/:path*",
              destination: "http://127.0.0.1:8787/api/:path*",
            },
          ];
        },
      }
    : {};

const nextConfig: NextConfig = {
  ...devApiProxy,
};

export default withPWA(nextConfig);
