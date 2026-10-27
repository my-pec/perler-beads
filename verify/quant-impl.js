// 注入浏览器执行：与 src/utils/pixelation.ts 的生产算法逐行对应的测试版
// 由 verify/quant-ab.mjs 注入
//
// 网格表示与生产一致：cell = { key, color, isExternal }
// 生产里 key 是色号（当前色号系统）、color 是 hex；测试版用 hex 当 key（简化，不影响算法）。

function s2l(c) { const n = c / 255; return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); }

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

function oklabToRgb(o) {
  const l_ = o.l + 0.3963377774 * o.a + 0.2158037573 * o.b;
  const m_ = o.l - 0.1055613458 * o.a - 0.0638541728 * o.b;
  const s_ = o.l - 0.0894841775 * o.a - 1.2914855480 * o.b;
  const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  const lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  const enc = (v) => { v = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055; return Math.max(0, Math.min(255, Math.round(v * 255))); };
  return [enc(lr), enc(lg), enc(lb)];
}

const _labCache = new Map();
function labOf(c) {
  const k = `${c[0]},${c[1]},${c[2]}`;
  let v = _labCache.get(k);
  if (!v) { v = rgbToOklab(c[0], c[1], c[2]); _labCache.set(k, v); }
  return v;
}

function de(c1, c2) {
  const A = labOf(c1), B = labOf(c2);
  return Math.hypot(A.l - B.l, A.a - B.a, A.b - B.b) * 100;
}

function buildPalette(hexes) {
  return hexes.map((hex) => {
    const h = hex.replace('#', '');
    return { hex, rgb: [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)] };
  });
}

// ── 块内取色策略（与 pixelation.ts 一一对应）──

// 原版·卡通：精确 RGB 众数
function exactMode(pixels) {
  const cnt = new Map(); let best = null, bn = 0;
  for (const p of pixels) {
    const k = `${p[0]},${p[1]},${p[2]}`;
    const c = (cnt.get(k) || 0) + 1; cnt.set(k, c);
    if (c > bn) { bn = c; best = p; }
  }
  return best || pixels[0];
}

// 原版·真实：sRGB 均值
function srgbMean(pixels) {
  let r = 0, g = 0, b = 0;
  for (const p of pixels) { r += p[0]; g += p[1]; b += p[2]; }
  const n = pixels.length;
  return [r / n, g / n, b / n];
}

// 分箱众数
function binnedMode(pixels) {
  const cnt = new Map(); let bk = null, bn = -1;
  for (const p of pixels) {
    const k = `${p[0] >> 4},${p[1] >> 4},${p[2] >> 4}`;
    const c = (cnt.get(k) || 0) + 1; cnt.set(k, c);
    if (c > bn) { bn = c; bk = k; }
  }
  const [kr, kg, kb] = bk.split(',').map(Number);
  const bin = pixels.filter((p) => (p[0] >> 4) === kr && (p[1] >> 4) === kg && (p[2] >> 4) === kb);
  return oklabMean(bin.length ? bin : pixels);
}

// Oklab 感知均值
function oklabMean(pixels) {
  let l = 0, a = 0, b = 0;
  for (const p of pixels) { const o = labOf(p); l += o.l; a += o.a; b += o.b; }
  const n = pixels.length;
  return oklabToRgb({ l: l / n, a: a / n, b: b / n });
}

// 通道中位数
function median(pixels) {
  return [0, 1, 2].map((i) => {
    const arr = pixels.map((p) => p[i]).sort((x, y) => x - y);
    return arr[arr.length >> 1];
  });
}

