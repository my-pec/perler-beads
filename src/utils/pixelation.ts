import { transparentColorData, TRANSPARENT_KEY } from './pixelEditingUtils';

// 定义像素化模式
//
// 说明（2026-10-26）：
//   Dominant / Average 是**原版**的两个模式，行为保持原样，未做任何改动：
//     Dominant「卡通」= 块内精确 RGB 众数
//     Average  「真实」= 块内 sRGB 均值
//   其余几种是为**实验对比**新增的候选算法，用户可以并排生成图片后自行挑选，
//   暂不预设哪个是"正确答案"（详见 RESEARCH-APPS-ALGO-2026-10-26.md）。
export enum PixelationMode {
  Dominant = 'dominant', // 原版·卡通：块内精确 RGB 众数
  Average = 'average',   // 原版·真实：块内 sRGB 均值
  Binned = 'binned',     // 实验：分箱众数（16 级分箱，照片上不退化）
  OklabMean = 'oklabMean', // 实验：Oklab 感知均值
  MinError = 'minError', // 实验：最小感知误差选色（直接优化块内平均色差）
  Cluster = 'cluster',   // 实验：Oklab k-means 最大簇均值
  Median = 'median',     // 实验：通道中位数
  // 2026-10-27 新增：全局调色板。先把整张图压到 24 色再逐格映射，
  // 人物/卡通实测用色只有逐格法的 1/3，色差几乎不变（见 QUANT-EXPERIMENT-2026-10-27.md）。
  GlobalKMeans = 'globalKMeans', // 实验：全图 k-means++ 子色板
  MedianCut = 'medianCut',       // 实验：全图 median-cut 子色板
}

// 定义色号系统类型
export type ColorSystem = 'MARD' | 'COCO' | '漫漫' | '盼盼' | '咪小窝';

// --- 必要的类型定义 ---
export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

interface OklabColor {
  l: number;
  a: number;
  b: number;
}

export interface PaletteColor {
  key: string;
  hex: string;
  rgb: RgbColor;
}

export interface MappedPixel {
  key: string;
  color: string;
  isExternal?: boolean;
}

// --- 辅助函数 ---

// 转换 Hex 到 RGB
export function hexToRgb(hex: string): RgbColor | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null;
}

function srgbChannelToLinear(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : Math.pow((normalized + 0.055) / 1.055, 2.4);
}

function rgbToOklab(rgb: RgbColor): OklabColor {
  const r = srgbChannelToLinear(rgb.r);
  const g = srgbChannelToLinear(rgb.g);
  const b = srgbChannelToLinear(rgb.b);

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const lRoot = Math.cbrt(l);
  const mRoot = Math.cbrt(m);
  const sRoot = Math.cbrt(s);

  return {
    l: 0.2104542553 * lRoot + 0.7936177850 * mRoot - 0.0040720468 * sRoot,
    a: 1.9779984951 * lRoot - 2.4285922050 * mRoot + 0.4505937099 * sRoot,
    b: 0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.8086757660 * sRoot,
  };
}

/**
 * Oklab 缓存容量上限。
 * 缓存只该装「色板色 + 格代表色」这类高复用色（几千条）；
 * 照片源像素几乎两两不同，走 getOklabColor 只会把 Map 撑爆且命中率≈0。
 */
const OKLAB_CACHE_MAX = 20000;

const oklabCache = new Map<string, OklabColor>();

function getOklabColor(rgb: RgbColor): OklabColor {
  const cacheKey = `${rgb.r},${rgb.g},${rgb.b}`;
  const cached = oklabCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const oklab = rgbToOklab(rgb);
  // 超限整体清空：宁可重算，也不让内存无限涨（浏览器标签页里尤其重要）
  if (oklabCache.size >= OKLAB_CACHE_MAX) {
    oklabCache.clear();
  }
  oklabCache.set(cacheKey, oklab);
  return oklab;
}

/**
 * 不缓存的 Oklab 转换：用于「逐源像素」的路径。
 * 一张 2000px 照片有 400 万个几乎各不相同的 RGB，
 * 进缓存不但命中率≈0，还会常驻 ~400MB 且跨图片不释放。
 */
function rgbToOklabUncached(rgb: RgbColor): OklabColor {
  return rgbToOklab(rgb);
}

