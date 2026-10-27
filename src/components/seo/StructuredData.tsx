import { brand } from '@/config/brand';
import { abs } from '@/lib/seo';

/**
 * 站点级结构化数据（PRELAUNCH SEO-04）。
 *
 * 这是**服务端组件**，文件里不能出现 `'use client'`：它要在静态导出时被烧进
 * `out/*.html` 的原始字节里，爬虫不必执行 JS 就能看到。
 * 也因此**不要用 `next/script`** —— 它带 async / 延迟语义，百度这类不执行 JS 的
 * 抓取器可能什么都拿不到。
 *
 * 一期只声明 WebSite 与 WebApplication 两块，**刻意不输出 Organization 及其 logo**：
 * `public/icon-*.png` 那套马卡龙爱心仍是上游作者的图（待办 B-09 未做），
 * 把它登记成「本站组织的 logo」等于在结构化数据里公开认领别人的作品。
 * 等 A-1/B-09 换成自有图标后，再补 Organization。
 *
 * 同样**明确不加**的三项，后来人别"顺手补全"：
 * - `aggregateRating` / `Review`：站内没有真实的用户评分数据，编一个评分属于
 *   Google 结构化数据人工处罚的经典雷，踩中是全站降权不是掉一个富媒体条。
 * - `WebSite.potentialAction` / `SearchAction`：没有公开可搜的端点（画廊接口要鉴权），
 *   声明了站内搜索却没有对应页面，是无效标记。
 * - `BreadcrumbList`：一期只有三个平铺页面，没有层级可言。
 */
export default function StructuredData() {
  const siteName = `${brand.name} · ${brand.product}`;
  // 站点根的绝对地址，与 canonical / sitemap 完全同形（根路径不带尾斜杠，见 src/lib/seo.ts）。
  // @id 也从它派生，避免出现 `…online#x` 与 `…online/#x` 两种写法指同一个东西。
  const ORIGIN = abs('/');
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${ORIGIN}#website`,
        url: ORIGIN,
        name: siteName,
        // 从 <title> 摘下来的英文品类词放这里（B-05），既不给中文标题添尾巴，
        // 又让搜索引擎知道这些名字指的是同一个站点。
        alternateName: [brand.product, 'Perler Beads Pattern Generator', '拼豆底稿生成器'],
        description: brand.description,
        inLanguage: brand.inLanguage,
      },
      {
        '@type': 'WebApplication',
        '@id': `${ORIGIN}#app`,
        name: siteName,
        url: ORIGIN,
        applicationCategory: 'DesignApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript',
        inLanguage: brand.inLanguage,
        isAccessibleForFree: true,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'CNY',
          availability: 'https://schema.org/InStock',
        },
        // 复用 og 图而不是 public/manifest.json 里的 screenshots —— 后两个文件根本不存在
        // （待办 K-01），照抄进 JSON-LD 等于给 Google 一个必 404 的图片地址。
        screenshot: {
          '@type': 'ImageObject',
          url: abs(brand.ogImage),
          width: brand.ogImageWidth,
          height: brand.ogImageHeight,
        },
        featureList: [
          '上传照片自动像素化',
          '五套拼豆品牌色号自动匹配',
          '逐格标注色号与用豆数量',
          'PNG / CSV 图纸导出与打印',
          '在线施工指引与拼豆进度',
        ],
        dateModified: brand.seoUpdatedAt,
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      // 转义 `<`：否则文案里一旦出现 `</script>` 就会把这段脚本就地截断
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph).replace(/</g, '\\u003c') }}
    />
  );
}