// Oklab k-means(3) 最大簇均值
function clusterMean(pixels) {
  if (pixels.length <= 3) return pixels[0].slice();
  let centers = [labOf(pixels[0]), labOf(pixels[Math.floor(pixels.length / 2)]), labOf(pixels[pixels.length - 1])];
  const assign = new Array(pixels.length).fill(0);
  for (let it = 0; it < 6; it++) {
    for (let i = 0; i < pixels.length; i++) {
      const o = labOf(pixels[i]);
      let bi = 0, bd = Infinity;
      for (let k = 0; k < centers.length; k++) {
        const c = centers[k];
        const d = (o.l - c.l) ** 2 + (o.a - c.a) ** 2 + (o.b - c.b) ** 2;
        if (d < bd) { bd = d; bi = k; }
      }
      assign[i] = bi;
    }
    const sum = centers.map(() => ({ l: 0, a: 0, b: 0, n: 0 }));
    for (let i = 0; i < pixels.length; i++) {
      const s = sum[assign[i]]; const o = labOf(pixels[i]);
      s.l += o.l; s.a += o.a; s.b += o.b; s.n++;
    }
    centers = centers.map((c, k) => (sum[k].n ? { l: sum[k].l / sum[k].n, a: sum[k].a / sum[k].n, b: sum[k].b / sum[k].n } : c));
  }
  const cnt = centers.map(() => 0);
  for (const a of assign) cnt[a]++;
  let best = 0;
  for (let k = 1; k < cnt.length; k++) if (cnt[k] > cnt[best]) best = k;
  return oklabToRgb(centers[best]);
}

// 最小感知误差选色
function argminDE(pixels, pal, topK = 24) {
  if (!pal.length) return { hex: '#000000', rgb: [0, 0, 0] };
  if (!pixels.length) return pal[0];
  let l = 0, a = 0, b = 0;
  for (const p of pixels) { const o = labOf(p); l += o.l; a += o.a; b += o.b; }
  const n = pixels.length;
  const mean = { l: l / n, a: a / n, b: b / n };
  const cands = pal
    .map((p) => {
      const o = labOf(p.rgb);
      return { p, d: (o.l - mean.l) ** 2 + (o.a - mean.a) ** 2 + (o.b - mean.b) ** 2 };
    })
    .sort((x, y) => x.d - y.d)
    .slice(0, Math.max(1, Math.min(topK, pal.length)))
    .map((x) => x.p);
  const labs = pixels.map((p) => labOf(p));
  let best = cands[0], bestErr = Infinity;
  for (const c of cands) {
    const co = labOf(c.rgb);
    let sum = 0;
    for (const o of labs) sum += (co.l - o.l) ** 2 + (co.a - o.a) ** 2 + (co.b - o.b) ** 2;
    const err = sum / labs.length;
    if (err < bestErr) { bestErr = err; best = c; }
  }
  return best;
}

function nearestPal(rgb, pal) {
  let best = pal[0], bd = Infinity;
  for (const p of pal) { const d = de(rgb, p.rgb); if (d < bd) { bd = d; best = p; } }
  return best;
}

// ── CIEDE2000（精度优先的色差度量；CIELAB D65，kL=kC=kH=1）──
// 校验点（Sharma 2005 测试集）：Lab(50,2.6772,-79.7751) vs Lab(50,0,-82.7485) → 2.0425
const _cielabCache = new Map();
function labOfCIELAB(rgb) {
  const k = `${rgb[0]},${rgb[1]},${rgb[2]}`;
  const hit = _cielabCache.get(k);
  if (hit) return hit;
  const lin = (c) => { const n = c / 255; return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); };
  const r = lin(rgb[0]), g = lin(rgb[1]), b = lin(rgb[2]);
  const X = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const Y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b;
  const Z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29);
  const fx = f(X), fy = f(Y), fz = f(Z);
  const v = [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  _cielabCache.set(k, v);
  return v;
}

