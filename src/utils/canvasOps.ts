/**
 * 画布（网格）层面的纯函数：空白画布、比例预设、扩缩与锚点、画布像素尺寸。
 *
 * 这里不碰 React，也不读图片，方便被页面、对话框和自测脚本共用。
 */
import type { MappedPixel, PaletteColor } from './pixelation';
import { transparentColorData } from './pixelEditingUtils';

export const MIN_CANVAS_SIDE = 10;
export const MAX_CANVAS_SIDE = 300;
/** 参考站 1:1 空白画布默认 29×29，这里保持一致 */
export const DEFAULT_BLANK_SIDE = 29;

export interface AspectPreset {
  key: string;
  label: string;
  w: number;
  h: number;
}

export function clampSide(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_BLANK_SIDE;
  return Math.min(MAX_CANVAS_SIDE, Math.max(MIN_CANVAS_SIDE, Math.round(value)));
}

/** 1:1 / 4:3 / 3:4 / 16:9，长边固定 29 格 */
export function aspectPresets(base: number = DEFAULT_BLANK_SIDE): AspectPreset[] {
  const long = clampSide(base);
  const short43 = clampSide(Math.round(long * 3 / 4));
  const short169 = clampSide(Math.round(long * 9 / 16));
  return [
    { key: '1:1', label: '1:1', w: long, h: long },
    { key: '4:3', label: '4:3', w: long, h: short43 },
    { key: '3:4', label: '3:4', w: short43, h: long },
    { key: '16:9', label: '16:9', w: long, h: short169 },
  ];
}

/**
 * 空白画布的填充色。
 * 参考站新建 1:1 空白画布后色彩面板显示 T01 共 841 颗（29×29），
 * 说明空白格是「白豆」而不是透明格；这里按当前色卡里的白色取同一行为。
 */
export function blankFillFromPalette(palette: PaletteColor[]): MappedPixel {
  const white = palette.find((c) => c.hex.toUpperCase() === '#FFFFFF') ?? palette[0];
  if (!white) return { ...transparentColorData };
  return { key: white.key, color: white.hex, isExternal: false };
}

export function createBlankGrid(w: number, h: number, fill: MappedPixel): MappedPixel[][] {
  const width = clampSide(w);
  const height = clampSide(h);
  return Array.from({ length: height }, () =>
    Array.from({ length: width }, () => ({ ...fill }))
  );
}

/**
 * 扩缩画布并保留已绘内容。
 *
 * @param anchor 0..8，九宫格：0 左上、4 居中、8 右下；
 *               `anchor % 3` 控制横向停靠，`Math.floor(anchor / 3)` 控制纵向。
 * @param fill   新增空间填入的格子（空白画布填白豆，照片填透明格）
 */
export function resizeGrid(
  rows: MappedPixel[][],
  nextW: number,
  nextH: number,
  anchor: number,
  fill: MappedPixel
): MappedPixel[][] {
  const width = clampSide(nextW);
  const height = clampSide(nextH);
  const oldH = rows.length;
  const oldW = rows[0]?.length ?? 0;

  const safeAnchor = Number.isInteger(anchor) ? Math.min(8, Math.max(0, anchor)) : 4;
  const ax = (safeAnchor % 3) / 2;
  const ay = Math.floor(safeAnchor / 3) / 2;
  const dx = Math.round((width - oldW) * ax);
  const dy = Math.round((height - oldH) * ay);

  const out: MappedPixel[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => ({ ...fill }))
  );

  for (let y = 0; y < oldH; y++) {
    const ny = y + dy;
    if (ny < 0 || ny >= height) continue;
    for (let x = 0; x < oldW; x++) {
      const nx = x + dx;
      if (nx < 0 || nx >= width) continue;
      const cell = rows[y]?.[x];
      if (cell) out[ny][nx] = { ...cell };
    }
  }

  return out;
}

/**
 * 画布在页面上的像素尺寸。
 * 沿用原图像素化的规则：基准 500px，超过 100 列时按 6px/格放大并限制在视口 90% 内（最大 1200）。
 */
