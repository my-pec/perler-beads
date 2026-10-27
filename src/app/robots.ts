/**
 * robots.txt（PRELAUNCH S-11 / SEO-03）。
 *
 * 落地前先用探测分支实测过一件事：线上原本那份 1248 字节、全是注释、零条生效指令的
 * robots.txt 是 Cloudflare content-signals 自动注入的，但**源站一旦有这个文件，
 * 平台就原样返回我们的**（见 SEO-00）。所以这里可以正常写规则。
 *
 * 三条刻意的设计：
 * 1. **不 Disallow `/404`**。屏蔽即不抓取，爬虫不抓就读不到 404 页里的 noindex，
 *    robots 反而把一个明确信号变成盲区。noindex 单独用才有效。
 * 2. **不写 `host:`**。只有 Yandex 认这个非标准指令，对 Google/百度都是噪音。
 * 3. **AI 爬虫明文放行**（2026-10-28 决策）。工具站被 AI 助手引用是真实的新增来源，
 *    与其默认不管，不如把立场写进文件，后人一眼能看到这是想清楚的、不是漏了。
 */
import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/seo';

/** `output: "export"` 下必须显式声明，否则构建直接失败（SEO-00b 实测踩到）。 */
export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // /admin 与 /pwa-debug 另有 HTML 层的 noindex，这里是双保险；
        // /api/ 是 Pages Functions 的转发前缀，返回 JSON，没有可收录的东西。
        disallow: ['/admin', '/pwa-debug', '/api/'],
      },
      {
        userAgent: ['GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'],
        allow: '/',
      },
    ],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
