/**
 * 图层模型：主体层 + 贴纸层 + 参考图层。
 *
 * 为什么主体层是「网格」，贴纸层是「独立的一层」：
 *  - 主体层是照片像素化出来的网格，可逐格编辑（画笔 / 填充 / 直线…）；
 *  - 贴纸层是形状盖章生成的独立层，保存「形状参数 + 覆盖的格子」，
 *    形状参数保留下来可以再次编辑，格子集合用于渲染；
 *  - 两者的格子不重叠存放，避免「两套真相」（改了一处另一处没跟着变）。
 *
 * 渲染顺序：主体在下，贴纸层依次叠在上面，参考图最上（和现在的实现一致）。
 *
 * 为什么贴纸层不开放逐格编辑：
 *  贴纸是「一个整体」，逐格改它就得同时维护形状参数与格子集合两套描述。
 *  选定贴纸层时，画笔 / 填充 / 直线 / 矩形都禁用，只允许整体显隐 / 不透明度 /
 *  上下移 / 删除。要逐格改贴纸，正确做法是删掉重盖。
 */
import type { MappedPixel } from './pixelation';
import { TRANSPARENT_KEY, transparentColorData } from './pixelEditingUtils';
import { stickerCells, type CellCoord, type StickerShape, type StickerStyle } from './gridShapes';

export type LayerKind = 'subject' | 'sticker' | 'reference';

export interface StickerLayer {
  id: string;
  kind: 'sticker';
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  /** 形状参数（保留下来可以再次编辑） */
  shape: StickerShape;
  style: StickerStyle;
  size: number;
  /** 盖章用的颜色 */
  color: string;
  key: string;
  /** 盖章中心（改形状参数后据此重算格子） */
  centerI: number;
  centerJ: number;
  /** 覆盖的格子（渲染用） */
  cells: CellCoord[];
}

export interface ReferenceLayer {
  id: string;
  kind: 'reference';
  name: string;
  src: string;
  opacity: number;
  visible: boolean;
  locked: boolean;
}

/** 图层顺序即渲染顺序：数组靠后的画在上面 */
export type LayerList = StickerLayer[];