function de00(lab1, lab2) {
  const [L1, a1, b1] = lab1, [L2, a2, b2] = lab2;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cb = (C1 + C2) / 2;
  const Cb7 = Math.pow(Cb, 7);
  const G = 0.5 * (1 - Math.sqrt(Cb7 / (Cb7 + Math.pow(25, 7))));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const hue = (a, b) => (a === 0 && b === 0 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360);
  const h1p = hue(a1p, b1), h2p = hue(a2p, b2);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp;
  if (C1p * C2p === 0) dhp = 0;
  else if (Math.abs(h2p - h1p) <= 180) dhp = h2p - h1p;
  else dhp = h2p - h1p > 180 ? h2p - h1p - 360 : h2p - h1p + 360;
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * Math.PI) / 360);
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp;
  if (C1p * C2p === 0) hbp = h1p + h2p;
  else if (Math.abs(h1p - h2p) <= 180) hbp = (h1p + h2p) / 2;
  else if (h1p + h2p < 360) hbp = (h1p + h2p + 360) / 2;
  else hbp = (h1p + h2p - 360) / 2;
  const T = 1 - 0.17 * Math.cos(((hbp - 30) * Math.PI) / 180)
    + 0.24 * Math.cos(((2 * hbp) * Math.PI) / 180)
    + 0.32 * Math.cos(((3 * hbp + 6) * Math.PI) / 180)
    - 0.20 * Math.cos(((4 * hbp - 63) * Math.PI) / 180);
  const dTheta = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
  const Cbp7 = Math.pow(Cbp, 7);
  const RC = 2 * Math.sqrt(Cbp7 / (Cbp7 + Math.pow(25, 7)));
  const SL = 1 + (0.015 * Math.pow(Lbp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbp - 50, 2));
  const SC = 1 + 0.045 * Cbp;
  const SH = 1 + 0.015 * Cbp * T;
  const RT = -Math.sin((2 * dTheta * Math.PI) / 180) * RC;
  return Math.sqrt(
    Math.pow(dLp / SL, 2) + Math.pow(dCp / SC, 2) + Math.pow(dHp / SH, 2)
    + RT * (dCp / SC) * (dHp / SH)
  );
}

function nearestPalDe00(rgb, pal) {
  const lab = labOfCIELAB(rgb);
  let best = pal[0], bd = Infinity;
  for (const p of pal) { const d = de00(lab, labOfCIELAB(p.rgb)); if (d < bd) { bd = d; best = p; } }
  return best;
}

// ── 边缘感知：像素权重 = 1/(1+4g²)，g 是归一化局部亮度梯度 ──
// 取「平坦区域」的颜色而不是整块平均，避免描边/高光把肤色拉灰。
function edgeAwareMean(pixels) {
  let l = 0, a = 0, b = 0, wsum = 0;
  for (const p of pixels) {
    const w = p[3] == null ? 1 : p[3];
    const o = labOf(p);
    l += o.l * w; a += o.a * w; b += o.b * w; wsum += w;
  }
  if (!wsum) return oklabMean(pixels);
  return oklabToRgb({ l: l / wsum, a: a / wsum, b: b / wsum });
}

// ── 线条保护：检出「墨线」格就贴线色，否则退回边缘感知 ──
// 只认双峰形态（暗部 18%~55% 且与整体亮度差 > 0.22），避免把阴影当描边。
function lineGuard(pixels) {
  const n = pixels.length;
  if (!n) return [0, 0, 0];
  let darkN = 0, dl = 0, da = 0, db = 0, allL = 0;
  for (const p of pixels) {
    const o = labOf(p);
    allL += o.l;
    if (o.l < 0.32) { darkN++; dl += o.l; da += o.a; db += o.b; }
  }
  const frac = darkN / n;
  const meanL = allL / n;
  if (darkN && frac >= 0.18 && frac <= 0.55 && meanL - dl / darkN > 0.22) {
    return oklabToRgb({ l: dl / darkN, a: da / darkN, b: db / darkN });
  }
  return edgeAwareMean(pixels);
}

