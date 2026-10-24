#!/usr/bin/env node
/**
 * 缩略图编码的自测 + 视觉核对。
 *
 *   node scripts/preview-selftest.mjs
 *
 * 1) 断言编码/解码的尺寸、往返、空白、调色板上限、格式校验
 * 2) 生成 verify/preview-check.html（左：58×58 原图；右：32×32 缩略图放大）
 *    再用 Chrome 截图人工核对「缩略图有没有把图形画糊/画错」
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  buildPreview,
  decodePreview,
  isValidPreview,
  PREVIEW_ALPHABET,
  PREVIEW_MAX_COLORS,
} from '../src/lib/preview.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

let pass = 0;
let fail = 0;

function check(name, cond, detail = '') {
  if (cond) {
    pass++;
    console.log(`  [PASS] ${name}${detail ? '  ' + detail : ''}`);
  } else {
    fail++;
    console.log(`  [FAIL] ${name}  ${detail}`);
  }
}

/** 造一张 58×58 的心形拼豆图，外面一圈是外部（空白） */
function makeHeart(size = 58) {
  const palette = ['#e11d48', '#be123c', '#fb7185', '#fecdd3'];
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = [];
    for (let x = 0; x < size; x++) {
      // 映射到 [-1.3, 1.3]
      const nx = ((x + 0.5) / size) * 2.6 - 1.3;
      const ny = -(((y + 0.5) / size) * 2.6 - 1.3) + 0.15;
      const t = nx * nx + ny * ny - 1;
      const inside = t * t * t - nx * nx * ny * ny * ny <= 0;
      if (!inside) {
        row.push({ isExternal: true });
      } else {
        // 用坐标决定深浅，制造层次
        const shade = Math.min(3, Math.max(0, Math.floor((ny + 1.3) * 1.6)));
        row.push({ color: palette[shade] });
      }
    }
    rows.push(row);
  }
  return rows;
}

console.log('=== 1. 基础编码 ===');
const heart = makeHeart(58);
console.log(`  源图：${heart[0].length}×${heart.length}`);

const pv = buildPreview(heart, 32);
check('buildPreview 返回对象', !!pv);
check('缩略图边长 ≤ 32', pv.w <= 32 && pv.h <= 32, `${pv.w}×${pv.h}`);
check('保持宽高比（方形图仍为方形）', pv.w === pv.h, `${pv.w}×${pv.h}`);
check('c 长度 = w×h', pv.c.length === pv.w * pv.h, `${pv.c.length}`);
check('调色板 ≤ 64', pv.p.length <= PREVIEW_MAX_COLORS, `colors=${pv.p.length}`);
check('v = 1', pv.v === 1);
const json = JSON.stringify(pv);
const bytes = new TextEncoder().encode(json).length;
check('编码后体积 < 4KB', bytes < 4096, `${bytes} 字节`);
check('isValidPreview 认可自己生成的', isValidPreview(pv));

console.log('\n=== 2. 解码往返 ===');
const dec = decodePreview(pv);
check('解码尺寸一致', dec.w === pv.w && dec.h === pv.h);
const nonNull = dec.colors.flat().filter(Boolean).length;
const blanks = dec.colors.flat().filter((c) => c === null).length;
check('有颜色格子 > 0', nonNull > 0, `colored=${nonNull} blank=${blanks}`);
check('存在空白格子（外部区域）', blanks > 0, `blank=${blanks}`);
check(
  '解出的颜色都在调色板里',
  dec.colors.flat().every((c) => c === null || pv.p.includes(c))
);

// 中心点应该被填充（心形中心是实心的）
const center = dec.colors[Math.floor(dec.h / 2)][Math.floor(dec.w / 2)];
check('中心格有心形颜色', center !== null, `center=${center}`);

console.log('\n=== 3. 尺寸边界 ===');
const tiny = buildPreview([[{ color: '#ff0000' }]], 32);
check('1×1 图不崩', tiny && tiny.w === 1 && tiny.h === 1 && tiny.c.length === 1);

const wide = buildPreview(
  Array.from({ length: 58 }, () => Array.from({ length: 100 }, () => ({ color: '#123456' }))),
  32
);
check('100×58 缩到 32 宽', wide.w === 32, `w=${wide.w}`);
check('100×58 高度按比例（≈19）', Math.abs(wide.h - 19) <= 1, `h=${wide.h}`);

const smallGrid = Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => ({ color: '#00ff00' })));
const small = buildPreview(smallGrid, 32);
check('10×10 不放大', small.w === 10 && small.h === 10, `${small.w}×${small.h}`);

