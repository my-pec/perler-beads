'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { clampSide, MAX_CANVAS_SIDE, MIN_CANVAS_SIDE } from '../../utils/canvasOps';
import { useModalStack } from '../../hooks/useModalStack';
import { useEscapeToClose } from '../../hooks/useEscapeToClose';

interface CanvasSizeDialogProps {
  isOpen: boolean;
  current: { N: number; M: number } | null;
  onClose: () => void;
  onApply: (width: number, height: number, anchor: number) => void;
  /** 框选裁剪画布（保留框内区域） */
  onStartCrop?: () => void;
}

const ANCHOR_LABELS = [
  '左上',
  '上',
  '右上',
  '左',
  '居中',
  '右',
  '左下',
  '下',
  '右下',
];

export default function CanvasSizeDialog({
  isOpen,
  current,
  onClose,
  onApply,
  onStartCrop,
}: CanvasSizeDialogProps) {
  useModalStack(isOpen);
  useEscapeToClose(isOpen, onClose);
  const [widthInput, setWidthInput] = useState('29');
  const [heightInput, setHeightInput] = useState('29');
  const [anchor, setAnchor] = useState(4);

  useEffect(() => {
    if (!isOpen) return;
    setWidthInput(String(current?.N ?? 29));
    setHeightInput(String(current?.M ?? 29));
    setAnchor(4);
  }, [isOpen, current?.N, current?.M]);

  const parsed = useMemo(() => {
    const w = Number(widthInput);
    const h = Number(heightInput);
    const valid =
      Number.isInteger(w) &&
      Number.isInteger(h) &&
      w >= MIN_CANVAS_SIDE &&
      w <= MAX_CANVAS_SIDE &&
      h >= MIN_CANVAS_SIDE &&
      h <= MAX_CANVAS_SIDE;
    return { w, h, valid };
  }, [widthInput, heightInput]);

  if (!isOpen) return null;

  const step = (delta: number) => {
    const w = clampSide((Number(widthInput) || 29) + delta);
    const h = clampSide((Number(heightInput) || 29) + delta);
    setWidthInput(String(w));
    setHeightInput(String(h));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="max-h-[90dvh] w-full max-w-sm overflow-y-auto overscroll-contain rounded-xl bg-white shadow-xl dark:bg-gray-800">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3 dark:border-gray-700">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">画布尺寸</h3>
          <button
            type="button"
            onClick={onClose}
            className="grid h-10 w-10 place-items-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-700 dark:hover:text-gray-200"
            aria-label="关闭"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-[11px] text-gray-500 dark:bg-gray-900/40 dark:text-gray-400">
            当前 {current?.N ?? '—'}×{current?.M ?? '—'}；调整会保留已绘内容，不可撤销。
          </p>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => step(5)}
              className="h-10 rounded-md border border-gray-200 px-3 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
            >
              扩大 5
            </button>
            <span className="text-[11px] text-gray-400 dark:text-gray-500">宽高各加/减 5 格</span>
            <button
              type="button"
              onClick={() => step(-5)}
              className="h-10 rounded-md border border-gray-200 px-3 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
            >
              缩小 5
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs text-gray-600 dark:text-gray-300">宽度（列）</span>
              <input
                type="number"
                min={MIN_CANVAS_SIDE}
                max={MAX_CANVAS_SIDE}
                value={widthInput}
                onChange={(event) => setWidthInput(event.target.value)}
                className="h-11 w-full rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900 focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-gray-600 dark:text-gray-300">高度（行）</span>
              <input
                type="number"
                min={MIN_CANVAS_SIDE}
                max={MAX_CANVAS_SIDE}
                value={heightInput}
                onChange={(event) => setHeightInput(event.target.value)}
                className="h-11 w-full rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900 focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
              />
            </label>
          </div>

          <div>
            <p className="mb-1.5 text-xs text-gray-600 dark:text-gray-300">内容锚点</p>
            <div className="grid w-32 grid-cols-3 gap-1">
              {ANCHOR_LABELS.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  aria-label={label}
                  title={label}
                  onClick={() => setAnchor(index)}
                  className={`grid h-10 place-items-center rounded border transition-colors ${
                    anchor === index
                      ? 'border-blue-500 bg-blue-50 text-blue-600 dark:border-blue-400 dark:bg-blue-900/40 dark:text-blue-200'
                      : 'border-gray-200 bg-white text-gray-300 hover:border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-500'
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-sm ${
                      anchor === index ? 'bg-blue-500 dark:bg-blue-300' : 'bg-gray-300 dark:bg-gray-500'
                    }`}
                  />
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
              锚点决定原有内容停在哪一侧，新增的空间补在另一侧；缩小时超出的部分会被裁掉。
            </p>
          </div>

          {!parsed.valid && (
            <p className="text-[11px] text-red-500">
              宽高需为 {MIN_CANVAS_SIDE}–{MAX_CANVAS_SIDE} 之间的整数
            </p>
          )}

          {onStartCrop && (
            <button
              type="button"
              onClick={onStartCrop}
              className="flex min-h-[40px] w-full items-center justify-center rounded-lg border border-gray-200 px-3 text-xs text-gray-600 transition-colors hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:text-gray-300 dark:hover:border-blue-500/60 dark:hover:text-blue-300"
            >
              框选裁剪画布（只保留选中的区域）
            </button>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 px-5 py-3 dark:border-gray-700">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] items-center rounded-lg bg-gray-100 px-4 text-xs text-gray-700 transition-colors hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!parsed.valid}
            onClick={() => onApply(parsed.w, parsed.h, anchor)}
            className="inline-flex min-h-[40px] items-center rounded-lg bg-gray-900 px-4 text-xs font-medium text-white transition-colors hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
          >
            应用
          </button>
        </div>
      </div>
    </div>
  );
}