// ── 自适应 K：Heckbert 1982 的误差停止准则（与生产 pixelation.ts 同一套公式）──
// 每次切分后，若「SSE 下降量 / 全图总 SSE」低于 EPS 就停，让 K 由内容决定。
function weightedLabCenter(pts) {
  let l = 0, a = 0, b = 0, w = 0;
  for (const p of pts) { l += p.l * p.w; a += p.a * p.w; b += p.b * p.w; w += p.w; }
  return w > 0 ? { l: l / w, a: a / w, b: b / w } : { l: 0, a: 0, b: 0 };
}
function weightedLabSse(pts, c) {
  let s = 0;
  for (const p of pts) {
    const dl = p.l - c.l, da = p.a - c.a, db = p.b - c.b;
    s += (dl * dl + da * da + db * db) * p.w;
  }
  return s;
}
function labChan(p, ch) { return ch === 0 ? p.l : ch === 1 ? p.a : p.b; }
function widestLabChannel(pts) {
  let channel = 0, best = -1;
  for (const ch of [0, 1, 2]) {
    let w = 0, mean = 0;
    for (const p of pts) { w += p.w; mean += labChan(p, ch) * p.w; }
    if (w <= 0) continue;
    mean /= w;
    let vsum = 0;
    for (const p of pts) { const d = labChan(p, ch) - mean; vsum += d * d * p.w; }
    const variance = vsum / w;
    if (variance > best) { best = variance; channel = ch; }
  }
  return channel;
}
function heckbertBoxesLab(pts, kMax, eps, kMin) {
  if (!pts.length) return [];
  const boxes = [pts.slice()];
  let totalSse = weightedLabSse(pts, weightedLabCenter(pts));
  const limit = Math.min(kMax, Math.max(2, pts.length));
  while (boxes.length < limit) {
    let bi = -1, bs = 0;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].length < 2) continue;
      const sse = weightedLabSse(boxes[i], weightedLabCenter(boxes[i]));
      if (sse > bs) { bs = sse; bi = i; }
    }
    if (bi < 0) break;
    const box = boxes[bi];
    const ch = widestLabChannel(box);
    box.sort((x, y) => labChan(x, ch) - labChan(y, ch));
    const total = box.reduce((s, p) => s + p.w, 0);
    if (total <= 0) break;
    let acc = 0, cut = 1;
    for (let i = 0; i < box.length; i++) {
      acc += box[i].w;
      if (acc >= total / 2) { cut = Math.max(1, Math.min(box.length - 1, i + 1)); break; }
    }
    const left = box.slice(0, cut), right = box.slice(cut);
    const parentSse = weightedLabSse(box, weightedLabCenter(box));
    const newSse = weightedLabSse(left, weightedLabCenter(left)) + weightedLabSse(right, weightedLabCenter(right));
    const gain = parentSse - newSse;
    if (boxes.length >= kMin && (totalSse <= 0 || gain / totalSse < eps)) break;
    boxes.splice(bi, 1, left, right);
    totalSse = Math.max(0, totalSse - gain);
  }
  return boxes;
}

// ── 全局调色板 A：对全图「格均色」跑 k-means++，再把簇心映射回豆色板 ──
// 参考站/竞品都是逐格独立映射；全局聚类能把整张图的用色压下来（省豆、不串色）。
function buildGlobalKMeans(pts, pal, fixedK) {
  if (!pts.length) return pal.slice(0, 1);
  const K = fixedK
    ? Math.max(2, Math.min(fixedK, pts.length))
    : Math.max(2, Math.min(Math.min(heckbertBoxesLab(pts, 64, 0.02, 8).length, 32), pts.length));
  const d2 = (p, c) => (p.l - c.l) ** 2 + (p.a - c.a) ** 2 + (p.b - c.b) ** 2;
  const centers = [weightedLabCenter(pts)];
  // 确定性 k-means++：每次挑「到最近中心最远（按权重）」的格均色
  while (centers.length < K) {
    let best = null, bd = -1;
    for (const p of pts) {
      let m = Infinity;
      for (const c of centers) m = Math.min(m, d2(p, c));
      const s = m * p.w;
      if (s > bd) { bd = s; best = p; }
    }
    centers.push({ l: best.l, a: best.a, b: best.b, w: best.w });
  }
  for (let it = 0; it < 12; it++) {
    const acc = centers.map(() => ({ l: 0, a: 0, b: 0, w: 0 }));
    for (const p of pts) {
      let bi = 0, bdist = Infinity;
      for (let i = 0; i < centers.length; i++) {
        const d = d2(p, centers[i]);
        if (d < bdist) { bdist = d; bi = i; }
      }
      const a = acc[bi];
      a.l += p.l * p.w; a.a += p.a * p.w; a.b += p.b * p.w; a.w += p.w;
    }
    for (let i = 0; i < centers.length; i++) {
      if (acc[i].w) centers[i] = { l: acc[i].l / acc[i].w, a: acc[i].a / acc[i].w, b: acc[i].b / acc[i].w };
    }
  }
  const hexes = new Set();
  for (const c of centers) hexes.add(nearestPal(oklabToRgb(c), pal).hex);
  return [...hexes].map((h) => pal.find((p) => p.hex === h));
}