// 使用 Oklab 空间计算颜色距离，并保持与现有 0-100 阈值输入兼容。
export function colorDistance(rgb1: RgbColor, rgb2: RgbColor): number {
  const oklab1 = getOklabColor(rgb1);
  const oklab2 = getOklabColor(rgb2);

  const dl = oklab1.l - oklab2.l;
  const da = oklab1.a - oklab2.a;
  const db = oklab1.b - oklab2.b;

  return Math.sqrt(dl * dl + da * da + db * db) * 100;
}

// 查找最接近的颜色
export function findClosestPaletteColor(
  targetRgb: RgbColor,
  palette: PaletteColor[]
): PaletteColor {
  if (!palette || palette.length === 0) {
      console.error("findClosestPaletteColor: Palette is empty or invalid!");
      // 提供一个健壮的回退
      return { key: 'ERR', hex: '#000000', rgb: { r: 0, g: 0, b: 0 } };
  }

  let minDistance = Infinity;
  let closestColor = palette[0];

  for (const paletteColor of palette) {
    const distance = colorDistance(targetRgb, paletteColor.rgb);
    if (distance < minDistance) {
      minDistance = distance;
      closestColor = paletteColor;
    }
    if (distance === 0) break; // 完全匹配，提前退出
  }
  return closestColor;
}


// --- 实验用块内取色策略（2026-10-26 新增，用于并排对比） ---
//
// 这些是**候选**算法，不是替代品：原版 Dominant / Average 的行为保持不变。
// 每种策略只负责「怎么从块内一堆像素里挑出一个代表色」，
// 挑完之后统一走 findClosestPaletteColor 映射到品牌色板。

/** 收集一个格子内的不透明像素 */
function collectCellPixels(
    imageData: ImageData,
    startX: number,
    startY: number,
    width: number,
    height: number
): RgbColor[] {
    const data = imageData.data;
    const imgWidth = imageData.width;
    const pixels: RgbColor[] = [];
    const endX = startX + width;
    const endY = startY + height;

    for (let y = startY; y < endY; y++) {
        for (let x = startX; x < endX; x++) {
            const index = (y * imgWidth + x) * 4;
            if (data[index + 3] < 128) continue;
            pixels.push({ r: data[index], g: data[index + 1], b: data[index + 2] });
        }
    }
    return pixels;
}

/** Oklab 逆变换（感知均值回到可显示的 sRGB） */
function oklabToRgb(o: OklabColor): RgbColor {
    const l_ = o.l + 0.3963377774 * o.a + 0.2158037573 * o.b;
    const m_ = o.l - 0.1055613458 * o.a - 0.0638541728 * o.b;
    const s_ = o.l - 0.0894841775 * o.a - 1.2914855480 * o.b;
    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;
    const lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
    const encode = (v: number) => {
        const c = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055;
        return Math.max(0, Math.min(255, Math.round(c * 255)));
    };
    return { r: encode(lr), g: encode(lg), b: encode(lb) };
}

/** 实验：Oklab 感知均值（在感知空间平均，而不是在 sRGB 空间平均） */
function oklabMeanColor(pixels: RgbColor[]): RgbColor {
    let l = 0, a = 0, b = 0;
    for (const p of pixels) {
        const o = rgbToOklabUncached(p);
        l += o.l; a += o.a; b += o.b;
    }
    const n = pixels.length;
    return oklabToRgb({ l: l / n, a: a / n, b: b / n });
}

/**
 * 实验：分箱众数。
 * RGB 各通道按 16 级分箱后统计众数，再取众数箱内的感知均值。
 * 照片上「精确 RGB 众数」几乎不存在（两像素 RGB 全等的概率极低），
 * 分箱后众数稳定存在，所以不会退化成随机取样。
 */
function binnedDominantColor(pixels: RgbColor[]): RgbColor {
    const counts = new Map<string, number>();
    let bestKey = '';
    let bestCount = -1;
    for (const p of pixels) {
        const key = `${p.r >> 4},${p.g >> 4},${p.b >> 4}`;
        const c = (counts.get(key) || 0) + 1;
        counts.set(key, c);
        if (c > bestCount) { bestCount = c; bestKey = key; }
    }
    const [kr, kg, kb] = bestKey.split(',').map(Number);
    const bin: RgbColor[] = [];
    for (const p of pixels) {
        if ((p.r >> 4) === kr && (p.g >> 4) === kg && (p.b >> 4) === kb) bin.push(p);
    }
    return oklabMeanColor(bin.length ? bin : pixels);
}

