/**
 * 编辑历史（撤销 / 重做）：按「操作」分组的差分栈。
 *
 * 为什么不用整图快照：
 *  - 整图深拷贝在 300×300 时单条约 5–6MB，堆 50 条就是 250MB+；
 *  - 差分只存改动的那几格（一次笔划通常几十格），单条几 KB；
 *  - 而且一次拖拽 = 一条记录（对标产品也是「一次操作一步撤销」）。
 *
 * 一条记录 = { label, changes[], beforeStats, afterStats, beforeExcluded?, afterExcluded? }
 *  - changes 存每格改动前后的值（存引用，不复制对象）；
 *  - stats 是改动前后的颜色统计，撤销时直接写回，不用重算；
 *  - excluded 是色板排除集快照：颜色排除这类「同时改了色板」的操作要一起还原。
 */
import type { MappedPixel } from './pixelation';
import type { LayerList } from './layers';

export interface CellChange {
  i: number;
  j: number;
  before: MappedPixel;
  after: MappedPixel;
}

export interface EditStats {
  colorCounts: { [key: string]: { count: number; color: string } };
  totalBeadCount: number;
}

export interface EditEntry {
  label: string;
  changes: CellChange[];
  beforeStats: EditStats;
  afterStats: EditStats;
  /** 色板排除集快照（hex 列表） */
  beforeExcluded?: string[];
  afterExcluded?: string[];
  /** 贴纸层快照：形状盖章这类只动图层、不动网格的操作靠它撤销 */
  beforeLayers?: LayerList;
  afterLayers?: LayerList;
}

/** 每栈最多 100 条（与对标产品一致） */
export const MAX_HISTORY_ENTRIES = 100;
/** 每栈累计改动格数上限，超了从最旧的开始丢（避免整图换色把内存打爆） */
export const MAX_HISTORY_CHANGES = 300000;

function sameCell(a: MappedPixel, b: MappedPixel): boolean {
  return a.key === b.key && a.color === b.color && !!a.isExternal === !!b.isExternal;
}

/**
 * 两张网格的差异。尺寸不一致时只比较重叠区域——
 * 尺寸变了属于「换图/改尺寸」，那种操作应当清空历史而不是用差分表达。
 */
export function diffGrids(before: MappedPixel[][], after: MappedPixel[][]): CellChange[] {
  const changes: CellChange[] = [];
  const h = Math.min(before.length, after.length);
  for (let j = 0; j < h; j++) {
    const rowB = before[j];
    const rowA = after[j];
    if (!rowB || !rowA) continue;
    const w = Math.min(rowB.length, rowA.length);
    for (let i = 0; i < w; i++) {
      const b = rowB[i];
      const a = rowA[i];
      if (!b || !a) continue;
      if (sameCell(b, a)) continue;
      changes.push({ i, j, before: b, after: a });
    }
  }
  return changes;
}

/** 把一组改动应用到网格上（dir='before' 回退，'after' 重做） */
export function applyChanges(
  rows: MappedPixel[][],
  changes: CellChange[],
  dir: 'before' | 'after'
): MappedPixel[][] {
  const next = rows.map((row) => [...row]);
  for (const c of changes) {
    const row = next[c.j];
    if (!row || row[c.i] === undefined) continue;
    // 复制一份再写回去：历史记录里存的是对象引用，
    // 直接挂上去的话以后谁原地改了格子，历史里的「改动前」也会跟着变。
    row[c.i] = dir === 'before' ? { ...c.before } : { ...c.after };
  }
  return next;
}

/**
 * 压栈并执行上限策略：
 *  - 超过 100 条 → 丢最旧的；
 *  - 累计改动格数超过 300000 → 继续丢最旧的（至少保留 1 条）。
 * 返回是否发生了丢弃（调用方据此提示一次「撤销历史已达上限」）。
 */
export function pushWithLimits(
  stack: EditEntry[],
  entry: EditEntry
): { stack: EditEntry[]; dropped: boolean } {
  const next = [...stack, entry];
  let total = next.reduce((sum, e) => sum + e.changes.length, 0);
  let dropped = false;
  while (next.length > MAX_HISTORY_ENTRIES || (total > MAX_HISTORY_CHANGES && next.length > 1)) {
    const old = next.shift();
    if (!old) break;
    total -= old.changes.length;
    dropped = true;
  }
  return { stack: next, dropped };
}

/** 两个栈的累计改动格数（自测/调试用） */
export function totalChanges(stack: EditEntry[]): number {
  return stack.reduce((sum, e) => sum + e.changes.length, 0);
}
