'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useModalStack } from '../../hooks/useModalStack';
import { useEscapeToClose } from '../../hooks/useEscapeToClose';

/**
 * 编辑图片弹窗：裁剪 + 格子对齐。
 *
 * 为什么需要（对齐参考站 2.0 的信息架构）：
 *   参考站上传照片后有一个全屏「编辑图片」弹窗，里面两种模式：
 *   - 裁剪：四角/边缘拖拽裁剪，底部是 旋转 / 水平翻转 / 垂直翻转 / 重置；
 *   - 格子对齐：在照片上摆一个取景框（框内按 3×3 分格），
 *     顶部显示「横向约 N 格」——N 就是这张照片横向占多少颗豆子，
 *     底部是 − / 缩放倍率 / + / 重置，并提示「拖动空白平移 · 拖动取景框调整」。
 *   确认后把裁好的图片和「取景框对齐信息」一起交回页面重新出图。
 *
 * 视觉与文案自有：参考站用红色取景框，我们用品牌蓝 + 网格线；不复制其样式表与文案。
 */

export type GridAlignment = {
  /** 裁剪框左上角相对取景框左上角的偏移（格，向右/向下为正） */
  offsetCols: number;
  offsetRows: number;
  /** 取景框内一格在原图像素里的边长（用于把照片按格子对齐到豆子网格） */
  cellSizePx: number;
};

export interface ImageEditResult {
  /** 裁剪 / 旋转 / 翻转后的图片（dataURL） */
  imageSrc: string;
  /** 格子对齐模式下算出的横向格数（= 横轴切割数量） */
  gridCount?: number;
  /** 格子对齐模式下算出的对齐信息；未使用格子对齐时为 null */
  gridAlignment?: GridAlignment | null;
}

interface ImageEditModalProps {
  imageSrc: string | null;
  /** 是否提供「格子对齐」模式（没有原始照片时关掉） */
  enableGridAlign?: boolean;
  onConfirm: (result: ImageEditResult) => void;
  onCancel: () => void;
}

type Mode = 'crop' | 'grid';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type EdgeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type HandleId = EdgeHandle | 'move' | 'pan' | 'none';

const FULL_BOX: Box = { x: 0, y: 0, w: 1, h: 1 };
/** 取景框默认占照片 1/3 宽（框内 3×3 分格 ⇒ 一格 = 1/9 照片宽） */
const DEFAULT_FRAME: Box = { x: 1 / 3, y: 1 / 3, w: 1 / 3, h: 1 / 3 };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const HANDLE_POS: Record<EdgeHandle, (b: Box) => { x: number; y: number }> = {
  nw: (b) => ({ x: b.x, y: b.y }),
  n: (b) => ({ x: b.x + b.w / 2, y: b.y }),
  ne: (b) => ({ x: b.x + b.w, y: b.y }),
  e: (b) => ({ x: b.x + b.w, y: b.y + b.h / 2 }),
  se: (b) => ({ x: b.x + b.w, y: b.y + b.h }),
  s: (b) => ({ x: b.x + b.w / 2, y: b.y + b.h }),
  sw: (b) => ({ x: b.x, y: b.y + b.h }),
  w: (b) => ({ x: b.x, y: b.y + b.h / 2 }),
};

const HANDLE_CURSOR: Record<EdgeHandle, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
};

