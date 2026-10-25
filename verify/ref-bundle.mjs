/**
 * 取参考站首页主包（仅用于结构/文案对照，属第三方代码，**不入库**）。
 *
 * 本地没有 verify/ref-page.js 时自动从对方站点下载，
 * 这样克隆仓库的人也能直接跑对照扫描脚本。
 */
import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://perlerbeads.zippland.com';

export async function ensureRefBundle(target = 'verify/ref-page.js') {
  const abs = path.resolve(target);
  if (fs.existsSync(abs)) return abs;

  const html = await (await fetch(SITE + '/')).text();
  // 不限定纯十六进制 hash：Next 换构建器后可能变成别的字符集，过窄会静默失败
  const m = html.match(/\/_next\/static\/chunks\/app\/page-[^/"'\s]+\.js/);
  if (!m) throw new Error('没在对方首页 HTML 里找到主包路径');
  const url = SITE + m[0];

  const res = await fetch(url);
  if (!res.ok) throw new Error('下载主包失败：' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(abs, buf);
  console.log('已下载参考站主包：' + url + ' → ' + target + '（' + buf.length + ' 字节，未入库）');
  return abs;
}
