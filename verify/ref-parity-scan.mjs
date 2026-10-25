/**
 * 对照扫描：参考站 bundle 里的界面文案，哪些我们还没有。
 *
 * 做法：把参考站 bundle 里所有中文字符串抠出来，逐条到我们自己的 src 里找。
 * 找不到的就列出来人工判断——这是「还差什么」最省事的证据来源。
 */
import fs from 'node:fs';
import path from 'node:path';
import { ensureRefBundle } from './ref-bundle.mjs';

const REF = process.argv[2] || 'verify/ref-page.js';
const SRC_DIR = path.resolve('src');

const src = fs.readFileSync(await ensureRefBundle(REF), 'utf8');

// 1. 抠出所有中文字符串（手写扫描，避免正则被压缩代码里的转义搞坏）
const labels = new Set();
for (let i = 0; i < src.length; i++) {
  const q = src[i];
  if (q !== '"' && q !== "'") continue;
  let j = i + 1;
  let buf = '';
  while (j < src.length && src[j] !== q) {
    if (src[j] === '\\') {
      j += 2;
      continue;
    }
    buf += src[j];
    if (buf.length > 40) break;
    j++;
  }
  if (buf.length >= 2 && buf.length <= 24 && /[\u4e00-\u9fa5]/.test(buf)) labels.add(buf);
  i = j;
}

// 2. 我们自己的源码文本
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (/\.(tsx?|ts)$/.test(e.name)) out.push(fs.readFileSync(full, 'utf8'));
  }
  return out;
}
const ours = walk(SRC_DIR).join('\n');

const missing = [];
for (const label of labels) {
  if (ours.includes(label)) continue;
  missing.push(label);
}

// 3. 过滤掉明显是数据/提示语而不是界面标签的
const NOISE = /[，。！？：；、（）()「」“”\s]/;
const candidates = missing
  .filter((s) => !NOISE.test(s))
  .filter((s) => s.length <= 12)
  .sort();

console.log(`参考站文案 ${labels.size} 条；我们源码里找不到的有 ${missing.length} 条；`);
console.log(`其中「短标签类」${candidates.length} 条：`);
for (const c of candidates) console.log('  ' + c);
