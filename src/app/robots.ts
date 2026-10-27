/**
 * SEO-00 探测用最小 robots（闸门测试，不是最终版）。
 *
 * 目的：线上那份 robots.txt 已确认是 Cloudflare content-signals 平台注入的
 * （1248 字节全注释、零条生效指令，pages.dev 与自定义域名同一份），但无法从
 * 现有响应推断「我们自己上传 robots.txt 之后，它是追加还是整份替换」。
 * 这里放一条带唯一标记的 Disallow，部署到 seo-probe 分支后 curl 即可判定。
 *
 * 结论出来后本文件会被替换成正式版本（见 PRELAUNCH-PLAN §2.5 SEO-03）。
 */
import type { MetadataRoute } from 'next';

/**
 * `output: "export"` 下必须显式 force-static，否则构建直接失败：
 * 「export const dynamic = "force-static"/export const revalidate not configured
 *   on route "/robots.txt" with "output: export"」—— 2026-10-28 实测踩到。
 */
export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/probe-seo-20261028/'] }],
    sitemap: 'https://pindou.showai.online/sitemap.xml',
  };
}