/** 实验：通道中位数（对离群像素稳健） */
function medianColor(pixels: RgbColor[]): RgbColor {
    const pick = (idx: 0 | 1 | 2) => {
        const arr = pixels.map(p => (idx === 0 ? p.r : idx === 1 ? p.g : p.b)).sort((a, b) => a - b);
        return arr[arr.length >> 1];
    };
    return { r: pick(0), g: pick(1), b: pick(2) };
}

/** 实验：Oklab k-means(3) 最大簇均值（代表块里的主色块） */
function clusterMeanColor(pixels: RgbColor[]): RgbColor {
    if (pixels.length <= 3) return { ...pixels[0] };
    // 逐像素只转换一次（原先每轮迭代都重算，缓存又会把源像素囤起来）
    const labs = pixels.map(rgbToOklabUncached);
    let centers: OklabColor[] = [
        labs[0],
        labs[Math.floor(labs.length / 2)],
        labs[labs.length - 1],
    ];
    const assign = new Array<number>(pixels.length).fill(0);
    for (let iter = 0; iter < 6; iter++) {
        for (let i = 0; i < pixels.length; i++) {
            const o = labs[i];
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
            const s = sum[assign[i]];
            const o = labs[i];
            s.l += o.l; s.a += o.a; s.b += o.b; s.n++;
        }
        centers = centers.map((c, k) => (sum[k].n
            ? { l: sum[k].l / sum[k].n, a: sum[k].a / sum[k].n, b: sum[k].b / sum[k].n }
            : c));
    }
    const cnt = centers.map(() => 0);
    for (const a of assign) cnt[a]++;
    let best = 0;
    for (let k = 1; k < cnt.length; k++) if (cnt[k] > cnt[best]) best = k;
    return oklabToRgb(centers[best]);
}

/**
 * 实验：全局调色板（2026-10-27 新增）。
 *
 * 与上面所有策略的区别：上面都是「每格独立决定颜色」，这里是**先看整张图**，
 * 把全图压成 K 个代表色、映射回豆色板得到子色板，再让每格去子色板里找最近色。
 * 人物 / 卡通实测：用色压到逐格法的 1/3，平均色差几乎不变（见 QUANT-EXPERIMENT-2026-10-27.md）。
 */

interface CellSample {
    /** 格内不透明像素数（做权重） */
    count: number;
    /** 格内 sRGB 均值 */
    rgb: RgbColor;
    /** 格内 Oklab 均值 */
    lab: OklabColor;
}

/** 加权 Oklab 重心（权重 = 格内像素数） */
function weightedLabCenter(items: CellSample[]): OklabColor {
    let l = 0, a = 0, b = 0, w = 0;
    for (const s of items) {
        l += s.lab.l * s.count;
        a += s.lab.a * s.count;
        b += s.lab.b * s.count;
        w += s.count;
    }
    if (w <= 0) return { l: 0, a: 0, b: 0 };
    return { l: l / w, a: a / w, b: b / w };
}

/** 加权 SSE：box 内各格均色到重心的 Oklab 平方距离之和 */
function weightedLabSse(items: CellSample[], center: OklabColor): number {
    let sse = 0;
    for (const s of items) {
        const dl = s.lab.l - center.l;
        const da = s.lab.a - center.a;
        const db = s.lab.b - center.b;
        sse += (dl * dl + da * da + db * db) * s.count;
    }
    return sse;
}

function labChannel(item: CellSample, ch: 0 | 1 | 2): number {
    return ch === 0 ? item.lab.l : ch === 1 ? item.lab.a : item.lab.b;
}

/**
 * 切分通道 = **加权方差最大**的 Oklab 通道。
 * 用方差而不是「极差」比较，天然处理了 L/a/b 尺度不同的问题
 * （极差直接比大小会让 L 永远压过 a/b，切分退化成只沿亮度切）。
 */
function widestLabChannel(items: CellSample[]): 0 | 1 | 2 {
    let channel: 0 | 1 | 2 = 0;
    let best = -1;
    for (const ch of [0, 1, 2] as const) {
        let w = 0, mean = 0;
        for (const s of items) { w += s.count; mean += labChannel(s, ch) * s.count; }
        if (w <= 0) continue;
        mean /= w;
        let vsum = 0;
        for (const s of items) {
            const d = labChannel(s, ch) - mean;
            vsum += d * d * s.count;
        }
        const variance = vsum / w;
        if (variance > best) { best = variance; channel = ch; }
    }
    return channel;
}

