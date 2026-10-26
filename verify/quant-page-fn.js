// 注入浏览器执行 v3：真实模式的「最小平均色差」选色 + 去杂点变体
// 由 verify/quant-real-photos.mjs 注入

const STRATS = {
  exactMode(px) {
    const cnt = new Map(); let best = null, bn = 0;
    for (const p of px) {
      const k = `${p[0]},${p[1]},${p[2]}`;
      const c = (cnt.get(k) || 0) + 1; cnt.set(k, c);
      if (c > bn) { bn = c; best = p; }
    }
    return best || [0, 0, 0];
  },
  srgbMean(px) {
    let r = 0, g = 0, b = 0;
    for (const p of px) { r += p[0]; g += p[1]; b += p[2]; }
    return [r / px.length, g / px.length, b / px.length];
  },
  oklabMean(px) {
    let L = 0, A = 0, B = 0;
    for (const p of px) { const o = rgbToOklab(p[0], p[1], p[2]); L += o.l; A += o.a; B += o.b; }
    const n = px.length;
    const l_ = L / n + 0.3963377774 * (A / n) + 0.2158037573 * (B / n);
    const m_ = L / n - 0.1055613458 * (A / n) - 0.0638541728 * (B / n);
    const s_ = L / n - 0.0894841775 * (A / n) - 1.2914855480 * (B / n);
    const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
    const lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
    const enc = (v) => { v = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055; return Math.max(0, Math.min(255, Math.round(v * 255))); };
    return [enc(lr), enc(lg), enc(lb)];
  },
  binnedMode(px) {
    const cnt = new Map(); let bk = null, bn = -1;
    for (const p of px) {
      const k = `${p[0] >> 4},${p[1] >> 4},${p[2] >> 4}`;
      const c = (cnt.get(k) || 0) + 1; cnt.set(k, c);
      if (c > bn) { bn = c; bk = k; }
    }
    const [kr, kg, kb] = bk.split(',').map(Number);
    const bin = px.filter((p) => (p[0] >> 4) === kr && (p[1] >> 4) === kg && (p[2] >> 4) === kb);
    return STRATS.oklabMean(bin);
  },
  median(px) {
    return [0, 1, 2].map((i) => {
      const a = px.map((p) => p[i]).sort((x, y) => x - y);
      return a[a.length >> 1];
    });
  },
  clusterMean(px) {
    if (px.length <= 3) return px[0].slice();
    let c = [px[0], px[Math.floor(px.length / 2)], px[px.length - 1]];
    const assign = new Array(px.length).fill(0);
    for (let it = 0; it < 6; it++) {
      for (let i = 0; i < px.length; i++) {
        let bi = 0, bd = Infinity;
        for (let k = 0; k < c.length; k++) { const d = de(px[i], c[k]); if (d < bd) { bd = d; bi = k; } }
        assign[i] = bi;
      }
      const sum = c.map(() => [0, 0, 0, 0]);
      for (let i = 0; i < px.length; i++) { const s = sum[assign[i]]; s[0] += px[i][0]; s[1] += px[i][1]; s[2] += px[i][2]; s[3]++; }
      c = sum.map((s, k) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : c[k]));
    }
    const cnt = new Array(c.length).fill(0);
    for (const a of assign) cnt[a]++;
    return c[cnt.indexOf(Math.max.apply(null, cnt))];
  },
};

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
function de(c1, c2) {
  const A = rgbToOklab(c1[0], c1[1], c1[2]);
  const B = rgbToOklab(c2[0], c2[1], c2[2]);
  return Math.hypot(A.l - B.l, A.a - B.a, A.b - B.b) * 100;
}
function buildPalette(hexes) {
  return hexes.map((hex) => {
    const h = hex.replace('#', '');
    return { hex, rgb: [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)] };
  });
}
function nearestPal(rgb, pal) {
  let best = pal[0], bd = Infinity;
  for (const p of pal) { const d = de(rgb, p.rgb); if (d < bd) { bd = d; best = p; } }
  return best;
}

/**
 * 真实模式新算法：在色板里挑「使块内所有像素的平均感知色差最小」的那个珠子色。
 * 相比"先算块均值再找最近色"，它直接优化最终误差（均值色可能根本不在色板上）。
 * @param topK 先按"到块均值的距离"粗筛出 K 个候选，只在这 K 个里精算（性能）
 */
