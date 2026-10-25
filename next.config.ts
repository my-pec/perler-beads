import type { NextConfig } from "next";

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
  // 可通过 NEXT_DIST_DIR 指定独立构建目录（默认 .next），便于并行验证时避开缓存清理
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
