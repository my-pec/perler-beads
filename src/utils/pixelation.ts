import { transparentColorData } from './pixelEditingUtils';

// 定义像素化模式
export enum PixelationMode {
  Dominant = 'dominant', // 卡通模式（色块干净：一块一块的平整色块）
  Average = 'average',   // 真实模式（写实还原：尽量贴近原图）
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

const oklabCache = new Map<string, OklabColor>();

function getOklabColor(rgb: RgbColor): OklabColor {
  const cacheKey = `${rgb.r},${rgb.g},${rgb.b}`;
  const cached = oklabCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const oklab = rgbToOklab(rgb);
  oklabCache.set(cacheKey, oklab);
  return oklab;
}

// Oklab 逆变换（Oklab → sRGB），用于「感知均值」回到可显示的颜色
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

// --- 块内取色策略 ---
//
// 三个策略的分工（见 RESEARCH-2026-10-26.md / ALIGNMENT-PLAN）：
//   1) 精确 RGB 众数 —— 旧实现。照片上「精确 RGB 众数」几乎不存在（两个像素
//      RGB 完全相同的概率极低），众数会退化成「块内第一个不透明像素」≈ 随机取样，
//      这就是成品发花、颗粒感重的根因。保留它只为兼容旧数据，不再用于新生成。
//   2) 分箱众数 —— 把 RGB 各通道按 16 级分箱后统计众数，再取箱内均值。
//      照片上不会退化，颜色又稳，是「卡通（色块干净）」模式的块内代表色。
//   3) 最小感知误差 —— 在色板里挑一个「让块内所有像素的平均感知色差最小」的珠子色。
//      相比「先算均值再找最近色」，它直接优化最终误差（均值色可能根本不在色板上），
//      是「真实（写实还原）」模式的块内代表色。

/** 分箱众数：RGB 各通道 16 级分箱 → 众数箱 → 箱内感知均值 */
function binnedDominantColor(pixels: RgbColor[]): RgbColor {
  const counts = new Map<string, number>();
  let bestKey = '';
  let bestCount = -1;
  for (const p of pixels) {
    const key = `${p.r >> 4},${p.g >> 4},${p.b >> 4}`;
    const c = (counts.get(key) || 0) + 1;
    counts.set(key, c);
    if (c > bestCount) {
      bestCount = c;
      bestKey = key;
    }
  }
  const [kr, kg, kb] = bestKey.split(',').map(Number);
  let lr = 0, la = 0, lb = 0, n = 0;
  for (const p of pixels) {
    if ((p.r >> 4) === kr && (p.g >> 4) === kg && (p.b >> 4) === kb) {
      const o = getOklabColor(p);
      lr += o.l; la += o.a; lb += o.b; n++;
    }
  }
  if (n === 0) return pixels[0];
  return oklabToRgb({ l: lr / n, a: la / n, b: lb / n });
}

/**
 * 精确 RGB 众数（旧实现，仅保留供对照/实验使用）。
 *
 * ⚠️ 不要用于新生成：照片上「精确 RGB 众数」几乎不存在（两个像素 RGB 完全相同
 * 的概率极低），众数会退化成「块内第一个不透明像素」≈ 随机取样，
 * 这正是成品发花、颗粒感重的根因。现由分箱众数取代。
 */
export function exactDominantColor(pixels: RgbColor[]): RgbColor {
  const counts = new Map<string, number>();
  let best: RgbColor | null = null;
  let bestCount = 0;
  for (const p of pixels) {
    const key = `${p.r},${p.g},${p.b}`;
    const c = (counts.get(key) || 0) + 1;
    counts.set(key, c);
    if (c > bestCount) {
      bestCount = c;
      best = p;
    }
  }
  return best || pixels[0];
}

/**
 * sRGB 均值（旧实现，仅保留供对照/实验使用）。
 *
 * ⚠️ 不要用于新生成：sRGB 空间做平均感知上不正确（该在 Oklab / 线性空间平均）。
 * 现由「最小感知误差选色」取代。
 */
export function srgbAverageColor(pixels: RgbColor[]): RgbColor {
  let r = 0, g = 0, b = 0;
  for (const p of pixels) { r += p.r; g += p.g; b += p.b; }
  const n = pixels.length;
  return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
}

/**
 * 最小感知误差选色：在 palette 里挑一个「使块内所有像素的平均 Oklab 色差最小」的色。
 *
 * 直接在整块像素上算，代价较高；用两点优化：
 *   ① 先按「到块感知均值的距离」粗筛出 topK 个候选（均值色附近才是最优解）；
 *   ② 候选与块内像素的 Oklab 预先算好，避免在双重循环里反复 cbrt。
 */
export function pickLowestErrorPaletteColor(
  pixels: RgbColor[],
  palette: PaletteColor[],
  topK = 24
): PaletteColor {
  if (palette.length === 0) {
    return { key: 'ERR', hex: '#000000', rgb: { r: 0, g: 0, b: 0 } };
  }
  if (pixels.length === 0) return palette[0];

  // 候选粗筛：以块感知均值为中心取最近的 topK 个色
  let lr = 0, la = 0, lb = 0;
  for (const p of pixels) {
    const o = getOklabColor(p);
    lr += o.l; la += o.a; lb += o.b;
  }
  const n = pixels.length;
  const meanLab = { l: lr / n, a: la / n, b: lb / n };

  const candidates = palette
    .map((p) => {
      const o = getOklabColor(p.rgb);
      const dl = o.l - meanLab.l, da = o.a - meanLab.a, db = o.b - meanLab.b;
      return { p, d: dl * dl + da * da + db * db };
    })
    .sort((a, b) => a.d - b.d)
    .slice(0, Math.max(1, Math.min(topK, palette.length)))
    .map((x) => x.p);

  // 块内像素的 Oklab 只算一次
  const labs = pixels.map((p) => getOklabColor(p));

  let best = candidates[0];
  let bestErr = Infinity;
  for (const c of candidates) {
    const co = getOklabColor(c.rgb);
    let sum = 0;
    for (const o of labs) {
      const dl = co.l - o.l, da = co.a - o.a, db = co.b - o.b;
      sum += dl * dl + da * da + db * db;
    }
    const meanErr = sum / labs.length;
    if (meanErr < bestErr) {
      bestErr = meanErr;
      best = c;
    }
  }
  return best;
}

/**
 * 收集一个格子内的所有不透明像素。
 */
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