/**
 * Heckbert 1982 的 median-cut 盒子划分，带**误差停止准则**：
 * 每次切分后，若「SSE 下降量 / 全图总 SSE」低于 EPS，就不值得再开一个盒子。
 * 这样 K 由图像内容决定（3 色插画自然停在 3 附近），而不是写死 24。
 */
function heckbertBoxes(samples: CellSample[], kMax: number, eps: number, kMin: number): CellSample[][] {
    if (samples.length === 0) return [];
    const boxes: CellSample[][] = [samples.slice()];
    const totalWeight = samples.reduce((sum, s) => sum + s.count, 0);
    if (totalWeight <= 0) return boxes;

    let totalSse = weightedLabSse(samples, weightedLabCenter(samples));
    const limit = Math.min(kMax, Math.max(2, samples.length));

    while (boxes.length < limit) {
        // 优先切误差贡献最大的盒子
        let bi = -1;
        let bestSse = 0;
        for (let i = 0; i < boxes.length; i++) {
            if (boxes[i].length < 2) continue;
            const sse = weightedLabSse(boxes[i], weightedLabCenter(boxes[i]));
            if (sse > bestSse) { bestSse = sse; bi = i; }
        }
        if (bi < 0) break;

        const box = boxes[bi];
        const channel = widestLabChannel(box);
        box.sort((x, y) => labChannel(x, channel) - labChannel(y, channel));
        const total = box.reduce((sum, s) => sum + s.count, 0);
        if (total <= 0) break;
        let running = 0;
        let cut = 1;
        for (let i = 0; i < box.length; i++) {
            running += box[i].count;
            if (running >= total / 2) {
                cut = Math.max(1, Math.min(box.length - 1, i + 1));
                break;
            }
        }
        const left = box.slice(0, cut);
        const right = box.slice(cut);
        const parentSse = weightedLabSse(box, weightedLabCenter(box));
        const newSse =
            weightedLabSse(left, weightedLabCenter(left)) +
            weightedLabSse(right, weightedLabCenter(right));
        const gain = parentSse - newSse;

        // 收益占比太小 → 停（内容已经分得够细了）
        if (boxes.length >= kMin && (totalSse <= 0 || gain / totalSse < eps)) break;

        boxes.splice(bi, 1, left, right);
        totalSse = Math.max(0, totalSse - gain);
    }
    return boxes;
}

/** 把全图格均色压成子色板：kmeans 走 Oklab k-means++，medianCut 走 Heckbert 中位切分 */
function buildGlobalPalette(
    samples: CellSample[],
    palette: PaletteColor[],
    kind: 'kmeans' | 'medianCut',
    k: number
): PaletteColor[] {
    if (samples.length === 0) return palette.slice(0, 1);
    const hexSet = new Set<string>();

    if (kind === 'kmeans') {
        // K 由内容决定（Heckbert 的 SSE 停止准则），再用 32 封顶：
        // 实测 K>32 后色差几乎不再下降，只是多花色数。
        const boxes = heckbertBoxes(samples, Math.min(k, 64), 0.02, 8);
        const K = Math.max(2, Math.min(Math.min(boxes.length, 32), samples.length));
        const dist2 = (x: OklabColor, y: OklabColor) =>
            (x.l - y.l) ** 2 + (x.a - y.a) ** 2 + (x.b - y.b) ** 2;
        const centers: OklabColor[] = [];
        // 首个中心 = 加权平均；之后用确定性的 k-means++（每次挑离已有中心最远的格均色）
        let lSum = 0, aSum = 0, bSum = 0, wSum = 0;
        for (const s of samples) {
            lSum += s.lab.l * s.count;
            aSum += s.lab.a * s.count;
            bSum += s.lab.b * s.count;
            wSum += s.count;
        }
        centers.push({ l: lSum / wSum, a: aSum / wSum, b: bSum / wSum });
        while (centers.length < K) {
            let best: CellSample = samples[0];
            let bestScore = -1;
            for (const s of samples) {
                let nearest = Infinity;
                for (const c of centers) nearest = Math.min(nearest, dist2(s.lab, c));
                const score = nearest * s.count;
                if (score > bestScore) {
                    bestScore = score;
                    best = s;
                }
            }
            centers.push({ l: best.lab.l, a: best.lab.a, b: best.lab.b });
        }
        for (let iter = 0; iter < 12; iter++) {
            const acc = centers.map(() => ({ l: 0, a: 0, b: 0, w: 0 }));
            for (const s of samples) {
                let bestIdx = 0;
                let bestDist = Infinity;
                for (let i = 0; i < centers.length; i++) {
                    const d = dist2(s.lab, centers[i]);
                    if (d < bestDist) {
                        bestDist = d;
                        bestIdx = i;
                    }
                }
                acc[bestIdx].l += s.lab.l * s.count;
                acc[bestIdx].a += s.lab.a * s.count;
                acc[bestIdx].b += s.lab.b * s.count;
                acc[bestIdx].w += s.count;
            }
            for (let i = 0; i < centers.length; i++) {
                if (acc[i].w > 0) {
                    centers[i] = { l: acc[i].l / acc[i].w, a: acc[i].a / acc[i].w, b: acc[i].b / acc[i].w };
                }
            }
        }
        for (const c of centers) {
            hexSet.add(findClosestPaletteColor(oklabToRgb(c), palette).hex);
        }
    } else {
        // median-cut（Heckbert 1982）：盒子划分与停止准则见 heckbertBoxes。
        // K 不再写死：3 色插画会停在 3 附近，复杂照片才会切到 40+。
        const boxes = heckbertBoxes(samples, k, 0.02, 8);
        for (const box of boxes) {
            const center = weightedLabCenter(box);
            hexSet.add(findClosestPaletteColor(oklabToRgb(center), palette).hex);
        }
    }

    const picked = palette.filter((p) => hexSet.has(p.hex));
    return picked.length ? picked : palette.slice(0, 1);
}

