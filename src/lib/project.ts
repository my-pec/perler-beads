/**
 * 云端图纸的完整网格序列化。
 *
 * 为什么不用 JSON.stringify 直接存 MappedPixel[][]
 *  - 每格是 {key, color} 两个字段，一个 100×100 的图纸要 400KB 以上，
 *    300×300 直接超后端 512KB 上限；
 *  - 这里把颜色去重成调色板（colors/keys），格子只存一个整数下标，
 *    100×100 大约 30KB，300×300 大约 270KB，稳稳在上限内。
 *
 * 格式：
 *   { v:1, w, h, colors:["#rrggbb"], keys:["A3"], cells:[index | -1] }
 *   - cells 长度 = w×h，按行优先；-1 表示空白（外部/透明）
 */
import { PixelationMode, type MappedPixel, type DespeckleMode } from '../utils/pixelation';
import { buildPreview, type PreviewPayload } from './preview';

export const GRID_VERSION = 1;
/** 服务端按 512KB 截断，这里留一点余量 */
export const GRID_MAX_SIDE = 512;

export interface GridPayload {
  v: 1;
  w: number;
  h: number;
  colors: string[];
  keys: string[];
  cells: number[];
  /**
   * 生成这张网格时用的处理模式。
   * 旧版本 payload 没有这个字段，恢复时回退到 Dominant（当时的默认）。
   */
  mode?: PixelationMode;
  /** 是否开过「清理孤立杂点」；旧 payload 视为 off */
  despeckle?: DespeckleMode;
}

export interface SerializeOptions {
  mode?: PixelationMode;
  despeckle?: DespeckleMode;
}

export interface SaveBundle {
  data: GridPayload;
  preview: PreviewPayload;
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * 整张网格 → 云端 payload（不含缩略图）。
 * 本地草稿存储复用同一格式（见 src/utils/draftStore.ts），只是不要缩略图。
 */
export function serializeGridData(
  rows: MappedPixel[][] | null | undefined,
  options?: SerializeOptions
): GridPayload | null {
  if (!rows || rows.length === 0) return null;
  const h = rows.length;
  const w = rows[0]?.length ?? 0;
  if (w < 1) return null;

  const colors: string[] = [];
  const keys: string[] = [];
  const indexByHex = new Map<string, number>();
  const cells = new Array<number>(w * h).fill(-1);
  let filled = 0;

  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const cell = row[x];
      if (!cell || cell.isExternal || !cell.color) continue;
      const hex = cell.color.toUpperCase();
      if (!HEX.test(hex)) continue;
      let i = indexByHex.get(hex);
      if (i === undefined) {
        i = colors.length;
        colors.push(hex);
        keys.push(cell.key || hex);
        indexByHex.set(hex, i);
      }
      cells[y * w + x] = i;
      filled++;
    }
  }

  if (filled === 0) return null;

  return {
    v: GRID_VERSION,
    w,
    h,
    colors,
    keys,
    cells,
    ...(options?.mode ? { mode: options.mode } : {}),
    ...(options?.despeckle ? { despeckle: options.despeckle } : {}),
  };
}

/** 整张网格 → 云端 payload + 缩略图 */
export function serializeGrid(
  rows: MappedPixel[][] | null | undefined,
  options?: SerializeOptions
): SaveBundle | null {
  const data = serializeGridData(rows, options);
  if (!data || !rows) return null;

  const preview = buildPreview(rows, 32);
  if (!preview) return null;

  return { data, preview };
}

export interface DeserializedGrid {
  rows: MappedPixel[][];
  w: number;
  h: number;
  /** 保存时的处理模式；旧数据没有则为 undefined */
  mode?: PixelationMode;
  despeckle?: DespeckleMode;
}

const MODE_VALUES = new Set<string>(Object.values(PixelationMode));

/**
 * 界面上还能选的处理模式。实验期的 5 个算法（分箱众数/感知均值/最小误差/簇内均值/中位数）
 * 已从调整面板撤掉，但枚举仍保留给 verify/ 实验台用。旧草稿或云端作品里若存着这 5 个值，
 * 恢复后会变成「四个按钮全不选中」，所以在这里归一到全局中位。
 */
const SELECTABLE_MODES = new Set<string>([
  PixelationMode.MedianCut,
  PixelationMode.GlobalKMeans,
  PixelationMode.Dominant,
  PixelationMode.Average,
]);

/** 云端 payload → 页面能直接用的 MappedPixel[][]（带完整校验） */
export function deserializeGrid(input: unknown): DeserializedGrid | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const o = input as Record<string, unknown>;
  if (o.v !== GRID_VERSION) return null;

  const w = Number(o.w);
  const h = Number(o.h);
  if (!Number.isInteger(w) || !Number.isInteger(h)) return null;
  if (w < 1 || h < 1 || w > GRID_MAX_SIDE || h > GRID_MAX_SIDE) return null;

  if (!Array.isArray(o.colors) || !Array.isArray(o.keys)) return null;
  if (o.colors.length > 512 || o.colors.length !== o.keys.length) return null;
  if (!o.colors.every((c) => typeof c === 'string' && HEX.test(c))) return null;

  if (!Array.isArray(o.cells) || o.cells.length !== w * h) return null;

  const colors = o.colors as string[];
  const keys = o.keys as string[];
  const cells = o.cells as unknown[];
  const storedMode =
    typeof o.mode === 'string' && MODE_VALUES.has(o.mode)
      ? (o.mode as PixelationMode)
      : undefined;
  const mode = storedMode === undefined
    ? undefined
    : SELECTABLE_MODES.has(storedMode) ? storedMode : PixelationMode.MedianCut;
  const despeckle =
    o.despeckle === 'off' || o.despeckle === 'islandLowFreq'
      ? (o.despeckle as DespeckleMode)
      : undefined;

  const rows: MappedPixel[][] = [];
  for (let y = 0; y < h; y++) {
    const row: MappedPixel[] = [];
    for (let x = 0; x < w; x++) {
      const raw = cells[y * w + x];
      const idx = typeof raw === 'number' ? raw : -1;
      if (idx < 0 || idx >= colors.length) {
        row.push({ key: '', color: '#FFFFFF', isExternal: true });
      } else {
        row.push({
          key: typeof keys[idx] === 'string' ? keys[idx] : '',
          color: colors[idx],
          isExternal: false,
        });
      }
    }
    rows.push(row);
  }
  return { rows, w, h, mode, despeckle };
}

/** 统计非空格子数与用色数，给保存弹窗显示 */
export function gridStats(payload: GridPayload) {
  let beads = 0;
  for (const v of payload.cells) if (v >= 0) beads++;
  return { beads, colors: payload.colors.length };
}
