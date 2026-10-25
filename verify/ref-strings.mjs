/**
 * 从参考站 bundle 里抽出指定区间的中文字符串，用来还原它的面板结构。
 * 用法：node verify/ref-strings.mjs <file> [start] [end]
 */
import fs from 'node:fs';
import { ensureRefBundle } from './ref-bundle.mjs';

const file = process.argv[2] || 'verify/ref-page.js';
const start = Number(process.argv[3] || 0);
const end = Number(process.argv[4] || file.length);
const src = fs.readFileSync(await ensureRefBundle(file), 'utf8').slice(start, end);

const re = /"([^"\\]{1,60})"|'([^'\\]{1,60})'/g;
const out = [];
let m;
while ((m = re.exec(src))) {
  const v = m[1] ?? m[2];
  if (/[\u4e00-\u9fa5]/.test(v)) out.push(v);
}
console.log([...new Set(out)].join(' | '));
