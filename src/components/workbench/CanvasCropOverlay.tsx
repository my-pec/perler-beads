'use client';

import React, { useRef, useState } from 'react';

/**
 * 框选裁剪画布：在画布上拖一个框，保留框内区域，框外丢弃。
 *
 * 参考站 2.0 有这个能力（文案是「框选保留区域 / 框外将丢弃，且不可撤销」）；
 * 我们按同样的交互结构做，视觉与文案自有：蓝色选框 + 自有提示。
 */

export interface CanvasCropRect {
  /** 左上角格坐标（含） */
  i0: number;
  j0: number;
  /** 右下角格坐标（含） */
  i1: number;
  j1: number;
}

interface CanvasCropOverlayProps {
  gridDimensions: { N: number; M: number };
  /** 画布元素（用来把鼠标位置换算成格坐标） */
  canvasEl: HTMLCanvasElement | null;
  onApply: (rect: CanvasCropRect) => void;
  onCancel: () => void;
}

export default function CanvasCropOverlay({
  gridDimensions,
  canvasEl,
  onApply,
  onCancel,
}: CanvasCropOverlayProps) {
  const [rect, setRect] = useState<CanvasCropRect | null>(null);
  const startRef = useRef<{ i: number; j: number } | null>(null);

  const toCell = (clientX: number, clientY: number) => {
    if (!canvasEl) return { i: 0, j: 0 };
    const r = canvasEl.getBoundingClientRect();
    const cw = r.width / gridDimensions.N;
    const ch = r.height / gridDimensions.M;
    const i = Math.floor((clientX - r.left) / cw);
    const j = Math.floor((clientY - r.top) / ch);
    return {
      i: Math.max(0, Math.min(gridDimensions.N - 1, i)),
      j: Math.max(0, Math.min(gridDimensions.M - 1, j)),
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const cell = toCell(e.clientX, e.clientY);
    startRef.current = cell;
    setRect({ i0: cell.i, j0: cell.j, i1: cell.i, j1: cell.j });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current) return;
    const cell = toCell(e.clientX, e.clientY);
    setRect({
      i0: Math.min(startRef.current.i, cell.i),
      j0: Math.min(startRef.current.j, cell.j),
      i1: Math.max(startRef.current.i, cell.i),
      j1: Math.max(startRef.current.j, cell.j),
    });
  };

  const handleUp = () => {
    startRef.current = null;
  };

  const cellWidth = canvasEl ? canvasEl.getBoundingClientRect().width / gridDimensions.N : 0;
  const cellHeight = canvasEl ? canvasEl.getBoundingClientRect().height / gridDimensions.M : 0;
  const width = rect ? rect.i1 - rect.i0 + 1 : 0;
  const height = rect ? rect.j1 - rect.j0 + 1 : 0;

  return (
    <div
      className="absolute inset-0 z-20 cursor-crosshair touch-none select-none"
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
    >
      {/* 选框：外圈压暗 + 蓝框 */}
      {rect && cellWidth > 0 && (
        <div
          className="pointer-events-none absolute rounded-sm border-2 border-blue-500 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
          style={{
            left: rect.i0 * cellWidth,
            top: rect.j0 * cellHeight,
            width: (rect.i1 - rect.i0 + 1) * cellWidth,
            height: (rect.j1 - rect.j0 + 1) * cellHeight,
          }}
        />
      )}

      {/* 浮动工具条：改 fixed 贴视口底部。
          原来挂在 absolute inset-0 的覆盖层上（覆盖层跟画布走），画布高于滚动容器时
          「确定」会随画布底部跑出视口，点不到。fixed 的定位上下文是视口，祖先链上没有
          transform/filter，所以不受滚动容器影响。
          覆盖层本身保持 z-20：抬到 z-35 的话它那层 touch-none 的透明面会盖住 z-30 的底栏、吃掉 tab 点击。
          工具条底边 = 88 + 34(安全区) = 122（离屏底），底栏顶边 = 42 + 64 = 106，两者不重叠。 */}
      <div
        className="pointer-events-auto fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md flex-wrap items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white/95 px-3 py-2 text-sm text-gray-700 shadow-xl backdrop-blur dark:border-gray-700 dark:bg-gray-900/95 dark:text-gray-200 lg:bottom-6"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <span className="font-medium">
          {rect ? `保留 ${width}×${height} 格` : '在画布上拖动框选'}
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400">框外会被丢弃</span>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[36px] rounded-lg border border-gray-200 px-3 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          取消
        </button>
        <button
          type="button"
          disabled={!rect || width < 2 || height < 2}
          onClick={() => rect && onApply(rect)}
          className="min-h-[36px] rounded-lg bg-blue-600 px-3 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          确定
        </button>
      </div>
    </div>
  );
}