/**
 * 全局调色板的网格计算：两遍扫描（先统计格均色，再把全图子色板套回去）。
 */
function calculateGlobalPaletteGrid(
    fullImageData: ImageData,
    imgWidth: number,
    imgHeight: number,
    N: number,
    M: number,
    palette: PaletteColor[],
    mode: PixelationMode
): MappedPixel[][] {
    const cellWidthOriginal = imgWidth / N;
    const cellHeightOriginal = imgHeight / M;
    const samples: CellSample[][] = [];
    const result: MappedPixel[][] = Array(M).fill(null).map(() =>
        Array(N).fill({ ...transparentColorData })
    );

    for (let j = 0; j < M; j++) {
        const rowSamples: CellSample[] = [];
        for (let i = 0; i < N; i++) {
            const startX = Math.floor(i * cellWidthOriginal);
            const startY = Math.floor(j * cellHeightOriginal);
            const w = Math.max(1, Math.min(imgWidth, Math.ceil((i + 1) * cellWidthOriginal)) - startX);
            const h = Math.max(1, Math.min(imgHeight, Math.ceil((j + 1) * cellHeightOriginal)) - startY);
            const pixels = collectCellPixels(fullImageData, startX, startY, w, h);
            if (pixels.length === 0) {
                rowSamples.push({ count: 0, rgb: { r: 0, g: 0, b: 0 }, lab: { l: 0, a: 0, b: 0 } });
                continue;
            }
            let r = 0, g = 0, b = 0;
            let l = 0, a = 0, bb = 0;
            for (const p of pixels) {
                r += p.r;
                g += p.g;
                b += p.b;
                const o = rgbToOklabUncached(p);
                l += o.l;
                a += o.a;
                bb += o.b;
            }
            const n = pixels.length;
            rowSamples.push({
                count: n,
                rgb: { r: r / n, g: g / n, b: b / n },
                lab: { l: l / n, a: a / n, b: bb / n },
            });
        }
        samples.push(rowSamples);
    }

    const filled = samples.flat().filter((s) => s.count > 0);
    const subPalette = buildGlobalPalette(
        filled,
        palette,
        mode === PixelationMode.GlobalKMeans ? 'kmeans' : 'medianCut',
        // 只作为 K 的上限：实际 K 由 Heckbert 的 SSE 停止准则按内容决定
        64
    );

    for (let j = 0; j < M; j++) {
        for (let i = 0; i < N; i++) {
            const sample = samples[j][i];
            if (sample.count === 0) continue;
            const bead = findClosestPaletteColor(oklabToRgb(sample.lab), subPalette);
            result[j][i] = { key: bead.key, color: bead.hex };
        }
    }
    return result;
}

/**
 * 实验：最小感知误差选色。
 * 在色板里直接挑一个「使块内所有像素的平均 Oklab 色差最小」的珠子色，
 * 而不是「先算均值再找最近色」——均值色可能根本不在色板上。
 * 用 topK 粗筛候选控制开销（块内像素越多越慢）。
 */
