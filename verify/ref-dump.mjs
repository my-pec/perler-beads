/**
 * 从参考站 bundle 里抽结构用的小工具：
 *   node verify/ref-dump.mjs <file> <start> <end>
 * 输出两段：① 区间原文（写到 <file>.region.txt）② 区间里的中文字符串（手动扫描引号，不用正则）
 */
import fs from 'node:fs';
import { ensureRefBundle } from './ref-bundle.mjs';

const file = process.argv[2] || 'verify/ref-page.js';
const start = Number(process.argv[3] || 0);
const end = Number(process.argv[4] || 0);
const src = fs.readFileSync(await ensureRefBundle(file), 'utf8');
const seg = src.slice(start, end);

fs.writeFileSync(file + '.region.txt', seg);

const out = [];
for (let i = 0; i < seg.length; i++) {
  const q = seg[i];
  if (q !== '"' && q !== "'") continue;
  let j = i + 1;
  let buf = '';
  while (j < seg.length && seg[j] !== q) {
    if (seg[j] === '\\') {
      j++;
      continue;
    }
    buf += seg[j];
    if (buf.length > 80) break;
    j++;
  }
  if (buf.length && buf.length <= 80 && /[\u4e00-\u9fa5]/.test(buf)) out.push(buf);
  i = j;
}
console.log([...new Set(out)].join(' | '));