export default function ImageEditModal({
  imageSrc,
  enableGridAlign = true,
  onConfirm,
  onCancel,
}: ImageEditModalProps) {
  useModalStack();
  useEscapeToClose(true, onCancel);
  const [mode, setMode] = useState<Mode>('crop');
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [cropBox, setCropBox] = useState<Box>({ ...FULL_BOX });
  const [frame, setFrame] = useState<Box>({ ...DEFAULT_FRAME });
  const [viewScale, setViewScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [img, setImg] = useState<HTMLImageElement | null>(null);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const dragRef = useRef<{
    handle: HandleId;
    startX: number;
    startY: number;
    startBox: Box;
    startPan: { x: number; y: number };
  } | null>(null);
  const [activeHandle, setActiveHandle] = useState<HandleId | null>(null);

  // 载入原图
  useEffect(() => {
    if (!imageSrc) {
      setImg(null);
      return;
    }
    const el = new window.Image();
    el.onload = () => setImg(el);
    el.src = imageSrc;
  }, [imageSrc]);

  // 记录容器尺寸
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      // 容器带 p-4：clientWidth 含 padding，必须减掉，否则画布比内容区宽 32px，
      // 被 overflow-hidden 裁掉右侧 16px（右下角裁剪把手按不到）。
      const cs = window.getComputedStyle(el);
      const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      setSize({
        w: Math.max(1, Math.round(el.clientWidth - padX)),
        h: Math.max(1, Math.round(el.clientHeight - padY)),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 旋转后图片的画布尺寸
  const natural = useMemo(() => {
    if (!img) return { w: 0, h: 0 };
    const swapped = rotation % 180 !== 0;
    return {
      w: swapped ? img.naturalHeight : img.naturalWidth,
      h: swapped ? img.naturalWidth : img.naturalHeight,
    };
  }, [img, rotation]);

  /** 图片在画布上的摆放（fit 缩放 + 居中） */
  const layout = useMemo(() => {
    if (!natural.w || !natural.h || !size.w || !size.h) {
      return { scale: 1, dw: 0, dh: 0, dx: 0, dy: 0 };
    }
    const scale = Math.min((size.w - 32) / natural.w, (size.h - 32) / natural.h, 1);
    const dw = natural.w * scale;
    const dh = natural.h * scale;
    return { scale, dw, dh, dx: (size.w - dw) / 2, dy: (size.h - dh) / 2 };
  }, [natural, size]);

  /** 取景框一格在原图里的边长 */
  const cellSizePx = useMemo(() => {
    if (!natural.w) return 1;
    return Math.max(1, (frame.w * natural.w) / 3);
  }, [frame, natural]);

  /** 「横向约 N 格」：从取景框左边缘到裁剪框右边缘，一共有多少颗豆子 */
  const gridCount = useMemo(() => {
    if (!natural.w) return 0;
    const spanPx = (cropBox.x + cropBox.w - frame.x) * natural.w;
    return Math.max(3, Math.round(spanPx / cellSizePx));
  }, [cropBox, frame, cellSizePx, natural]);

  /** 归一化坐标 → 屏幕坐标（格子对齐模式下要带上平移与缩放） */
  const toScreenPoint = useCallback(
    (nx: number, ny: number) => {
      const sx = layout.dx + nx * layout.dw;
      const sy = layout.dy + ny * layout.dh;
      if (mode !== 'grid') return { x: sx, y: sy };
      const cx = size.w / 2 + pan.x;
      const cy = size.h / 2 + pan.y;
      return {
        x: (sx - size.w / 2) * viewScale + cx,
        y: (sy - size.h / 2) * viewScale + cy,
      };
    },
    [layout, mode, pan, size, viewScale]
  );

  /** 画布坐标换算：归一化框 → 屏幕矩形 */
  const toScreen = useCallback(
    (b: Box) => {
      const p = toScreenPoint(b.x, b.y);
      const q = toScreenPoint(b.x + b.w, b.y + b.h);
      return { x: p.x, y: p.y, w: q.x - p.x, h: q.y - p.y };
    },
    [toScreenPoint]
  );

  // ---------------- 绘制 ----------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    if (!img) return;

    const drawPhoto = () => {
      ctx.save();
      ctx.translate(layout.dx + layout.dw / 2, layout.dy + layout.dh / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      ctx.drawImage(img, -natural.w / 2, -natural.h / 2, natural.w, natural.h);
      ctx.restore();
    };

    if (mode === 'crop') {
      drawPhoto();
      const r = toScreen(cropBox);
      // 框外压暗
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, size.w, r.y);
      ctx.fillRect(0, r.y + r.h, size.w, size.h - r.y - r.h);
      ctx.fillRect(0, r.y, r.x, r.h);
      ctx.fillRect(r.x + r.w, r.y, size.w - r.x - r.w, r.h);
      // 框线 + 三分线
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < 3; i++) {
        ctx.moveTo(r.x + (r.w * i) / 3, r.y);
        ctx.lineTo(r.x + (r.w * i) / 3, r.y + r.h);
        ctx.moveTo(r.x, r.y + (r.h * i) / 3);
        ctx.lineTo(r.x + r.w, r.y + (r.h * i) / 3);
      }
      ctx.stroke();
      // 四角把手
      ctx.fillStyle = '#ffffff';
      for (const id of ['nw', 'ne', 'se', 'sw'] as const) {
        const p = HANDLE_POS[id](cropBox);
        const s = toScreen({ x: p.x, y: p.y, w: 0, h: 0 });
        ctx.fillRect(s.x - 5, s.y - 5, 10, 10);
      }
      return;
    }

    // 格子对齐模式：照片可平移缩放 + 取景框
    ctx.save();
    ctx.translate(size.w / 2 + pan.x, size.h / 2 + pan.y);
    ctx.scale(viewScale, viewScale);
    ctx.translate(-size.w / 2, -size.h / 2);
    drawPhoto();
    ctx.restore();

    const f = toScreen(frame);
    // 取景框内 3×3 分格
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.clip();
    ctx.strokeStyle = 'rgba(37,99,235,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 3; i++) {
      ctx.moveTo(f.x + (f.w * i) / 3, f.y);
      ctx.lineTo(f.x + (f.w * i) / 3, f.y + f.h);
      ctx.moveTo(f.x, f.y + (f.h * i) / 3);
      ctx.lineTo(f.x + f.w, f.y + (f.h * i) / 3);
    }
    ctx.stroke();
    ctx.restore();
    // 取景框边线
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2;
    ctx.strokeRect(f.x, f.y, f.w, f.h);
    // 四角把手
    ctx.fillStyle = '#2563eb';
    for (const id of ['nw', 'ne', 'se', 'sw'] as const) {
      const p = HANDLE_POS[id](frame);
      const s = toScreen({ x: p.x, y: p.y, w: 0, h: 0 });
      ctx.fillRect(s.x - 5, s.y - 5, 10, 10);
    }
  }, [
    img,
    mode,
    rotation,
    flipH,
    flipV,
    cropBox,
    frame,
    viewScale,
    pan,
    size,
    layout,
    natural,
    toScreen,
  ]);

  // ---------------- 交互 ----------------
  const hitTest = useCallback(
    (px: number, py: number): HandleId => {
      const box = mode === 'crop' ? cropBox : frame;
      const r = toScreen(box);
      const inside = px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
      const threshold = 16;
      const ids = Object.keys(HANDLE_POS) as (keyof typeof HANDLE_POS)[];
      for (const id of ids) {
        const p = HANDLE_POS[id](box);
        const s = toScreen({ x: p.x, y: p.y, w: 0, h: 0 });
        if (Math.abs(px - s.x) <= threshold && Math.abs(py - s.y) <= threshold) return id;
      }
      return inside ? 'move' : 'none';
    },
    [mode, cropBox, frame, toScreen]
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const handle = hitTest(px, py);
      if (handle === 'none' && mode !== 'grid') return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        handle: handle === 'none' ? 'pan' : handle,
        startX: px,
        startY: py,
        startBox: mode === 'crop' ? { ...cropBox } : { ...frame },
        startPan: { ...pan },
      };
      setActiveHandle(handle === 'none' ? 'pan' : handle);
    },
    [hitTest, mode, cropBox, frame, pan]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;
      if (!drag) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dx = px - drag.startX;
      const dy = py - drag.startY;

      if (drag.handle === 'pan') {
        // 空白处平移照片
        setPan({ x: drag.startPan.x + dx, y: drag.startPan.y + dy });
        return;
      }

      const zoomK = mode === 'grid' ? viewScale : 1;
      const dxN = dx / ((layout.dw || 1) * zoomK);
      const dyN = dy / ((layout.dh || 1) * zoomK);
      const b = drag.startBox;
      const next: Box = { ...b };
      const h = drag.handle;
      if (h === 'move') {
        next.x = clamp(b.x + dxN, 0, 1 - b.w);
        next.y = clamp(b.y + dyN, 0, 1 - b.h);
      } else {
        if (h.includes('w')) {
          const right = b.x + b.w;
          next.x = clamp(b.x + dxN, 0, right - 0.05);
          next.w = right - next.x;
        }
        if (h.includes('e')) next.w = clamp(b.w + dxN, 0.05, 1 - b.x);
        if (h.includes('n')) {
          const bottom = b.y + b.h;
          next.y = clamp(b.y + dyN, 0, bottom - 0.05);
          next.h = bottom - next.y;
        }
        if (h.includes('s')) next.h = clamp(b.h + dyN, 0.05, 1 - b.y);
      }
      if (mode === 'crop') setCropBox(next);
      else setFrame(next);
    },
    [layout, mode]
  );

  const onPointerUp = useCallback(() => {
    dragRef.current = null;
    setActiveHandle(null);
  }, []);

  // 滚轮缩放（只在格子对齐模式）
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (mode !== 'grid') return;
      e.preventDefault();
      setViewScale((s) => clamp(s * (e.deltaY > 0 ? 0.92 : 1.08), 1, 8));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [mode]);

  // 背景滚动锁定
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // ---------------- 确认 ----------------
  const handleConfirm = useCallback(() => {
    if (!img) return;
    // 先把旋转 / 翻转后的图画到离屏画布
    const w = natural.w;
    const h = natural.h;
    const full = document.createElement('canvas');
    full.width = w;
    full.height = h;
    const fctx = full.getContext('2d');
    if (!fctx) return;
    fctx.translate(w / 2, h / 2);
    fctx.rotate((rotation * Math.PI) / 180);
    fctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    fctx.drawImage(img, -w / 2, -h / 2, w, h);

    // 再按裁剪框裁一刀
    const cw = Math.max(1, Math.round(cropBox.w * w));
    const ch = Math.max(1, Math.round(cropBox.h * h));
    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    const octx = out.getContext('2d');
    if (!octx) return;
    octx.fillStyle = '#FFFFFF';
    octx.fillRect(0, 0, cw, ch);
    octx.drawImage(full, Math.round(cropBox.x * w), Math.round(cropBox.y * h), cw, ch, 0, 0, cw, ch);

    const result: ImageEditResult = { imageSrc: out.toDataURL('image/png') };

    if (mode === 'grid' && enableGridAlign) {
      // 取景框左上角 = 图纸原点；裁剪框左上角相对它的偏移（格）
      const offsetCols = Math.round(((cropBox.x - frame.x) * w) / cellSizePx);
      const offsetRows = Math.round(((cropBox.y - frame.y) * h) / cellSizePx);
      result.gridCount = gridCount;
      result.gridAlignment = { offsetCols, offsetRows, cellSizePx };
    }    onConfirm(result);
  }, [
    img,
    natural,
    rotation,
    flipH,
    flipV,
    cropBox,
    frame,
    cellSizePx,
    gridCount,
    mode,
    enableGridAlign,
    onConfirm,
  ]);

  const resetAll = useCallback(() => {
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setCropBox({ ...FULL_BOX });
    setFrame({ ...DEFAULT_FRAME });
    setViewScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const switchMode = useCallback((next: Mode) => {
    setMode(next);
    setActiveHandle(null);
    dragRef.current = null;
  }, []);

  const showCropHint = mode === 'crop' && cropBox.w > 0.99 && cropBox.h > 0.99;
  const cursor =
    activeHandle === 'move' || activeHandle === 'pan'
      ? 'move'
      : activeHandle && activeHandle !== 'none'
        ? HANDLE_CURSOR[activeHandle as Exclude<HandleId, 'move' | 'pan' | 'none'>]
        : mode === 'grid'
          ? 'grab'
          : 'crosshair';

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-950/95">
      {/* 顶栏 */}
      <div className="flex items-center justify-between bg-slate-900/80 px-5 pb-3 pt-3" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] min-w-[60px] px-3 text-sm text-white/70 transition-colors hover:text-white"
        >
          取消
        </button>
        <span className="text-sm text-white/60">{mode === 'crop' ? '编辑图片' : '格子对齐'}</span>
        <button
          type="button"
          onClick={handleConfirm}
          className="min-h-[44px] min-w-[60px] px-3 text-sm font-semibold text-blue-400 transition-colors hover:text-blue-300"
        >
          完成
        </button>
      </div>

      {/* 模式切换 */}
      {enableGridAlign && (
        <div className="flex justify-center gap-3 bg-slate-900/60 py-2.5">
          {(
            [
              ['crop', '裁剪'],
              ['grid', '格子对齐'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => switchMode(key)}
              className={`min-h-[44px] rounded-full px-6 text-sm transition-colors ${
                mode === key
                  ? key === 'crop'
                    ? 'bg-white text-slate-900'
                    : 'bg-blue-600 text-white'
                  : 'bg-white/10 text-white/70 hover:bg-white/20'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* 格子对齐：横向约 N 格 */}
      {mode === 'grid' && (
        <div className="bg-slate-900/60 py-2 text-center">
          <span className="text-lg font-bold text-blue-400">横向约 {gridCount} 格</span>
          {viewScale !== 1 && (
            <span className="ml-3 text-sm text-white/50">{viewScale.toFixed(1)}x</span>
          )}
        </div>
      )}

      {/* 画布 */}
      <div ref={wrapRef} className="relative flex flex-1 items-center justify-center overflow-hidden p-4">
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="touch-none"
          style={{ cursor, width: size.w, height: size.h }}
        />
        {showCropHint && (
          <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 animate-pulse rounded-full bg-black/60 px-4 py-2 text-xs text-white/80">
            拖动四角或边缘裁剪图片
          </div>
        )}
      </div>

      {/* 底部工具条 */}
      <div
        className="bg-slate-900/80 px-4 py-4"
        style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
      >
        {mode === 'crop' ? (
          <div className="grid w-full grid-cols-4 gap-2">
            <ToolbarButton label="旋转" onClick={() => setRotation((r) => (r + 90) % 360)} />
            <ToolbarButton label="水平翻转" active={flipH} onClick={() => setFlipH((v) => !v)} />
            <ToolbarButton label="垂直翻转" active={flipV} onClick={() => setFlipV((v) => !v)} />
            <ToolbarButton label="重置" onClick={resetAll} />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <div className="flex items-center justify-center gap-5">
              <button
                type="button"
                onClick={() => setViewScale((s) => clamp(s / 1.2, 1, 8))}
                disabled={viewScale <= 1}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-xl font-bold text-white/70 transition-colors hover:bg-white/20 disabled:opacity-30"
              >
                −
              </button>
              <span className="w-14 text-center text-sm tabular-nums text-white/60">
                {viewScale.toFixed(1)}x
              </span>
              <button
                type="button"
                onClick={() => setViewScale((s) => clamp(s * 1.2, 1, 8))}
                disabled={viewScale >= 8}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-xl font-bold text-white/70 transition-colors hover:bg-white/20 disabled:opacity-30"
              >
                +
              </button>
              {viewScale !== 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setViewScale(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="min-h-[44px] rounded-full bg-white/10 px-4 text-sm text-white/70 transition-colors hover:bg-white/20"
                >
                  重置
                </button>
              )}
            </div>
            <p className="text-xs text-white/40">拖动取景框选位置 · 拖动空白平移 · 双指或 ＋/－ 缩放</p>
          </div>
        )}
      </div>
    </div>
  );
}

function ToolbarButton({
  label,
  onClick,
  active = false,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[48px] rounded-lg text-sm font-medium transition-colors ${
        active ? 'bg-blue-600 text-white' : 'bg-white/10 text-white/70 hover:bg-white/20'
      }`}
    >
      {label}
    </button>
  );
}