export function pickLowestErrorPaletteColor(
    pixels: RgbColor[],
    palette: PaletteColor[],
    topK = 24
): PaletteColor {
    if (!palette.length) {
        return { key: 'ERR', hex: '#000000', rgb: { r: 0, g: 0, b: 0 } };
    }
    if (!pixels.length) return palette[0];

    let l = 0, a = 0, b = 0;
    for (const p of pixels) {
        const o = rgbToOklabUncached(p);
        l += o.l; a += o.a; b += o.b;
    }
    const n = pixels.length;
    const mean = { l: l / n, a: a / n, b: b / n };

    const candidates = palette
        .map(p => {
            const o = getOklabColor(p.rgb);
            return { p, d: (o.l - mean.l) ** 2 + (o.a - mean.a) ** 2 + (o.b - mean.b) ** 2 };
        })
        .sort((x, y) => x.d - y.d)
        .slice(0, Math.max(1, Math.min(topK, palette.length)))
        .map(x => x.p);

    const labs = pixels.map(p => rgbToOklabUncached(p));
    let best = candidates[0];
    let bestErr = Infinity;
    for (const c of candidates) {
        const co = getOklabColor(c.rgb);
        let sum = 0;
        for (const o of labs) {
            sum += (co.l - o.l) ** 2 + (co.a - o.a) ** 2 + (co.b - o.b) ** 2;
        }
        const err = sum / labs.length;
        if (err < bestErr) { bestErr = err; best = c; }
    }
    return best;
}

/** 该模式是否需要走「直接在色板里选色」的特殊路径 */
function modePicksFromPalette(mode: PixelationMode): boolean {
    return mode === PixelationMode.MinError;
}

// --- 核心像素化计算逻辑 ---

/**
 * 计算图像指定区域的代表色（根据所选模式）
 * @param imageData 包含像素数据的 ImageData 对象
 * @param startX 区域起始 X 坐标
 * @param startY 区域起始 Y 坐标
 * @param width 区域宽度
 * @param height 区域高度
 * @param mode 计算模式
 * @param palette 当前色板（仅 MinError 模式需要，用来直接选色）
 * @returns 代表色的 RGB 对象，或 null（如果区域无效或全透明）
 */
function calculateCellRepresentativeColor(
    imageData: ImageData,
    startX: number,
    startY: number,
    width: number,
    height: number,
    mode: PixelationMode
): RgbColor | null {
    const data = imageData.data;
    const imgWidth = imageData.width;
    let rSum = 0, gSum = 0, bSum = 0;
    let pixelCount = 0;
    const colorCountsInCell: { [key: string]: number } = {};
    let dominantColorRgb: RgbColor | null = null;
    let maxCount = 0;

    const endX = startX + width;
    const endY = startY + height;

    // ── 实验模式：先收集块内像素，再用对应策略挑代表色 ──
    if (mode !== PixelationMode.Dominant && mode !== PixelationMode.Average) {
        const pixels = collectCellPixels(imageData, startX, startY, width, height);
        if (pixels.length === 0) return null;
        switch (mode) {
            case PixelationMode.Binned:
                return binnedDominantColor(pixels);
            case PixelationMode.OklabMean:
                return oklabMeanColor(pixels);
            case PixelationMode.Median:
                return medianColor(pixels);
            case PixelationMode.Cluster:
                return clusterMeanColor(pixels);
            default:
                return oklabMeanColor(pixels);
        }
    }

    for (let y = startY; y < endY; y++) {
        for (let x = startX; x < endX; x++) {
            const index = (y * imgWidth + x) * 4;
            // 检查 alpha 通道，忽略完全透明的像素
            if (data[index + 3] < 128) continue;

            const r = data[index];
            const g = data[index + 1];
            const b = data[index + 2];

            pixelCount++;

            if (mode === PixelationMode.Average) {
                rSum += r;
                gSum += g;
                bSum += b;
            } else { // Dominant mode
                const colorKey = `${r},${g},${b}`;
                colorCountsInCell[colorKey] = (colorCountsInCell[colorKey] || 0) + 1;
                if (colorCountsInCell[colorKey] > maxCount) {
                    maxCount = colorCountsInCell[colorKey];
                    dominantColorRgb = { r, g, b };
                }
            }
        }
    }

    if (pixelCount === 0) {
        return null; // 区域内没有不透明像素
    }

    if (mode === PixelationMode.Average) {
        return {
            r: Math.round(rSum / pixelCount),
            g: Math.round(gSum / pixelCount),
            b: Math.round(bSum / pixelCount),
        };
    } else { // Dominant mode
        return dominantColorRgb; // 可能为 null 如果只有一个透明像素
    }
}