function argminMeanDE(px, pal, avgRgb, topK) {
  const cands = pal
    .map((p) => ({ p, d: de(avgRgb, p.rgb) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, topK)
    .map((x) => x.p);
  // 预计算块内像素的 Oklab，避免在候选循环里重复 cbrt
  const labs = px.map((q) => rgbToOklab(q[0], q[1], q[2]));
  let best = cands[0], bd = Infinity;
  for (const c of cands) {
    const co = rgbToOklab(c.rgb[0], c.rgb[1], c.rgb[2]);
    let s = 0;
    for (const o of labs) {
      const dl = co.l - o.l, da = co.a - o.a, db = co.b - o.b;
      s += dl * dl + da * da + db * db;
    }
    const m = s / px.length;
    if (m < bd) { bd = m; best = c; }
  }
  return best;
}

/**
 * 全局 posterize：先把整幅图（按格取色后）在 Oklab 里聚成 K 个中心，
 * 再把每格映射到最近的中心 → 得到"像素画"式的有限调色板。
 * K 越小色块越大越平。
 */
function posterize(grid, palByHex, K) {
  const uniq = [...new Set(grid.flat().filter(Boolean))];
  if (uniq.length <= K) return grid;
  const labs = uniq.map((h) => {
    const r = palByHex.get(h).rgb;
    const o = rgbToOklab(r[0], r[1], r[2]);
    return { h, l: o.l, a: o.a, b: o.b };
  });
  // k-means++ 风格的确定性初始化：按亮度分位取种子
  const sorted = [...labs].sort((x, y) => x.l - y.l);
  let centers = [];
  for (let i = 0; i < K; i++) centers.push(sorted[Math.floor((i + 0.5) * sorted.length / K)]);
  let assign = new Array(labs.length).fill(0);
  for (let it = 0; it < 12; it++) {
    for (let i = 0; i < labs.length; i++) {
      let bi = 0, bd = Infinity;
      for (let k = 0; k < centers.length; k++) {
        const c = centers[k];
        const d = (labs[i].l - c.l) ** 2 + (labs[i].a - c.a) ** 2 + (labs[i].b - c.b) ** 2;
        if (d < bd) { bd = d; bi = k; }
      }
      assign[i] = bi;
    }
    const sum = centers.map(() => ({ l: 0, a: 0, b: 0, n: 0 }));
    for (let i = 0; i < labs.length; i++) {
      const s = sum[assign[i]];
      s.l += labs[i].l; s.a += labs[i].a; s.b += labs[i].b; s.n++;
    }
    centers = centers.map((c, k) => (sum[k].n ? { l: sum[k].l / sum[k].n, a: sum[k].a / sum[k].n, b: sum[k].b / sum[k].n } : c));
  }
  // 每个簇的代表 = 簇内最接近中心的真实珠子色（保证输出全是可买色号）
  const rep = centers.map((c, k) => {
    let best = null, bd = Infinity;
    for (let i = 0; i < labs.length; i++) {
      if (assign[i] !== k) continue;
      const d = (labs[i].l - c.l) ** 2 + (labs[i].a - c.a) ** 2 + (labs[i].b - c.b) ** 2;
      if (d < bd) { bd = d; best = labs[i].h; }
    }
    return best;
  }).filter(Boolean);
  const repSet = new Set(rep);
  // 网格重映射：每格 → 最近的簇代表色
  const centersByHex = rep.map((h) => {
    const r = palByHex.get(h).rgb; const o = rgbToOklab(r[0], r[1], r[2]);
    return { h, l: o.l, a: o.a, b: o.b };
  });
  const map = new Map();
  for (const h of uniq) {
    const r = palByHex.get(h).rgb; const o = rgbToOklab(r[0], r[1], r[2]);
    let best = null, bd = Infinity;
    for (const c of centersByHex) {
      const d = (o.l - c.l) ** 2 + (o.a - c.a) ** 2 + (o.b - c.b) ** 2;
      if (d < bd) { bd = d; best = c.h; }
    }
    map.set(h, best);
  }
  return grid.map((row) => row.map((c) => (c && map.has(c) ? map.get(c) : c)));
}

function mergeColors(grid, palByHex, threshold) {
  if (!threshold) return grid;
  const cnt = new Map();
  for (const row of grid) for (const c of row) if (c) cnt.set(c, (cnt.get(c) || 0) + 1);
  const byFreq = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
  const replaced = new Set();
  const map = new Map();
  for (let i = 0; i < byFreq.length; i++) {
    const cur = byFreq[i];
    if (replaced.has(cur)) continue;
    const cr = palByHex.get(cur).rgb;
    for (let j = i + 1; j < byFreq.length; j++) {
      const low = byFreq[j];
      if (replaced.has(low)) continue;
      if (de(cr, palByHex.get(low).rgb) < threshold) { replaced.add(low); map.set(low, cur); }
    }
  }
  return grid.map((row) => row.map((c) => (c && map.has(c) ? map.get(c) : c)));
}

/** 去杂点变体：
 *  mode='majority'  3/4 邻居同色才替换（现行）
 *  mode='island'    只清「四邻全是异色」的孤岛格（更保守，不动边缘）
 */
function despeckle(grid, mode, globalFreq, islandMaxFreq) {
  const M = grid.length, N = grid[0].length;
  const out = grid.map((r) => r.slice());
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const c = out[j][i];
      if (!c) continue;
      const nb = [];
      if (j > 0 && out[j - 1][i]) nb.push(out[j - 1][i]);
      if (j < M - 1 && out[j + 1][i]) nb.push(out[j + 1][i]);
      if (i > 0 && out[j][i - 1]) nb.push(out[j][i - 1]);
      if (i < N - 1 && out[j][i + 1]) nb.push(out[j][i + 1]);
      if (!nb.length) continue;
      if (mode === 'island' || mode === 'islandLowFreq') {
        if (mode === 'islandLowFreq') {
          // 只清「全局出现次数很少」的孤岛（真噪点），保留稀有但成片的颜色
          const freq = globalFreq || new Map();
          if ((freq.get(c) || 0) > (islandMaxFreq || 3)) continue;
        }
        if (nb.every((x) => x !== c)) {
          const tally = new Map();
          for (const x of nb) tally.set(x, (tally.get(x) || 0) + 1);
          let best = null, bn = 0;
          for (const [k, v] of tally) if (v > bn) { bn = v; best = k; }
          if (best) out[j][i] = best;
        }
      } else {
        if (nb.length < 3) continue;
        const tally = new Map();
        for (const x of nb) tally.set(x, (tally.get(x) || 0) + 1);
        let best = null, bn = 0;
        for (const [k, v] of tally) if (v > bn) { bn = v; best = k; }
        if (best && best !== c && bn >= 3) out[j][i] = best;
      }
    }
  }
  return out;
}