            const cellPixels = collectCellPixels(
                fullImageData,
                startXOriginal,
                startYOriginal,
                currentCellWidth,
                currentCellHeight
            );

            if (cellPixels.length === 0) {
                // 如果单元格为空或全透明，标记为透明/外部
                mappedData[j][i] = { ...transparentColorData };
                continue;
            }

            let finalCellColorData: MappedPixel;
            if (mode === PixelationMode.Average) {
                // 真实模式：最小感知误差选色 —— 尽可能贴近原图
                const bead = pickLowestErrorPaletteColor(cellPixels, palette);
                finalCellColorData = { key: bead.key, color: bead.hex };
            } else {
                // 卡通模式：分箱众数 —— 块内一个稳定的代表色，色块干净
                const rep = binnedDominantColor(cellPixels);
                const closestBead = findClosestPaletteColor(rep, palette);
                finalCellColorData = { key: closestBead.key, color: closestBead.hex };
            }
            mappedData[j][i] = finalCellColorData;
        }
    }
    console.log(`Pixel grid calculation complete for mode: ${mode}`);
    return mappedData;
}

/**
 * 去杂点（majority filter）：若 4 邻域中有 ≥3 个同色且与自身不同，则替换为该色。
 *
 * 用于「卡通模式」：把零散的孤立色块并进周围的大色块，得到干净平整的色块。
 * 边缘处通常是 2:2，不会被改；真正的孤立噪点会被抹平。
 *
 * @param grid 已映射的网格
 * @param paletteByKey 色号 → PaletteColor 的映射（格子里的 key 就是色号）
 * @param maxDE 感知距离护栏：只有「跟随色与原色的色差 ≤ maxDE」时才替换，
 *              避免把高对比的小细节也抹掉（0 = 不限制）。
 */
export function despeckleGrid(
    grid: MappedPixel[][],
    paletteByKey: Map<string, PaletteColor>,
    maxDE = 15
): MappedPixel[][] {
    const M = grid.length;
    if (M === 0) return grid;
    const N = grid[0].length;
    const out = grid.map((row) => row.map((cell) => ({ ...cell })));

    const dist = (a: string, b: string): number => {
        const pa = paletteByKey.get(a);
        const pb = paletteByKey.get(b);
        if (!pa || !pb) return 0;
        return colorDistance(pa.rgb, pb.rgb);
    };

    for (let j = 0; j < M; j++) {
        for (let i = 0; i < N; i++) {
            const cell = out[j][i];
            // 透明格 / 外部格是用户擦掉或抠图的结果，不能动
            if (!cell || cell.isExternal) continue;

            const neighbors: string[] = [];
            if (j > 0 && out[j - 1][i] && !out[j - 1][i].isExternal) neighbors.push(out[j - 1][i].key);
            if (j < M - 1 && out[j + 1][i] && !out[j + 1][i].isExternal) neighbors.push(out[j + 1][i].key);
            if (i > 0 && out[j][i - 1] && !out[j][i - 1].isExternal) neighbors.push(out[j][i - 1].key);
            if (i < N - 1 && out[j][i + 1] && !out[j][i + 1].isExternal) neighbors.push(out[j][i + 1].key);
            if (neighbors.length < 3) continue;

            const tally = new Map<string, number>();
            for (const k of neighbors) tally.set(k, (tally.get(k) || 0) + 1);
            let bestKey = '';
            let bestCount = 0;
            for (const [k, v] of tally) {
                if (v > bestCount) { bestCount = v; bestKey = k; }
            }
            if (!bestKey || bestKey === cell.key || bestCount < 3) continue;
            if (maxDE > 0 && dist(cell.key, bestKey) > maxDE) continue;

            const target = paletteByKey.get(bestKey);
            if (!target) continue;
            out[j][i] = { key: target.key, color: target.hex, isExternal: false };
        }
    }
    return out;
}
