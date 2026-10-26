// 注入浏览器执行：与 src/utils/pixelation.ts + src/app/page.tsx 的生产算法逐行对应的测试版
// 由 verify/quant-acceptance.mjs 注入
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

// ── 生产算法：分箱众数（卡通模式的块内代表色）──
function binnedDominantColor(pixels) {
  const counts = new Map();
  let bestKey = '', bestCount = -1;
  for (const p of pixels) {
    const key = `${p[0] >> 4},${p[1] >> 4},${p[2] >> 4}`;
    const c = (counts.get(key) || 0) + 1;
    counts.set(key, c);
    if (c > bestCount) { bestCount = c; bestKey = key; }
  }
  const [kr, kg, kb] = bestKey.split(',').map(Number);
  let lr = 0, la = 0, lb = 0, n = 0;
  for (const p of pixels) {
    if ((p[0] >> 4) === kr && (p[1] >> 4) === kg && (p[2] >> 4) === kb) {
      const o = labOf(p); lr += o.l; la += o.a; lb += o.b; n++;
    }
  }
  if (n === 0) return pixels[0];
  return oklabToRgb({ l: lr / n, a: la / n, b: lb / n });
}

// ── 生产算法：最小感知误差选色（真实模式的块内代表色）──
function pickLowestErrorPaletteColor(pixels, palette, topK = 24) {
  if (!palette.length) return { hex: '#000000', rgb: [0, 0, 0] };
  if (!pixels.length) return palette[0];
  let lr = 0, la = 0, lb = 0;
  for (const p of pixels) { const o = labOf(p); lr += o.l; la += o.a; lb += o.b; }
  const n = pixels.length;
  const meanLab = { l: lr / n, a: la / n, b: lb / n };
  const candidates = palette
    .map((p) => {
      const o = labOf(p.rgb);
      const dl = o.l - meanLab.l, da = o.a - meanLab.a, db = o.b - meanLab.b;
      return { p, d: dl * dl + da * da + db * db };
    })
    .sort((a, b) => a.d - b.d)
    .slice(0, Math.max(1, Math.min(topK, palette.length)))
    .map((x) => x.p);
  const labs = pixels.map((p) => labOf(p));
  let best = candidates[0], bestErr = Infinity;
  for (const c of candidates) {
    const co = labOf(c.rgb);
    let sum = 0;
    for (const o of labs) {
      const dl = co.l - o.l, da = co.a - o.a, db = co.b - o.b;
      sum += dl * dl + da * da + db * db;
    }
    const meanErr = sum / labs.length;
    if (meanErr < bestErr) { bestErr = meanErr; best = c; }
  }
  return best;
}

function nearestPal(rgb, pal) {
  let best = pal[0], bd = Infinity;
  for (const p of pal) { const d = de(rgb, p.rgb); if (d < bd) { bd = d; best = p; } }
  return best;
}

// ── 生产算法：全局颜色合并（page.tsx）──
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

// ── 生产算法：去杂点（pixelation.ts 的 despeckleGrid）──
function despeckleGrid(grid, palByKey, maxDE = 15) {
  const M = grid.length;
  if (!M) return grid;
  const N = grid[0].length;
  const out = grid.map((row) => row.map((c) => ({ ...c })));
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const cell = out[j][i];
      if (!cell || cell.isExternal) continue;
      const nb = [];
      if (j > 0 && out[j - 1][i] && !out[j - 1][i].isExternal) nb.push(out[j - 1][i].key);
      if (j < M - 1 && out[j + 1][i] && !out[j + 1][i].isExternal) nb.push(out[j + 1][i].key);
      if (i > 0 && out[j][i - 1] && !out[j][i - 1].isExternal) nb.push(out[j][i - 1].key);
      if (i < N - 1 && out[j][i + 1] && !out[j][i + 1].isExternal) nb.push(out[j][i + 1].key);
      if (nb.length < 3) continue;
      const tally = new Map();
      for (const k of nb) tally.set(k, (tally.get(k) || 0) + 1);
      let bestKey = '', bestCount = 0;
      for (const [k, v] of tally) if (v > bestCount) { bestCount = v; bestKey = k; }
      if (!bestKey || bestKey === cell.key || bestCount < 3) continue;
      const pa = palByKey.get(cell.key), pb = palByKey.get(bestKey);
      if (maxDE > 0 && pa && pb && de(pa.rgb, pb.rgb) > maxDE) continue;
      const target = palByKey.get(bestKey);
      if (!target) continue;
      out[j][i] = { key: target.hex, color: target.hex, isExternal: false };
    }
  }
  return out;
}

const CARTOON_DEFAULT_MERGE_THRESHOLD = 12;
const CARTOON_DESPECKLE_MAX_DE = 15;

/**
 * 跑一种模式的全流水线，返回指标。
 * mode='cartoon' → 分箱众数 + 合并(12) + 去杂点
 * mode='real'    → 最小感知误差 + 不合并 + 不去杂点
 */
function runMode(data, W, H, N, M, hexes, mode) {
  const t0 = performance.now();
  const pal = buildPalette(hexes);
  const palByKey = new Map(pal.map((p) => [p.hex, p]));

  // 1. 块内取色
  let grid = [];
  const cellPix = [], cellL = [];
  for (let j = 0; j < M; j++) {
    const row = [], rowPix = [], rowL = [];
    for (let i = 0; i < N; i++) {
      const x0 = Math.floor((i * W) / N), x1 = Math.min(W, Math.ceil(((i + 1) * W) / N));
      const y0 = Math.floor((j * H) / M), y1 = Math.min(H, Math.ceil(((j + 1) * H) / M));
      const px = [];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const k = (y * W + x) * 4;
        if (data[k + 3] >= 128) px.push([data[k], data[k + 1], data[k + 2]]);
      }
      rowPix.push(px);
      if (!px.length) { row.push(null); rowL.push(null); continue; }
      if (mode === 'real') {
        const bead = pickLowestErrorPaletteColor(px, pal);
        row.push({ key: bead.hex, color: bead.hex, isExternal: false });
      } else {
        const bead = nearestPal(binnedDominantColor(px), pal);
        row.push({ key: bead.hex, color: bead.hex, isExternal: false });
      }
      let L = 0; for (const p of px) L += labOf(p).l;
      rowL.push(L / px.length);
    }
    grid.push(row); cellPix.push(rowPix); cellL.push(rowL);
  }

  // 2. 颜色合并（真实模式用户阈值为 0 = 不合并）
  const threshold = mode === 'cartoon' ? CARTOON_DEFAULT_MERGE_THRESHOLD : 0;
  if (threshold > 0) grid = mergeColors(grid, palByKey, threshold);

  // 3. 去杂点（只卡通模式）
  if (mode === 'cartoon') grid = despeckleGrid(grid, palByKey, CARTOON_DESPECKLE_MAX_DE);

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

  return {
    colors: colorSet.size,
    isolated,
    isolatedPct: cells ? (isolated / cells) * 100 : 0,
    edgeRatio: edgePairs ? (edges / edgePairs) * 100 : 0,
    avgDE: cnt ? sum / cnt : 0,
    detail: corr(rl, ol),
    ms: performance.now() - t0,
    grid: grid.map((row) => row.map((c) => (c ? c.color : null))),
  };
}
