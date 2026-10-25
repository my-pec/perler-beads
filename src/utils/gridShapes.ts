/**
 * 编辑工具的几何计算（纯函数，便于单测）。
 *
 * 对齐参考站 2.0 的编辑工具：画笔 / 橡皮 / 取色 / 填充 / 直线 / 矩形 / 选区。
 * 这里只负责「算出要改哪些格子」，真正的写回由页面层完成。
 */
import { MappedPixel } from './pixelation';

/** 格子坐标 [列 i, 行 j] */
export type CellCoord = [number, number];

export interface GridDims {
  N: number;
  M: number;
}

/** 笔刷覆盖的格子：以 (i,j) 为中心的 size×size 方块 */
export function brushCells(i: number, j: number, size: number, dims: GridDims): CellCoord[] {
  const s = Math.max(1, Math.min(7, Math.round(size)));
  const half = Math.floor((s - 1) / 2);
  const cells: CellCoord[] = [];
  for (let dy = 0; dy < s; dy++) {
    for (let dx = 0; dx < s; dx++) {
      const x = i - half + dx;
      const y = j - half + dy;
      if (x < 0 || y < 0 || x >= dims.N || y >= dims.M) continue;
      cells.push([x, y]);
    }
  }
  return cells;
}

/** 直线（Bresenham） */
export function lineCells(x0: number, y0: number, x1: number, y1: number): CellCoord[] {
  const cells: CellCoord[] = [];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  // 上限保护：最长边不超过 600 格
  for (let guard = 0; guard < 4096; guard++) {
    cells.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
  return cells;
}

/**
 * 矩形：filled=true 实心，否则只描边（对应参考站的「实心填充（关=仅描边）」）。
 * 镜像开关会把矩形沿画布中轴翻转。
 */
export function rectCells(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filled: boolean,
  dims: GridDims,
  mirrorX = false,
  mirrorY = false
): CellCoord[] {
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);
  const cells: CellCoord[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= dims.N || y >= dims.M) return;
    cells.push([x, y]);
  };
  const mirrorPair = (x: number) => (mirrorX ? dims.N - 1 - x : x);
  const mirrorPairY = (y: number) => (mirrorY ? dims.M - 1 - y : y);

  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const edge = x === left || x === right || y === top || y === bottom;
      if (!filled && !edge) continue;
      push(x, y);
      if (mirrorX) push(mirrorPair(x), y);
      if (mirrorY) push(x, mirrorPairY(y));
      if (mirrorX && mirrorY) push(mirrorPair(x), mirrorPairY(y));
    }
  }
  return cells;
}

/**
 * 洪水填充：返回与起点同色连通的所有格子。
 * targetKey 为空表示按颜色值比较，否则按色号比较。
 */
export function floodFillCells(
  data: MappedPixel[][],
  startI: number,
  startJ: number,
  dims: GridDims
): CellCoord[] {
  const start = data[startJ]?.[startI];
  if (!start) return [];
  const targetKey = start.key;
  const targetColor = (start.color || '').toUpperCase();

  const visited = new Set<string>();
  const result: CellCoord[] = [];
  const stack: CellCoord[] = [[startI, startJ]];
  visited.add(`${startI},${startJ}`);

  while (stack.length) {
    const [i, j] = stack.pop() as CellCoord;
    const cell = data[j]?.[i];
    if (!cell) continue;
    const sameKey = cell.key === targetKey;
    const sameColor = (cell.color || '').toUpperCase() === targetColor;
    if (!sameKey && !sameColor) continue;

    result.push([i, j]);
    const neighbours: CellCoord[] = [
      [i + 1, j],
      [i - 1, j],
      [i, j + 1],
      [i, j - 1],
    ];
    for (const [ni, nj] of neighbours) {
      if (ni < 0 || nj < 0 || ni >= dims.N || nj >= dims.M) continue;
      const key = `${ni},${nj}`;
      if (visited.has(key)) continue;
      visited.add(key);
      stack.push([ni, nj]);
    }
  }
  return result;
}

/** 选区内的所有格子 */
export function regionCells(sel: { startI: number; startJ: number; endI: number; endJ: number }): CellCoord[] {
  const left = Math.min(sel.startI, sel.endI);
  const right = Math.max(sel.startI, sel.endI);
  const top = Math.min(sel.startJ, sel.endJ);
  const bottom = Math.max(sel.startJ, sel.endJ);
  const cells: CellCoord[] = [];
  for (let j = top; j <= bottom; j++) {
    for (let i = left; i <= right; i++) cells.push([i, j]);
  }
  return cells;
}

