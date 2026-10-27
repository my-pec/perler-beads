/**
 * 生成全站分享图（Open Graph 1200×630）。
 *
 *   node scripts/make-og-image.cjs
 *
 * 分工：模型只出底图（scripts/og-image/bg.webp），中文一律走矢量层
 * （scripts/og-image/og-default.svg）。图像模型渲染中文经常出错字，而分享卡片上
 * 写错品牌名比没图更糟，所以这条分工不能反过来。
 *
 * 手动执行，**绝不挂进 npm run export**：SVG 转栅格依赖本机装了中文字体
 * （Microsoft YaHei / PingFang SC / Noto CJK），换台没字体的机器会静默出豆腐块，
 * 把不确定的东西留在构建链路里是最难查的一类故障。
 *
 * 产物名由脚本自己决定（og-default.png 或 og-default.jpg）—— 见下面的体积闸门。
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const BRAND = path.join(ROOT, 'src', 'config', 'brand.ts');
const BG = path.join(ROOT, 'scripts', 'og-image', 'bg.webp');
const SVG = path.join(ROOT, 'scripts', 'og-image', 'og-default.svg');
const OUT_DIR = path.join(ROOT, 'public');

const W = 1200;
const H = 630;
/** 微信/微博抓 og:image 超过约 100KB 容易丢图或裁切异常（按平台惯例收严，未逐一实测）。 */
const MAX_BYTES = 100 * 1024;

/** 从 brand.ts 里抠一个 `key: '值'` 字段，保持「品牌文案只在 brand.ts 一处」的约定。 */
function brandField(key) {
  const src = fs.readFileSync(BRAND, 'utf8');
  const m = src.match(new RegExp(`^\\s*${key}:\\s*'([^']*)'`, 'm'));
  if (!m) throw new Error(`brand.ts 里找不到字段 ${key}（应为 "  ${key}: '...',"）`);
  return m[1];
}

async function main() {
  for (const f of [BRAND, BG, SVG]) {
    if (!fs.existsSync(f)) throw new Error(`缺少输入文件：${path.relative(ROOT, f)}`);
  }

  const siteHost = new URL(brandField('siteUrl')).host;
  const svgText = fs
    .readFileSync(SVG, 'utf8')
    .replace(/\{\{NAME\}\}/g, brandField('name'))
    .replace(/\{\{PRODUCT\}\}/g, brandField('product'))
    .replace(/\{\{TAGLINE\}\}/g, brandField('tagline'))
    .replace(/\{\{HOST\}\}/g, siteHost);

  // 未替换的占位符一旦漏进成品，图上就是字面的 {{NAME}}，比糊字还难看 —— 先闸掉
  if (/\{\{[A-Z_]+\}\}/.test(svgText)) {
    throw new Error(`SVG 里有未替换的占位符：${svgText.match(/\{\{[A-Z_]+\}\}/g).join(', ')}`);
  }

  // density 288 = 4×，先按高分辨率栅格化再缩到目标尺寸，中文笔画才不会有锯齿
  const textLayer = await sharp(Buffer.from(svgText), { density: 288 })
    .resize(W, H, { fit: 'fill' })
    .png()
    .toBuffer();

  // 先试 PNG（带调色板量化）；这种照片质感的底图通常压不进 100KB，那就退 JPEG。
  // 谁赢不重要，重要的是**不能为了保持 .png 这个扩展名而偷偷放行一张超限的图**。
  // 注意编码选项要挂在 .png()/.jpeg() 上，sharp 的 toBuffer() 只认 resolveWithObject。
  const pipeline = () =>
    sharp(BG)
      .resize(W, H, { fit: 'cover', position: 'centre' })
      .composite([{ input: textLayer, top: 0, left: 0 }])
      .flatten({ background: '#ffffff' });

  const attempts = [
    { name: 'og-default.png', kind: 'png', opts: { palette: true, quality: 80, compressionLevel: 9, effort: 8 } },
    { name: 'og-default.png', kind: 'png', opts: { palette: true, quality: 60, colors: 128, compressionLevel: 9, effort: 8 } },
    { name: 'og-default.jpg', kind: 'jpeg', opts: { quality: 78, mozjpeg: true } },
    { name: 'og-default.jpg', kind: 'jpeg', opts: { quality: 68, mozjpeg: true } },
  ];

  let winner = null;
  for (const a of attempts) {
    const buf = await pipeline()[a.kind](a.opts).toBuffer();
    const kb = buf.length / 1024;
    console.log(`  ${a.name} ${a.kind === 'png' ? 'png' : 'jpg'} q=${a.opts.quality}${a.opts.colors ? ' colors=' + a.opts.colors : ''} → ${kb.toFixed(1)} KB`);
    if (buf.length <= MAX_BYTES) {
      winner = { ...a, buf };
      break;
    }
  }
  if (!winner) throw new Error(`所有编码方案都超过 ${MAX_BYTES / 1024} KB，需要减字或简化底图`);

  // JPEG 方案胜出时不能继续叫 .png —— 扩展名与真实编码不一致，微信会直接不认
  const outPath = path.join(OUT_DIR, winner.name);
  fs.writeFileSync(outPath, winner.buf);

  const meta = await sharp(outPath).metadata();
  if (meta.width !== W || meta.height !== H) {
    throw new Error(`尺寸不对：实测 ${meta.width}×${meta.height}，要求 ${W}×${H}`);
  }
  const expectType = winner.name.endsWith('.png') ? 'png' : 'jpeg';
  if (meta.format !== expectType) {
    throw new Error(`编码与扩展名不符：${winner.name} 实际是 ${meta.format}`);
  }

  console.log(`\n✔ ${path.relative(ROOT, outPath)}  ${meta.width}×${meta.height}  ${(winner.buf.length / 1024).toFixed(1)} KB  format=${meta.format}`);
  console.log('  下一步：把 src/config/brand.ts 的 ogImage / ogImageType 指向这个文件名。');
}

main().catch((e) => {
  console.error(`✖ ${e.message}`);
  process.exit(1);
});