export function computeCanvasPixelSize(
  N: number,
  M: number,
  viewportWidth: number = 1200
): { width: number; height: number } {
  const cols = Math.max(1, Math.round(N));
  const rows = Math.max(1, Math.round(M));
  const baseWidth = 500;
  const minCellSize = 4;
  const recommendedCellSize = 6;

  let outputWidth = baseWidth;
  if (cols > 100) {
    const requiredWidthForMinSize = cols * minCellSize;
    const requiredWidthForRecommendedSize = cols * recommendedCellSize;
    const maxWidth = Math.min(1200, Math.max(320, viewportWidth * 0.9));
    outputWidth = Math.min(maxWidth, Math.max(baseWidth, requiredWidthForRecommendedSize));
    outputWidth = Math.max(outputWidth, requiredWidthForMinSize);
  }

  return {
    width: Math.round(outputWidth),
    height: Math.max(1, Math.round(outputWidth * (rows / cols))),
  };
}

/** 直接按网格尺寸设置 canvas 的位图尺寸；调用后由 React 的重绘 effect 负责画内容 */
export function applyCanvasPixelSize(
  canvas: HTMLCanvasElement | null,
  N: number,
  M: number
): { width: number; height: number } {
  const size = computeCanvasPixelSize(N, M, typeof window === 'undefined' ? 1200 : window.innerWidth);
  if (canvas) {
    canvas.width = size.width;
    canvas.height = size.height;
  }
  return size;
}

/* ------------------------------------------------------------------ *
 * 画布缩放（滚轮以光标为锚点，0.3×–8×）
 * ------------------------------------------------------------------ */

/** 最小缩放比 */
export const ZOOM_MIN = 0.3;
/** 最大缩放比 */
export const ZOOM_MAX = 8;
/** 每滚一格的倍率 */
export const ZOOM_STEP = 1.15;
/** 位图最长边上限：超出后浏览器等比缩小显示，靠 pixelated 保持硬边 */
export const MAX_CANVAS_BITMAP_PX = 2400;

/** 把缩放比夹到合法区间 */
export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
}

export interface ZoomedCanvasSize {
  /** 画布在页面上的 CSS 尺寸（= 显示尺寸 × 缩放） */
  cssW: number;
  cssH: number;
  /** canvas 位图尺寸：与 CSS 1:1 时完全清晰，超过上限则等比缩小 */
  bitmapW: number;
  bitmapH: number;
}

/**
 * 缩放后的画布尺寸。
 *
 * 为什么不直接用 CSS transform 缩放：
 *  transform 不改变布局尺寸，滚动容器的 scrollWidth 不会变，
 *  大图左侧滚不到，小地图的视口框也会算错。
 *  这里改的是布局尺寸（CSS 宽高），命中测试也不用动——
 *  格子换算走 canvas.width / rect.width，与固定格宽无关。
 *
 * @param fitWidth 画布容器宽度：超过它就说明「缩放 1 倍时也放不下」，
 *                 此时按容器宽度收（和原来 max-w-full 的效果一致），再乘缩放比。
 */
export function computeZoomedCanvasSize(
  N: number,
  M: number,
  viewportWidth: number = 1200,
  zoom: number = 1,
  fitWidth?: number
): ZoomedCanvasSize {
  const base = computeCanvasPixelSize(N, M, viewportWidth);
  const ratio = base.height / Math.max(1, base.width);

  // 缩放 1 倍时的显示宽度：不比容器宽（保持原来的自适应观感）
  const fit = fitWidth && fitWidth > 0 ? Math.min(base.width, fitWidth) : base.width;

  const z = clampZoom(zoom);
  const cssW = Math.max(1, Math.round(fit * z));
  const cssH = Math.max(1, Math.round(fit * ratio * z));

  // 位图：尽量与 CSS 1:1（清晰），太长边超过上限就等比缩小
  const longest = Math.max(cssW, cssH);
  const scale = longest > MAX_CANVAS_BITMAP_PX ? MAX_CANVAS_BITMAP_PX / longest : 1;

  return {
    cssW,
    cssH,
    bitmapW: Math.max(1, Math.round(cssW * scale)),
    bitmapH: Math.max(1, Math.round(cssH * scale)),
  };
}

/** 导出的水平镜像：每行倒序，不改原数据 */
export function mirrorRows(rows: MappedPixel[][] | null): MappedPixel[][] | null {
  if (!rows) return null;
  return rows.map((row) => [...row].reverse());
}