/** 选区尺寸文案：宽×高 */
export function selectionSize(
  sel: { startI: number; startJ: number; endI: number; endJ: number } | null
): string {
  if (!sel) return '—';
  const w = Math.abs(sel.endI - sel.startI) + 1;
  const h = Math.abs(sel.endJ - sel.startJ) + 1;
  return `${w}×${h}`;
}

/* ------------------------------------------------------------------ *
 * 形状盖章（参考站的「形状 / 风格」贴纸：爱心 / 星星 / 圆形 / 菱形，
 * 风格分纯色 / 镂空 / 条纹）
 * ------------------------------------------------------------------ */

export type StickerShape = 'heart' | 'star' | 'circle' | 'diamond';
export type StickerStyle = 'plain' | 'lace' | 'ribbon';

export const STICKER_SHAPES: { key: StickerShape; label: string; icon: string }[] = [
  { key: 'heart', label: '爱心', icon: '♡' },
  { key: 'star', label: '星星', icon: '★' },
  { key: 'circle', label: '圆形', icon: '●' },
  { key: 'diamond', label: '菱形', icon: '◆' },
];

export const STICKER_STYLES: { key: StickerStyle; label: string }[] = [
  { key: 'plain', label: '纯色' },
  { key: 'lace', label: '镂空' },
  { key: 'ribbon', label: '条纹' },
];

/** 五角星的十个顶点（外圈 / 内圈交替） */
function starVertices(outer: number, inner: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let k = 0; k < 10; k++) {
    const r = k % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (k * Math.PI) / 5;
    pts.push([Math.cos(angle) * r, Math.sin(angle) * r]);
  }
  return pts;
}

/**
 * 参数方程心形：x = 16sin³t，y = 13cos t − 5cos2t − 2cos3t − cos4t。
 * 采样后按包围盒归一化到 [-1,1]（y 向上），再用多边形判断。
 */
const HEART_POLY: [number, number][] = (() => {
  const raw: [number, number][] = [];
  for (let k = 0; k < 240; k++) {
    const t = (k / 240) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y =
      13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    raw.push([x, y]);
  }
  const xs = raw.map((p) => p[0]);
  const ys = raw.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const span = Math.max(spanX, spanY);
  return raw.map(([x, y]) => [
    ((x - (minX + maxX) / 2) / span) * 2,
    -((y - (minY + maxY) / 2) / span) * 2,
  ]);
})();

/** 射线法判断点是否在多边形内 */
function pointInPolygon(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** 归一化坐标是否落在该形状里（x、y 都在 [-1,1]，y 向上） */
function insideShape(shape: StickerShape, x: number, y: number): boolean {
  switch (shape) {
    case 'circle':
      return x * x + y * y <= 1;
    case 'diamond':
      return Math.abs(x) + Math.abs(y) <= 1;
    case 'heart':
      return pointInPolygon(x, y, HEART_POLY);
    case 'star':
      return pointInPolygon(x, y, starVertices(1, 0.42));
  }
}

/**
 * 生成一个形状覆盖的格子（以 center 为中心）。
 * - plain 纯色：整个形状
 * - lace 镂空：棋盘格镂空
 * - ribbon 条纹：每三行留一条空行
 */
export function stickerCells(
  shape: StickerShape,
  style: StickerStyle,
  size: number,
  centerI: number,
  centerJ: number,
  dims?: GridDims
): CellCoord[] {
  const s = Math.max(3, Math.round(size));
  const half = (s - 1) / 2;
  const cells: CellCoord[] = [];
  for (let dy = 0; dy < s; dy++) {
    for (let dx = 0; dx < s; dx++) {
      const x = (dx - half) / half;
      const y = -(dy - half) / half;
      if (!insideShape(shape, x, y)) continue;
      if (style === 'lace' && (dx + dy) % 2 !== 0) continue;
      if (style === 'ribbon' && dy % 3 === 0) continue;
      const i = Math.round(centerI - half + dx);
      const j = Math.round(centerJ - half + dy);
      if (dims && (i < 0 || j < 0 || i >= dims.N || j >= dims.M)) continue;
      cells.push([i, j]);
    }
  }
  return cells;
}