// ── 全局调色板 B：median-cut（Heckbert 1982），在 Oklab 格均色上按权重切分 ──
function buildMedianCut(pts, pal, fixedK) {
  if (!pts.length) return pal.slice(0, 1);
  const boxes = fixedK
    ? heckbertBoxesLab(pts, fixedK, 0, 2)
    : heckbertBoxesLab(pts, 64, 0.02, 8);
  const hexes = new Set();
  for (const b of boxes) {
    const c = weightedLabCenter(b);
    hexes.add(nearestPal(oklabToRgb(c), pal).hex);
  }
  return [...hexes].map((h) => pal.find((p) => p.hex === h));
}

const STRATS = { exactMode, srgbMean, binnedMode, oklabMean, median, clusterMean, edgeAwareMean, lineGuard };

// ── 生产算法：全局颜色合并 ──
function mergeColors(grid, palByKey, threshold) {
  if (!threshold) return grid;
  const cnt = new Map();
  for (const row of grid) for (const c of row) if (c && !c.isExternal) cnt.set(c.key, (cnt.get(c.key) || 0) + 1);
  const byFreq = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
  const replaced = new Set();
  const map = new Map();
  for (let i = 0; i < byFreq.length; i++) {
    const cur = byFreq[i];
    if (replaced.has(cur)) continue;
    const cr = palByKey.get(cur).rgb;
    for (let j = i + 1; j < byFreq.length; j++) {
      const low = byFreq[j];
      if (replaced.has(low)) continue;
      if (de(cr, palByKey.get(low).rgb) < threshold) { replaced.add(low); map.set(low, cur); }
    }
  }
  return grid.map((row) => row.map((c) => (c && !c.isExternal && map.has(c.key) ? { key: map.get(c.key), color: palByKey.get(map.get(c.key)).hex, isExternal: false } : c)));
}

// ── 实验：去杂点（按空间邻接改色；生产里目前没有这一步）──
// mode='islandLowFreq' 只清「全局出现 ≤ islandMaxFreq 次」的孤岛（保守）
// mode='island'        清所有四邻全异色的孤岛
// mode='majority'      四个邻居里 ≥3 个同色才替换（力度最大）
function despeckleGrid(grid, palByKey, mode, islandMaxFreq) {
  if (!mode) return grid;
  const M = grid.length, N = grid[0].length;
  const freq = new Map();
  for (const row of grid) for (const c of row) if (c && !c.isExternal) freq.set(c.key, (freq.get(c.key) || 0) + 1);
  const out = grid.map((row) => row.slice());
  const put = (j, i, key) => { out[j][i] = { key, color: palByKey.get(key).hex, isExternal: false }; };
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const c = out[j][i];
      if (!c || c.isExternal) continue;
      const nb = [];
      if (j > 0 && out[j - 1][i] && !out[j - 1][i].isExternal) nb.push(out[j - 1][i].key);
      if (j < M - 1 && out[j + 1][i] && !out[j + 1][i].isExternal) nb.push(out[j + 1][i].key);
      if (i > 0 && out[j][i - 1] && !out[j][i - 1].isExternal) nb.push(out[j][i - 1].key);
      if (i < N - 1 && out[j][i + 1] && !out[j][i + 1].isExternal) nb.push(out[j][i + 1].key);
      if (!nb.length) continue;
      const tally = new Map();
      for (const k of nb) tally.set(k, (tally.get(k) || 0) + 1);
      let best = null, bn = 0;
      for (const [k, v] of tally) if (v > bn) { bn = v; best = k; }
      if (mode === 'majority') {
        if (nb.length < 3 || best === c.key || bn < 3) continue;
        put(j, i, best);
      } else {
        if (mode === 'islandLowFreq' && (freq.get(c.key) || 0) > (islandMaxFreq || 3)) continue;
        if (nb.every((k) => k !== c.key)) put(j, i, best);
      }
    }
  }
  return out;
}

/**
 * 格子尺度的 SSIM：把原图降采样到 N×M 的格均亮度图，
 * 和量化后的 N×M 网格图比结构相似度。
 * 不能拿整幅原图和网格比 —— 那测的是缩放而不是量化质量。
 */
