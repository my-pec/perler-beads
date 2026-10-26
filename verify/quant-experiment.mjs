// 量化实验：比较「块内取代表色」的各种策略
// 用法：node verify/quant-experiment.mjs
//
// 目标：验证用户的直觉——
//   「真实」= 尽量保留原图（细腻、层次多）
//   「卡通」= 一块一块、色块干净（不追求颜色精确）
// 指标：
//   ① 色块内一致性：同一语义区域内有多少种不同珠子色（越少越"卡通"）
//   ② 保真度：结果图与原图（同样量化后的"理想"）的色差（越低越"真实"）
//   ③ 噪声/杂点：孤立单格（四周颜色都不同）的比例（发花的直接度量）

import fs from 'fs';
import path from 'path';

const root = path.resolve(process.cwd());
const mapping = JSON.parse(
  fs.readFileSync(path.join(root, 'src/app/colorSystemMapping.json'), 'utf8')
);

// ── Oklab ──
const s2l = (c) => {
  const n = c / 255;
  return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
};
function rgbToOklab(r, g, b) {
  const R = s2l(r), G = s2l(g), B = s2l(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return {
    l: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  };
}
const dE = (c1, c2) => {
  const A = rgbToOklab(c1[0], c1[1], c1[2]);
  const B = rgbToOklab(c2[0], c2[1], c2[2]);
  return Math.hypot(A.l - B.l, A.a - B.a, A.b - B.b) * 100;
};

// ── MARD 色板 ──
const palette = Object.keys(mapping).map((hex) => {
  const h = hex.replace('#', '');
  return {
    hex,
    key: mapping[hex].MARD,
    rgb: [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)],
  };
});
console.log(`MARD 色板：${palette.length} 色\n`);

function nearest(rgb) {
  let best = palette[0], bd = Infinity;
  for (const p of palette) {
    const d = dE(rgb, p.rgb);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

// ── 合成测试图 ──
// 场景 1「照片」：渐变 + 噪点（最难的情况，精确众数会退化）
// 场景 2「插画」：3 个大色块 + 边缘
function makePhoto(W, H) {
  const d = new Uint8ClampedArray(W * H * 4);
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const t = x / W, u = y / H;
      // 多色渐变背景
      let r = 40 + 180 * t;
      let g = 60 + 120 * (1 - u);
      let b = 90 + 140 * (0.5 + 0.5 * Math.sin(t * 3 + u * 2));
      // 一个圆形主体
      const dx = x - W * 0.45, dy = y - H * 0.5, rr = Math.hypot(dx, dy);
      if (rr < Math.min(W, H) * 0.28) {
        r = 220 - 60 * u; g = 70 + 40 * u; b = 60 + 30 * u;
      }
      // 噪声
      r += (rnd() - 0.5) * 26; g += (rnd() - 0.5) * 26; b += (rnd() - 0.5) * 26;
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  }
  return d;
}
function makeIllustration(W, H) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      let r, g, b;
      if (y < H * 0.55) { r = 92; g = 176; b = 220; }        // 天空
      else if (x < W * 0.5) { r = 96; g = 170; b = 84; }      // 左草
      else { r = 60; g = 140; b = 70; }                       // 右草
      const dx = x - W * 0.5, dy = y - H * 0.35;
      if (Math.hypot(dx, dy) < Math.min(W, H) * 0.16) { r = 235; g = 200; b = 70; }
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  }
  return d;
}