function runPipeline(data, W, H, N, M, hexes, opts) {
  const pal = buildPalette(hexes);
  const palByHex = new Map(pal.map((p) => [p.hex, p]));
  const t0 = performance.now();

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
      let hex;
      if (opts.strat === 'argminDE') {
        const avg = STRATS.oklabMean(px);
        hex = argminMeanDE(px, pal, avg, opts.topK || 32).hex;
      } else {
        hex = nearestPal(STRATS[opts.strat](px), pal).hex;
      }
      row.push(hex);
      let L = 0; for (const p of px) L += rgbToOklab(p[0], p[1], p[2]).l;
      rowL.push(L / px.length);
    }
    grid.push(row); cellPix.push(rowPix); cellL.push(rowL);
  }
  if (opts.posterizeK) grid = posterize(grid, palByHex, opts.posterizeK);
  if (opts.merge) grid = mergeColors(grid, palByHex, opts.merge);
  if (opts.despeckle) {
    const passes = opts.passes || 1;
    for (let pi = 0; pi < passes; pi++) {
      const gf = new Map(); for (const r of grid) for (const c of r) if (c) gf.set(c, (gf.get(c)||0)+1);
      grid = despeckle(grid, opts.despeckle, gf, opts.islandMaxFreq);
    }
  }

  const colorSet = new Set(grid.flat().filter(Boolean));
  let isolated = 0, cells = 0, edges = 0, edgePairs = 0;
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const c = grid[j][i]; if (!c) continue;
    cells++;
    const nb = [];
    if (grid[j]?.[i - 1]) nb.push(grid[j][i - 1]);
    if (grid[j]?.[i + 1]) nb.push(grid[j][i + 1]);
    if (grid[j - 1]?.[i]) nb.push(grid[j - 1][i]);
    if (grid[j + 1]?.[i]) nb.push(grid[j + 1][i]);
    if (nb.length && nb.every((x) => x !== c)) isolated++;
    if (i < N - 1 && grid[j][i + 1]) { edgePairs++; if (grid[j][i + 1] !== c) edges++; }
    if (j < M - 1 && grid[j + 1][i]) { edgePairs++; if (grid[j + 1][i] !== c) edges++; }
  }
  let sum = 0, cnt = 0;
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const px = cellPix[j][i], c = grid[j][i];
    if (!px.length || !c) continue;
    const r = palByHex.get(c).rgb;
    for (const q of px) { sum += de(r, q); cnt++; }
  }
  const avgDE = cnt ? sum / cnt : 0;
  const rl = [], ol = [];
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    if (!grid[j][i]) continue;
    const r = palByHex.get(grid[j][i]).rgb;
    rl.push(rgbToOklab(r[0], r[1], r[2]).l); ol.push(cellL[j][i]);
  }
  const corr = (a, b) => {
    const n = a.length; if (n < 2) return 0;
    const ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
    return da && db ? num / Math.sqrt(da * db) : 0;
  };
  return {
    colors: colorSet.size, isolated,
    isolatedPct: cells ? (isolated / cells) * 100 : 0,
    edgeRatio: edgePairs ? (edges / edgePairs) * 100 : 0,
    avgDE, detail: corr(rl, ol),
    ms: performance.now() - t0,
    grid,
  };
}