function ssimAtCellScale(cellPix, grid, palByKey, N, M) {
  const win = 7;
  const C1 = 1, C2 = 9; // L×100 标度下的标准常量
  const orig = new Float64Array(N * M);
  const quant = new Float64Array(N * M);
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const px = cellPix[j][i];
      let so = 0;
      for (const q of px) so += labOf(q).l;
      orig[j * N + i] = px.length ? (so / px.length) * 100 : 0;
      const c = grid[j][i];
      quant[j * N + i] = c ? labOf(palByKey.get(c.key).rgb).l * 100 : 0;
    }
  }
  const half = win >> 1;
  let total = 0, count = 0;
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, n = 0;
      for (let dj = -half; dj <= half; dj++) {
        for (let di = -half; di <= half; di++) {
          const jj = j + dj, ii = i + di;
          if (jj < 0 || jj >= M || ii < 0 || ii >= N) continue;
          const a = orig[jj * N + ii], b = quant[jj * N + ii];
          sx += a; sy += b; sxx += a * a; syy += b * b; sxy += a * b; n++;
        }
      }
      if (n < 2) continue;
      const mx = sx / n, my = sy / n;
      const vx = sxx / n - mx * mx;
      const vy = syy / n - my * my;
      const vxy = sxy / n - mx * my;
      total += ((2 * mx * my + C1) * (2 * vxy + C2)) / ((mx * mx + my * my + C1) * (vx + vy + C2));
      count++;
    }
  }
  return count ? total / count : 0;
}

/**
 * 跑一种策略的全流水线，返回指标 + 网格。
 * opts: { strat, merge, despeckle, topK }
 */