let seq = 0;
/** 生成一个图层 id（同一页面内递增即可，不需要全局唯一） */
export function nextLayerId(prefix = 'layer'): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}`;
}

export interface CreateStickerOptions {
  shape: StickerShape;
  style: StickerStyle;
  size: number;
  cells: CellCoord[];
  color: string;
  key: string;
  centerI: number;
  centerJ: number;
  name?: string;
}

/** 新建一个贴纸层 */
export function createStickerLayer(opts: CreateStickerOptions): StickerLayer {
  return {
    id: nextLayerId('sticker'),
    kind: 'sticker',
    name: opts.name ?? `贴纸 ${opts.shape}`,
    visible: true,
    locked: false,
    opacity: 1,
    shape: opts.shape,
    style: opts.style,
    size: opts.size,
    color: opts.color,
    key: opts.key,
    centerI: opts.centerI,
    centerJ: opts.centerJ,
    cells: opts.cells.map((c) => [c[0], c[1]] as CellCoord),
  };
}

/** 复制一层（贴纸复制后 id、名称都要换新的） */
export function duplicateStickerLayer(layers: LayerList, id: string): LayerList {
  const index = layers.findIndex((l) => l.id === id);
  if (index === -1) return layers;
  const src = layers[index];
  const copy: StickerLayer = {
    ...src,
    id: nextLayerId('sticker'),
    name: `${src.name} 副本`,
    cells: src.cells.map((c) => [c[0], c[1]] as CellCoord),
  };
  const next = [...layers];
  next.splice(index + 1, 0, copy);
  return next;
}

/** 删除一层 */
export function removeStickerLayer(layers: LayerList, id: string): LayerList {
  return layers.filter((l) => l.id !== id);
}

/** 上移 / 下移一层 */
export function moveStickerLayer(
  layers: LayerList,
  id: string,
  direction: 'up' | 'down'
): LayerList {
  const index = layers.findIndex((l) => l.id === id);
  if (index === -1) return layers;
  const target = direction === 'up' ? index + 1 : index - 1;
  if (target < 0 || target >= layers.length) return layers;
  const next = [...layers];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

/** 显隐切换 */
export function toggleStickerVisible(layers: LayerList, id: string): LayerList {
  return layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l));
}

/** 锁定切换 */
export function toggleStickerLocked(layers: LayerList, id: string): LayerList {
  return layers.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l));
}

/** 不透明度 */
export function setStickerOpacity(layers: LayerList, id: string, opacity: number): LayerList {
  const v = Math.min(1, Math.max(0.05, opacity));
  return layers.map((l) => (l.id === id ? { ...l, opacity: v } : l));
}

/** 改形状参数（再次编辑形状） */
export function updateStickerShape(
  layers: LayerList,
  id: string,
  patch: Partial<Pick<StickerLayer, 'shape' | 'style' | 'size' | 'color' | 'key'>>,
  dims?: { N: number; M: number }
): LayerList {
  return layers.map((l) => {
    if (l.id !== id) return l;
    const next = { ...l, ...patch };
    // 形状 / 风格 / 大小变了 → 覆盖的格子要重算（中心不变）
    if (patch.shape || patch.style || patch.size) {
      next.cells = stickerCells(
        next.shape,
        next.style,
        next.size,
        next.centerI,
        next.centerJ,
        dims
      );
    }
    return next;
  });
}

/**
 * 把可见的贴纸层叠到主体网格上，得到「实际看到的图纸」。
 *
 * 贴纸格子用半透明混合（opacity × 目标色 + 原有色），和参考图层的
 * 透明度观感一致；opacity = 1 时就是直接盖住。
 */
export function composeGrid(
  subject: MappedPixel[][] | null | undefined,
  layers: LayerList
): MappedPixel[][] | null {
  if (!subject) return null;
  const visible = layers.filter((l) => l.visible && l.cells.length > 0);
  if (visible.length === 0) return subject;

  const out = subject.map((row) => row.map((cell) => ({ ...cell })));
  for (const layer of visible) {
    const alpha = Math.min(1, Math.max(0, layer.opacity));
    for (const [i, j] of layer.cells) {
      const cur = out[j]?.[i];
      if (!cur) continue;
      const target =
        layer.key === TRANSPARENT_KEY
          ? { ...transparentColorData }
          : { key: layer.key, color: layer.color, isExternal: false };
      if (alpha >= 0.999) {
        out[j][i] = target;
        continue;
      }
      out[j][i] = {
        key: target.key,
        color: target.color,
        isExternal: cur.isExternal && alpha < 0.5,
      };
    }
  }
  return out;
}

/* ---------------- 草稿序列化 ---------------- */

/** 贴纸层存进草稿（IndexedDB）时的形状 */
export interface DraftStickerLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  shape: StickerShape;
  style: StickerStyle;
  size: number;
  color: string;
  key: string;
  centerI: number;
  centerJ: number;
  cells: CellCoord[];
}

/** 贴纸层 → 草稿结构 */
export function serializeStickerLayers(layers: LayerList): DraftStickerLayer[] {
  return layers.map((l) => ({
    id: l.id,
    name: l.name,
    visible: l.visible,
    locked: l.locked,
    opacity: l.opacity,
    shape: l.shape,
    style: l.style,
    size: l.size,
    color: l.color,
    key: l.key,
    centerI: l.centerI,
    centerJ: l.centerJ,
    cells: l.cells.map((c) => [c[0], c[1]] as CellCoord),
  }));
}

/** 草稿结构 → 贴纸层（校验字段，坏数据直接丢掉这一层） */
export function deserializeStickerLayers(input: unknown): LayerList {
  if (!Array.isArray(input)) return [];
  const out: LayerList = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const o = raw as Record<string, unknown>;
    if (typeof o.id !== 'string') continue;
    if (!Array.isArray(o.cells)) continue;
    const cells: CellCoord[] = [];
    for (const c of o.cells) {
      if (!Array.isArray(c) || c.length !== 2) continue;
      const i = Number(c[0]);
      const j = Number(c[1]);
      if (!Number.isInteger(i) || !Number.isInteger(j)) continue;
      cells.push([i, j]);
    }
    out.push({
      id: o.id,
      kind: 'sticker',
      name: typeof o.name === 'string' ? o.name : '贴纸',
      visible: o.visible !== false,
      locked: o.locked === true,
      opacity: typeof o.opacity === 'number' ? Math.min(1, Math.max(0.05, o.opacity)) : 1,
      shape: (typeof o.shape === 'string' ? o.shape : 'heart') as StickerShape,
      style: (typeof o.style === 'string' ? o.style : 'plain') as StickerStyle,
      size: typeof o.size === 'number' ? o.size : 15,
      color: typeof o.color === 'string' ? o.color : '#FFFFFF',
      key: typeof o.key === 'string' ? o.key : TRANSPARENT_KEY,
      centerI: typeof o.centerI === 'number' ? o.centerI : 0,
      centerJ: typeof o.centerJ === 'number' ? o.centerJ : 0,
      cells,
    });
  }
  return out;
}
