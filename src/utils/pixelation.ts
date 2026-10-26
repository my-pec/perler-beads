import { transparentColorData } from './pixelEditingUtils';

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
        const o = getOklabColor(p);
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
    let centers: OklabColor[] = [
        getOklabColor(pixels[0]),
        getOklabColor(pixels[Math.floor(pixels.length / 2)]),
        getOklabColor(pixels[pixels.length - 1]),
    ];
    const assign = new Array<number>(pixels.length).fill(0);
    for (let iter = 0; iter < 6; iter++) {
        for (let i = 0; i < pixels.length; i++) {
            const o = getOklabColor(pixels[i]);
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
            const o = getOklabColor(pixels[i]);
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
        const o = getOklabColor(p);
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

    const labs = pixels.map(p => getOklabColor(p));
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