/**
 * 根据原始图像数据、网格尺寸、调色板和模式计算像素化网格数据。
 * @param originalCtx 原始图像的 Canvas 2D Context
 * @param imgWidth 原始图像宽度
 * @param imgHeight 原始图像高度
 * @param N 网格横向数量
 * @param M 网格纵向数量
 * @param palette 当前使用的调色板
 * @param mode 像素化模式 (Dominant/Average)
 * @param t1FallbackColor T1 或其他备用颜色数据
 * @returns 计算后的 MappedPixel 网格数据
 */
export function calculatePixelGrid(
    originalCtx: CanvasRenderingContext2D,
    imgWidth: number,
    imgHeight: number,
    N: number,
    M: number,
    palette: PaletteColor[],
    mode: PixelationMode,
    t1FallbackColor: PaletteColor // 传入备用色
): MappedPixel[][] {
    console.log(`Calculating pixel grid with mode: ${mode}`);
    const mappedData: MappedPixel[][] = Array(M).fill(null).map(() => Array(N).fill({ key: t1FallbackColor.key, color: t1FallbackColor.hex }));
    const cellWidthOriginal = imgWidth / N;
    const cellHeightOriginal = imgHeight / M;

    let fullImageData: ImageData | null = null;
    try {
        fullImageData = originalCtx.getImageData(0, 0, imgWidth, imgHeight);
    } catch (e) {
        console.error("Failed to get full image data:", e);
        // 如果无法获取图像数据，返回一个空的或默认的网格
        return mappedData;
    }

    // 实验·全局调色板：需要先看全图，走独立的两遍扫描路径（原版两模式不经过这里）
    if (mode === PixelationMode.GlobalKMeans || mode === PixelationMode.MedianCut) {
        return calculateGlobalPaletteGrid(fullImageData, imgWidth, imgHeight, N, M, palette, mode);
    }

    for (let j = 0; j < M; j++) {
        for (let i = 0; i < N; i++) {
            const startXOriginal = Math.floor(i * cellWidthOriginal);
            const startYOriginal = Math.floor(j * cellHeightOriginal);
            // 计算精确的单元格结束位置，避免超出图像边界
            const endXOriginal = Math.min(imgWidth, Math.ceil((i + 1) * cellWidthOriginal));
            const endYOriginal = Math.min(imgHeight, Math.ceil((j + 1) * cellHeightOriginal));
            // 计算实际的单元格宽高
            const currentCellWidth = Math.max(1, endXOriginal - startXOriginal);
            const currentCellHeight = Math.max(1, endYOriginal - startYOriginal);

            let finalCellColorData: MappedPixel;
            if (modePicksFromPalette(mode)) {
                // 实验·最小感知误差：直接在色板里选色（不经过"先取代表色再找最近色"）
                const pixels = collectCellPixels(
                    fullImageData,
                    startXOriginal,
                    startYOriginal,
                    currentCellWidth,
                    currentCellHeight
                );
                if (pixels.length === 0) {
                    finalCellColorData = { ...transparentColorData };
                } else {
                    const bead = pickLowestErrorPaletteColor(pixels, palette);
                    finalCellColorData = { key: bead.key, color: bead.hex };
                }
            } else {
                // 使用提取的函数计算代表色
                const representativeRgb = calculateCellRepresentativeColor(
                    fullImageData,
                    startXOriginal,
                    startYOriginal,
                    currentCellWidth,
                    currentCellHeight,
                    mode
                );

                if (representativeRgb) {
                    const closestBead = findClosestPaletteColor(representativeRgb, palette);
                    finalCellColorData = { key: closestBead.key, color: closestBead.hex };
                } else {
                    // 如果单元格为空或全透明，标记为透明/外部
                    finalCellColorData = { ...transparentColorData };
                }
            }
            mappedData[j][i] = finalCellColorData;
        }
    }
    console.log(`Pixel grid calculation complete for mode: ${mode}`);
    return mappedData;
} 

// --- 去杂点（2026-10-27） ---

export type DespeckleMode = 'off' | 'islandLowFreq';

/** 空洞：外部背景或手动擦除格。去杂点时既不处理，也不当邻居。 */
function isHoleCell(cell: MappedPixel | null | undefined): boolean {
    return !cell || cell.isExternal === true || cell.key === TRANSPARENT_KEY;
}

