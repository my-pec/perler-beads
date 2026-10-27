import type { ReactNode } from 'react';
import { pageSeo } from '@/lib/seo';

/**
 * 作品详情页（`/gallery/detail?id=xxx`）的元数据。
 *
 * 这一页**不参与收录**，原因写在它自己的文件头注释里：纯静态导出无法枚举作品 id，
 * 所以详情页是「一个固定文件 + 查询参数」的壳，去掉 ?id= 就是一片空白。
 *
 * 两处刻意不对称：
 * 1. `index: false` 但 `follow: true` —— 页本身不进索引，但页上的链接（导入画布、
 *    返回画廊）仍然值得让爬虫跟。
 * 2. canonical 指向 `/gallery` 而不是自指。被 noindex 的页面再自指 canonical 是两个
 *    互相矛盾的信号，Google 会报「已提交但被 noindex 排除」；指向列表页等于把
 *    从分享链接攒来的权重交回一个真正收录的地址。
 */
export const metadata = pageSeo({
  title: '作品详情',
  description:
    '查看这张拼豆图纸的完整色号表、逐格标注与用豆总量，并可一键导入画布继续修改。',
  path: '/gallery/detail',
  canonicalPath: '/gallery',
  robots: { index: false, follow: true },
});

export default function GalleryDetailLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <>{children}</>;
}