function runStrategy(data, W, H, N, M, hexes, opts) {
  const t0 = performance.now();
  const pal = buildPalette(hexes);
  const palByKey = new Map(pal.map((p) => [p.hex, p]));

  // 亮度 + 局部梯度（全部算法共用，只算一次）
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const k = i * 4;
    lum[i] = (0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]) / 255;
  }
  const grad = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const xm = x > 0 ? x - 1 : x, xp = x < W - 1 ? x + 1 : x;
    const ym = y > 0 ? y - 1 : y, yp = y < H - 1 ? y + 1 : y;
    grad[y * W + x] = Math.min(1, Math.abs(lum[y * W + xp] - lum[y * W + xm]) + Math.abs(lum[yp * W + x] - lum[ym * W + x]));
  }

  // 第一遍：切格、收集像素（第 4 位是边缘权重）
  const cellPix = [], cellL = [], cellMean = [], cellMeanRgb = [];
  for (let j = 0; j < M; j++) {
    const rowPix = [], rowL = [], rowMean = [], rowMeanRgb = [];
    for (let i = 0; i < N; i++) {
      const x0 = Math.floor((i * W) / N), x1 = Math.min(W, Math.ceil(((i + 1) * W) / N));
      const y0 = Math.floor((j * H) / M), y1 = Math.min(H, Math.ceil(((j + 1) * H) / M));
      const px = [];
      let sr = 0, sg = 0, sb = 0, sl = 0, sa = 0, sbb = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const k = (y * W + x) * 4;
        if (data[k + 3] < 128) continue;
        const g = grad[y * W + x];
        const w = 1 / (1 + 4 * g * g);
        px.push([data[k], data[k + 1], data[k + 2], w]);
        sr += data[k]; sg += data[k + 1]; sb += data[k + 2];
        const o = labOf([data[k], data[k + 1], data[k + 2]]);
        sl += o.l; sa += o.a; sbb += o.b;
      }
      const n = px.length;
      rowPix.push(px);
      rowMean.push(n ? { l: sl / n, a: sa / n, b: sbb / n, w: n } : null);
      rowMeanRgb.push(n ? { r: sr / n, g: sg / n, b: sb / n, w: n } : null);
      rowL.push(n ? sl / n : null);
    }
    cellPix.push(rowPix); cellL.push(rowL); cellMean.push(rowMean); cellMeanRgb.push(rowMeanRgb);
  }

  // 全局策略：先在全图上定调色板（K 由 Heckbert 停止准则按内容决定），再逐格映射
  let globalPal = null;
  if (opts.strat === 'globalKMeans') {
    globalPal = buildGlobalKMeans(cellMean.flat().filter(Boolean), pal, opts.palK);
  } else if (opts.strat === 'medianCut') {
    globalPal = buildMedianCut(cellMean.flat().filter(Boolean), pal, opts.palK);
  }

  // 第二遍：逐格取色
  let grid = [];
  for (let j = 0; j < M; j++) {
    const row = [];
    for (let i = 0; i < N; i++) {
      const px = cellPix[j][i];
      if (!px.length) { row.push(null); continue; }
      let hex;
      if (globalPal) {
        const m = cellMean[j][i];
        let best = globalPal[0], bd = Infinity;
        for (const p of globalPal) {
          const po = labOf(p.rgb);
          const d = (m.l - po.l) ** 2 + (m.a - po.a) ** 2 + (m.b - po.b) ** 2;
          if (d < bd) { bd = d; best = p; }
        }
        hex = best.hex;
      } else if (opts.strat === 'argminDE00') {
        const m = cellMeanRgb[j][i];
        hex = nearestPalDe00([m.r, m.g, m.b], pal).hex;
      } else if (opts.strat === 'argminDE') {
        hex = argminDE(px, pal, opts.topK || 24).hex;
      } else {
        hex = nearestPal(STRATS[opts.strat](px), pal).hex;
      }
      row.push({ key: hex, color: hex, isExternal: false });
    }
    grid.push(row);
  }

  if (opts.merge) grid = mergeColors(grid, palByKey, opts.merge);
  if (opts.despeckle) grid = despeckleGrid(grid, palByKey, opts.despeckle, opts.islandMaxFreq ?? 3);

  // ── 指标 ──
  const colorSet = new Set(grid.flat().filter(Boolean).map((c) => c.key));
  let isolated = 0, cells = 0, edges = 0, edgePairs = 0;
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const c = grid[j][i]; if (!c) continue;
    cells++;
    const nb = [];
    if (grid[j]?.[i - 1]) nb.push(grid[j][i - 1].key);
    if (grid[j]?.[i + 1]) nb.push(grid[j][i + 1].key);
    if (grid[j - 1]?.[i]) nb.push(grid[j - 1][i].key);
    if (grid[j + 1]?.[i]) nb.push(grid[j + 1][i].key);
    if (nb.length && nb.every((x) => x !== c.key)) isolated++;
    if (i < N - 1 && grid[j][i + 1]) { edgePairs++; if (grid[j][i + 1].key !== c.key) edges++; }
    if (j < M - 1 && grid[j + 1][i]) { edgePairs++; if (grid[j + 1][i].key !== c.key) edges++; }
  }
  let sum = 0, cnt = 0;
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const px = cellPix[j][i], c = grid[j][i];
    if (!px.length || !c) continue;
    const r = palByKey.get(c.key).rgb;
    for (const q of px) { sum += de(r, q); cnt++; }
  }
  const rl = [], ol = [];
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    if (!grid[j][i]) continue;
    const r = palByKey.get(grid[j][i].key).rgb;
    rl.push(labOf(r).l); ol.push(cellL[j][i]);
  }
  const corr = (a, b) => {
    const n = a.length; if (n < 2) return 0;
    const ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
    return da && db ? num / Math.sqrt(da * db) : 0;
  };
  const freqMap = new Map();
  for (const row of grid) for (const c of row) {
    if (c && !c.isExternal) freqMap.set(c.key, (freqMap.get(c.key) || 0) + 1);
  }
  let tailCells = 0;
  const freqHistogram = {};
  for (const v of freqMap.values()) {
    if (v <= 3) tailCells += v;
    const bucket = v <= 3 ? '<=3' : v <= 10 ? '4-10' : v <= 50 ? '11-50' : '>50';
    freqHistogram[bucket] = (freqHistogram[bucket] || 0) + 1;
  }

  return {
    colors: colorSet.size,
    isolated,
    isolatedPct: cells ? (isolated / cells) * 100 : 0,
    edgeRatio: edgePairs ? (edges / edgePairs) * 100 : 0,
    avgDE: cnt ? sum / cnt : 0,
    detail: corr(rl, ol),
    ssim: ssimAtCellScale(cellPix, grid, palByKey, N, M),
    tailPct: cells ? (tailCells / cells) * 100 : 0,
    freqHistogram,
    // 每格边长（像素）：与「2000÷100=20px」同口径，跨网格尺寸可比的采样密度
    pxPerCell: cells ? Math.sqrt((W * H) / cells) : 0,
    paletteColors: globalPal ? globalPal.length : null,
    ms: performance.now() - t0,
    grid: grid.map((row) => row.map((c) => (c ? c.color : null))),
  };
}