/**
 * 去杂点：把「全局出现次数很少」且「四邻全是异色」的碎点换成邻域众数。
 *
 * 为什么不直接用 freq<=3：那是绝对计数。10×10 里出现 3 次是主体色（会被误杀），
 * 300×300 里 3 次又微不足道。这里加一道「碎片度」判据：只有该颜色的
 * **最大 4-连通块也只有 1 格**（纯散点、构不成任何形状）才算噪点，
 * 于是一根 1×5 的细线会被保留。频次上限也随格数缩放。
 *
 * 默认不开启：它会改变原版模式的输出，属于用户可选的清理动作。
 */
export function despeckleIslands(
    grid: MappedPixel[][],
    mode: DespeckleMode,
    maxGlobalFreq?: number
): MappedPixel[][] {
    if (mode === 'off') return grid;
    const M = grid.length;
    if (!M) return grid;
    const N = grid[0]?.length ?? 0;
    if (!N) return grid;

    const freq = new Map<string, number>();
    const colorByKey = new Map<string, string>();
    for (const row of grid) {
        for (const cell of row) {
            if (isHoleCell(cell)) continue;
            freq.set(cell!.key, (freq.get(cell!.key) ?? 0) + 1);
            if (!colorByKey.has(cell!.key)) colorByKey.set(cell!.key, cell!.color);
        }
    }
    // 比例阈值：10×10 → 2，100×100 → 3，300×300 → 27
    const maxFreq = maxGlobalFreq ?? Math.max(2, Math.round(N * M * 0.0003));

    // 每种颜色的最大 4-连通块大小（只沿同色格走，别把邻居色也标记成已访问）
    const visited: Uint8Array[] = Array.from({ length: M }, () => new Uint8Array(N));
    const largest = new Map<string, number>();
    for (let j = 0; j < M; j++) {
        for (let i = 0; i < N; i++) {
            if (visited[j][i]) continue;
            const start = grid[j][i];
            if (isHoleCell(start)) { visited[j][i] = 1; continue; }
            const key = start!.key;
            let size = 0;
            const stack: Array<[number, number]> = [[j, i]];
            visited[j][i] = 1;
            while (stack.length) {
                const [r, c] = stack.pop()!;
                const cell = grid[r]?.[c];
                if (isHoleCell(cell) || cell!.key !== key) continue;
                size++;
                const neigh: Array<[number, number]> = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
                for (const [nr, nc] of neigh) {
                    if (nr < 0 || nr >= M || nc < 0 || nc >= N || visited[nr][nc]) continue;
                    const nb = grid[nr][nc];
                    if (isHoleCell(nb) || nb!.key !== key) continue;
                    visited[nr][nc] = 1;
                    stack.push([nr, nc]);
                }
            }
            largest.set(key, Math.max(largest.get(key) ?? 0, size));
        }
    }

    const out = grid.map((row) => row.map((cell) => (cell ? { ...cell } : cell)));
    for (let j = 0; j < M; j++) {
        for (let i = 0; i < N; i++) {
            const cell = out[j][i];
            if (isHoleCell(cell)) continue;
            const key = cell!.key;
            if ((freq.get(key) ?? 0) > maxFreq) continue;
            if ((largest.get(key) ?? 0) >= 2) continue; // 能连成形状，保留

            const neighbors: string[] = [];
            const pushNeighbor = (r: number, c: number) => {
                if (r < 0 || r >= M || c < 0 || c >= N) return;
                const nb = out[r][c];
                if (!isHoleCell(nb)) neighbors.push(nb!.key);
            };
            pushNeighbor(j - 1, i);
            pushNeighbor(j + 1, i);
            pushNeighbor(j, i - 1);
            pushNeighbor(j, i + 1);
            if (!neighbors.length) continue;
            if (!neighbors.every((k) => k !== key)) continue; // 不是孤岛

            const tally = new Map<string, number>();
            for (const k of neighbors) tally.set(k, (tally.get(k) ?? 0) + 1);
            let bestKey = '';
            let bestCount = 0;
            for (const [k, v] of tally) {
                if (v > bestCount) { bestCount = v; bestKey = k; }
            }
            if (!bestKey || bestKey === key) continue;
            out[j][i] = {
                ...cell!,
                key: bestKey,
                color: colorByKey.get(bestKey) ?? cell!.color,
                isExternal: false,
            };
        }
    }
    return out;
}