// ── 块内取色策略 ──
const strategies = {
  // 现状：精确 RGB 众数（照片上众数不存在 → 退化成第一个像素）
  '现状·精确众数': (px) => {
    const cnt = new Map(); let best = null, bn = 0;
    for (const p of px) {
      const k = `${p[0]},${p[1]},${p[2]}`;
      const c = (cnt.get(k) || 0) + 1; cnt.set(k, c);
      if (c > bn) { bn = c; best = p; }
    }
    return best || [0, 0, 0];
  },
  // 现状：sRGB 均值
  '现状·sRGB均值': (px) => {
    let r = 0, g = 0, b = 0;
    for (const p of px) { r += p[0]; g += p[1]; b += p[2]; }
    return [r / px.length, g / px.length, b / px.length];
  },
  // 候选 1：Oklab 均值（感知平均）
  '候选·Oklab均值': (px) => {
    let L = 0, A = 0, B = 0;
    for (const p of px) { const o = rgbToOklab(p[0], p[1], p[2]); L += o.l; A += o.a; B += o.b; }
    const n = px.length;
    const l = (L / n) ** 3, m = (A / n) ** 3, s = (B / n) ** 3;
    // 反变换
    const lr = l + 0.3963377774 * m + 0.2158037573 * s;
    const lg = l - 0.1055613458 * m - 0.0638541728 * s;
    const lb = l - 0.0894841775 * m - 1.2914855480 * s;
    const f = (v) => { v = v > 0.0031308 ? 1.055 * Math.pow(v, 1 / 2.4) - 0.055 : 12.92 * v; return Math.max(0, Math.min(255, Math.round(v * 255))); };
    return [f(lr), f(lg), f(lb)];
  },
  // 候选 2：分箱众数（把 RGB 量化到 16 级再统计众数）→ 照片上不退化
  '候选·分箱众数': (px) => {
    const cnt = new Map(); let bestKey = null, bn = -1;
    for (const p of px) {
      const k = `${p[0] >> 4},${p[1] >> 4},${p[2] >> 4}`;
      const c = (cnt.get(k) || 0) + 1; cnt.set(k, c);
      if (c > bn) { bn = c; bestKey = k; }
    }
    const [kr, kg, kb] = bestKey.split(',').map(Number);
    // 众数箱内的均值
    let r = 0, g = 0, b = 0, n = 0;
    for (const p of px) {
      if ((p[0] >> 4) === kr && (p[1] >> 4) === kg && (p[2] >> 4) === kb) { r += p[0]; g += p[1]; b += p[2]; n++; }
    }
    return [r / n, g / n, b / n];
  },
  // 候选 3：中位数（对离群像素稳健）
  '候选·通道中位数': (px) => {
    const ch = [0, 1, 2].map((i) => {
      const a = px.map((p) => p[i]).sort((x, y) => x - y);
      return a[a.length >> 1];
    });
    return ch;
  },
  // 候选 4：k-means(3) 聚类后取最大簇均值 → 平滑但保留层次
  '候选·簇内均值': (px) => {
    if (px.length <= 3) return px[0].slice();
    let c = [px[0], px[Math.floor(px.length / 2)], px[px.length - 1]];
    let assign = new Array(px.length).fill(0);
    for (let iter = 0; iter < 6; iter++) {
      for (let i = 0; i < px.length; i++) {
        let bi = 0, bd = Infinity;
        for (let k = 0; k < c.length; k++) { const d = dE(px[i], c[k]); if (d < bd) { bd = d; bi = k; } }
        assign[i] = bi;
      }
      const sum = c.map(() => [0, 0, 0, 0]);
      for (let i = 0; i < px.length; i++) {
        const s = sum[assign[i]];
        s[0] += px[i][0]; s[1] += px[i][1]; s[2] += px[i][2]; s[3]++;
      }
      c = sum.map((s) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : c[0]));
    }
    const cnt = new Array(c.length).fill(0);
    for (const a of assign) cnt[a]++;
    const k = cnt.indexOf(Math.max(...cnt));
    return c[k];
  },
};

// ── 跑一个场景 ──
function run(name, imgData, W, H, N) {
  const M = Math.round((N * H) / W);
  const rows = [];
  console.log(`\n══ ${name}  网格 ${N}×${M} ══`);

  for (const [sname, fn] of Object.entries(strategies)) {
    const grid = [];
    for (let j = 0; j < M; j++) {
      const row = [];
      for (let i = 0; i < N; i++) {
        const x0 = Math.floor((i * W) / N), x1 = Math.min(W, Math.ceil(((i + 1) * W) / N));
        const y0 = Math.floor((j * H) / M), y1 = Math.min(H, Math.ceil(((j + 1) * H) / M));
        const px = [];
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const k = (y * W + x) * 4;
          if (imgData[k + 3] >= 128) px.push([imgData[k], imgData[k + 1], imgData[k + 2]]);
        }
        row.push(px.length ? nearest(fn(px)) : null);
      }
      grid.push(row);
    }

    // 指标
    const colorSet = new Set();
    let isol = 0, total = 0;
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const c = grid[j][i]; if (!c) continue;
      colorSet.add(c.key); total++;
      const nb = [grid[j]?.[i - 1], grid[j]?.[i + 1], grid[j - 1]?.[i], grid[j + 1]?.[i]].filter(Boolean);
      if (nb.length && nb.every((n) => n.key !== c.key)) isol++;
    }
    // 保真度：与「Oklab 均值」结果的色差（作为"贴原图"的参考）
    const refGrid = [];
    for (let j = 0; j < M; j++) {
      const row = [];
      for (let i = 0; i < N; i++) {
        const x0 = Math.floor((i * W) / N), x1 = Math.min(W, Math.ceil(((i + 1) * W) / N));
        const y0 = Math.floor((j * H) / M), y1 = Math.min(H, Math.ceil(((j + 1) * H) / M));
        const px = [];
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const k = (y * W + x) * 4;
          if (imgData[k + 3] >= 128) px.push([imgData[k], imgData[k + 1], imgData[k + 2]]);
        }
        row.push(px.length ? nearest(strategies['候选·Oklab均值'](px)) : null);
      }
      refGrid.push(row);
    }
    let fid = 0, fn2 = 0;
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      if (!grid[j][i] || !refGrid[j][i]) continue;
      fid += dE([grid[j][i].r, grid[j][i].g, grid[j][i].b], [refGrid[j][i].r, refGrid[j][i].g, refGrid[j][i].b]);
      fn2++;
    }

    console.log(
      `  ${sname.padEnd(16)} 色数=${String(colorSet.size).padStart(3)}  孤立格=${String(isol).padStart(4)}(${((isol / total) * 100).toFixed(1)}%)  平均色差vs均值基准=${(fid / fn2).toFixed(2)}`
    );
    rows.push({ sname, colors: colorSet.size, iso: (isol / total) * 100, fid: fid / fn2 });
  }
  return rows;
}

const W = 400, H = 300;
run('场景1·照片（渐变+噪点+主体）', makePhoto(W, H), W, H, 40);
run('场景2·插画（大色块）', makeIllustration(W, H), W, H, 40);
run('场景3·照片·细网格', makePhoto(W, H), W, H, 80);
