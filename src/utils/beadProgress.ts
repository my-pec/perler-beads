/**
 * 拼豆施工进度：按颜色统计「已放 / 还剩多少」，并给出当前该摆的颜色。
 *
 * 对齐参考站 2.0 的「拼豆」模式：它显示当前色号、该色完成度百分比、
 * 已放颗数与计时器，点格子即标记为已摆放。
 */
import { MappedPixel } from './pixelation';

/** 单元格索引键 */
export function cellKey(i: number, j: number): string {
  return `${i},${j}`;
}

/**
 * 引导模式：决定「下一个该摆哪种颜色」。
 * 对齐参考站拼豆面板「引导」页签里的三项。
 */
export type BeadGuidanceMode = 'nearest' | 'largest' | 'edge-first';

export const BEAD_GUIDANCE_MODES: { key: BeadGuidanceMode; label: string; hint: string }[] = [
  { key: 'nearest', label: '最近优先', hint: '优先摆离上次摆放位置最近的颜色' },
  { key: 'largest', label: '大块优先', hint: '优先摆剩余颗数最多的颜色' },
  { key: 'edge-first', label: '边缘优先', hint: '优先摆靠近图纸外沿的颜色' },
];

export interface BeadColorStat {
  /** 色号（MARD 之类的显示键） */
  key: string;
  /** 颜色值 */
  color: string;
  /** 总颗数 */
  total: number;
  /** 已摆放 */
  placed: number;
  /** 还剩 */
  remaining: number;
  /** 完成百分比 0~100 */
  percent: number;
  /** 还没摆的格子坐标，用来算「最近 / 边缘」 */
  remainingCells: [number, number][];
}

/**
 * 统计每种颜色的进度。
 * placed 用 "i,j" 形式的键集合表示。
 */
export function computeBeadStats(
  data: MappedPixel[][] | null,
  dims: { N: number; M: number } | null,
  placed: Set<string>
): BeadColorStat[] {
  if (!data || !dims) return [];
  const map = new Map<
    string,
    { color: string; total: number; placed: number; remainingCells: [number, number][] }
  >();
  for (let j = 0; j < dims.M; j++) {
    for (let i = 0; i < dims.N; i++) {
      const cell = data[j]?.[i];
      if (!cell || cell.isExternal || !cell.key) continue;
      const entry = map.get(cell.key) || {
        color: cell.color,
        total: 0,
        placed: 0,
        remainingCells: [],
      };
      entry.total += 1;
      if (placed.has(cellKey(i, j))) entry.placed += 1;
      else entry.remainingCells.push([i, j]);
      map.set(cell.key, entry);
    }
  }
  return [...map.entries()]
    .map(([key, v]) => ({
      key,
      color: v.color,
      total: v.total,
      placed: v.placed,
      remaining: v.total - v.placed,
      percent: v.total > 0 ? Math.round((v.placed / v.total) * 100) : 0,
      remainingCells: v.remainingCells,
    }))
    .sort((a, b) => b.remaining - a.remaining || b.total - a.total);
}

/** 引导上下文：最后一次摆放的位置 + 网格尺寸 */
export interface BeadGuidanceContext {
  /** 上一次摆放的格子（没有就从画布中心算） */
  lastPlaced?: { i: number; j: number } | null;
  dims: { N: number; M: number };
}

/** 某个颜色离参考点的最近距离（曼哈顿距离，够用且快） */
function nearestDistance(cells: [number, number][], pi: number, pj: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const [i, j] of cells) {
    const d = Math.abs(i - pi) + Math.abs(j - pj);
    if (d < best) best = d;
  }
  return best;
}

/** 某个颜色离图纸外沿的最近距离（0 = 就在边上） */
function edgeDistance(cells: [number, number][], dims: { N: number; M: number }): number {
  let best = Number.POSITIVE_INFINITY;
  for (const [i, j] of cells) {
    const d = Math.min(i, j, dims.N - 1 - i, dims.M - 1 - j);
    if (d < best) best = d;
  }
  return best;
}

/**
 * 当前该摆的颜色。
 * - largest（大块优先）：剩余最多的那种
 * - nearest（最近优先）：离上次摆放位置最近的那种
 * - edge-first（边缘优先）：最靠近图纸外沿的那种
 */
export function pickNextColor(
  stats: BeadColorStat[],
  mode: BeadGuidanceMode = 'largest',
  context?: BeadGuidanceContext
): BeadColorStat | null {
  const candidates = stats.filter((s) => s.remaining > 0);
  if (candidates.length === 0) return stats[0] ?? null;

  if (mode === 'nearest' && context) {
    const pi = context.lastPlaced?.i ?? Math.floor(context.dims.N / 2);
    const pj = context.lastPlaced?.j ?? Math.floor(context.dims.M / 2);
    const scored = candidates
      .map((s) => ({ s, d: nearestDistance(s.remainingCells, pi, pj) }))
      .sort((a, b) => a.d - b.d || b.s.remaining - a.s.remaining);
    return scored[0].s;
  }

  if (mode === 'edge-first' && context) {
    const scored = candidates
      .map((s) => ({ s, d: edgeDistance(s.remainingCells, context.dims) }))
      .sort((a, b) => a.d - b.d || b.s.remaining - a.s.remaining);
    return scored[0].s;
  }

  return [...candidates].sort((a, b) => b.remaining - a.remaining || b.total - a.total)[0];
}

/** 按引导模式给颜色列表排序（面板上的色块列表用） */
export function sortBeadStats(
  stats: BeadColorStat[],
  mode: BeadGuidanceMode = 'largest',
  context?: BeadGuidanceContext
): BeadColorStat[] {
  const copy = [...stats];
  if (mode === 'nearest' && context) {
    const pi = context.lastPlaced?.i ?? Math.floor(context.dims.N / 2);
    const pj = context.lastPlaced?.j ?? Math.floor(context.dims.M / 2);
    return copy.sort(
      (a, b) =>
        nearestDistance(a.remainingCells, pi, pj) - nearestDistance(b.remainingCells, pi, pj) ||
        b.remaining - a.remaining
    );
  }
  if (mode === 'edge-first' && context) {
    return copy.sort(
      (a, b) =>
        edgeDistance(a.remainingCells, context.dims) - edgeDistance(b.remainingCells, context.dims) ||
        b.remaining - a.remaining
    );
  }
  return copy.sort((a, b) => b.remaining - a.remaining || b.total - a.total);
}

/** 秒 → mm:ss（超过一小时用 h:mm:ss） */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}