console.log('\n=== 4. 超过 64 色 ===');
const manyColors = Array.from({ length: 32 }, (_, y) =>
  Array.from({ length: 32 }, (_, x) => ({ color: `#${((y * 32 + x) * 2654435761 % 0xffffff).toString(16).padStart(6, '0').slice(0, 6)}` }))
);
const many = buildPreview(manyColors, 32);
check(
  '调色板被截到 64 且索引都合法',
  many.p.length <= 64 && [...many.c].every((ch) => ch === '.' || PREVIEW_ALPHABET.indexOf(ch) < many.p.length),
  `colors=${many.p.length}`
);

console.log('\n=== 5. 非法输入 ===');
check('空数组 → null', buildPreview([]) === null);
check('空行 → null', buildPreview([[]]) === null);
check('isValidPreview 拒绝 null', !isValidPreview(null));
check('isValidPreview 拒绝版本不符', !isValidPreview({ ...pv, v: 2 }));
check('isValidPreview 拒绝长度不符', !isValidPreview({ ...pv, c: pv.c.slice(1) }));
check('isValidPreview 拒绝非法字符', !isValidPreview({ ...pv, c: '!' + pv.c.slice(1) }));
check('isValidPreview 拒绝非法颜色', !isValidPreview({ ...pv, p: ['red'] }));
check('isValidPreview 拒绝超大尺寸', !isValidPreview({ ...pv, w: 200, h: 200, c: 'x'.repeat(40000) }));

console.log('\n=== 6. 生成视觉核对页 ===');
const html = renderCheckHtml(makeHeart(58), pv);
mkdirSync(path.join(root, 'verify'), { recursive: true });
const outFile = path.join(root, 'verify', 'preview-check.html');
writeFileSync(outFile, html, 'utf8');
console.log(`  写到 ${outFile}`);
console.log(`  缩略图 JSON：${bytes} 字节（${pv.w}×${pv.h}，${pv.p.length} 色）`);
console.log(`  同样内容的 200×200 PNG 大约会是 30KB，压缩比约 ${Math.round(30000 / bytes)} 倍`);

console.log(`\n──────── ${pass} 通过 / ${fail} 失败 ────────`);
process.exit(fail ? 1 : 0);

/** 左边原尺寸、右边缩略图，都按格子画，方便肉眼看差异 */
function renderCheckHtml(rows, preview) {
  const H = rows.length;
  const W = rows[0].length;
  const dec = decodePreview(preview);
  const cell = Math.max(2, Math.floor(320 / Math.max(W, H)));
  const pcell = Math.max(6, Math.floor(320 / Math.max(dec.w, dec.h)));

  const rect = (x, y, size, color) =>
    `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="${color}"/>`;

  const left = rows
    .flatMap((row, y) =>
      row.map((c, x) => (c && c.color ? rect(x * cell, y * cell, cell, c.color) : ''))
    )
    .join('');

  // 缩略图统一按 1 像素一格画，再用 svg 的宽度 / viewBox 缩放，避免坐标溢出
  const rightCells = dec.colors
    .flatMap((row, y) => row.map((c, x) => (c ? rect(x, y, 1, c) : '')))
    .join('');
  const viewBox = `0 0 ${dec.w} ${dec.h}`;

  return `<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><title>缩略图核对</title>
<style>
  body{margin:0;padding:28px;font:14px/1.6 system-ui,-apple-system,"Microsoft YaHei",sans-serif;background:#0f1220;color:#e6e8f0}
  h1{font-size:16px;margin:0 0 4px}
  .row{display:flex;gap:36px;align-items:flex-start;margin-top:20px}
  .box{background:#1a1f33;border-radius:14px;padding:16px}
  .cap{color:#9aa3bd;font-size:12px;margin-top:10px}
  svg{display:block;image-rendering:pixelated;background:#2a2f45}
  .big{background:#fff;border-radius:10px}
  code{color:#7dd3fc}
</style></head><body>
<h1>缩略图编码核对</h1>
<div class="cap">左：原始 ${W}×${H} 网格（逐格）　中：编码后解码得到的 ${dec.w}×${dec.h} 缩略图　右：列表卡片实际尺寸</div>
<div class="row">
  <div class="box">
    <svg width="${W * cell}" height="${H * cell}">${left}</svg>
    <div class="cap">原始 ${W}×${H}</div>
  </div>
  <div class="box">
    <svg width="${dec.w * pcell}" height="${dec.h * pcell}" viewBox="${viewBox}">${rightCells}</svg>
    <div class="cap">缩略图 ${dec.w}×${dec.h}（${preview.p.length} 色，${new TextEncoder().encode(JSON.stringify(preview)).length} 字节）</div>
  </div>
  <div class="box" style="max-width:260px">
    <div class="cap">列表卡片里的尺寸（120px 宽）</div>
    <svg width="120" height="${Math.round((120 * dec.h) / dec.w)}" viewBox="${viewBox}" class="big" style="margin-top:8px">${rightCells}</svg>
  </div>
</div>
<div class="cap" style="margin-top:24px">payload 预览：<code>${JSON.stringify(preview).slice(0, 220)}…</code></div>
</body></html>`;
}
