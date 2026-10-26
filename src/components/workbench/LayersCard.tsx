'use client';

import React, { useEffect, useRef } from 'react';
import {
  STICKER_SHAPES,
  STICKER_STYLES,
  stickerCells,
  type StickerShape,
  type StickerStyle,
} from '../../utils/gridShapes';
import type { StickerLayer } from '../../utils/layers';

export interface ReferenceLayer {
  id: string;
  name: string;
  src: string;
  opacity: number;
  visible: boolean;
  locked: boolean;
}

interface LayersCardProps {
  mainSize: string;
  mainVisible: boolean;
  mainLocked: boolean;
  onToggleMainVisible: () => void;
  onToggleMainLocked: () => void;
  referenceLayers: ReferenceLayer[];
  onAddReferenceFiles: (files: FileList | null) => void;
  onToggleReferenceVisible: (id: string) => void;
  onToggleReferenceLocked: (id: string) => void;
  onDuplicateReference: (id: string) => void;
  onRemoveReference: (id: string) => void;
  /** 图层上移 / 下移 */
  onMoveReference: (id: string, direction: 'up' | 'down') => void;
  onReferenceOpacityChange: (id: string, opacity: number) => void;
  /** 贴纸层（形状盖章生成，可显隐 / 锁定 / 复制 / 上下移 / 删除） */
  stickerLayers: StickerLayer[];
  selectedStickerId: string | null;
  onSelectSticker: (id: string | null) => void;
  onToggleStickerVisible: (id: string) => void;
  onToggleStickerLocked: (id: string) => void;
  onDuplicateSticker: (id: string) => void;
  onRemoveSticker: (id: string) => void;
  onMoveSticker: (id: string, direction: 'up' | 'down') => void;
  onStickerOpacityChange: (id: string, opacity: number) => void;
  /** 贴纸设置区：改形状 / 风格 / 大小 / 颜色 */
  onStickerShapeChange: (
    id: string,
    patch: Partial<Pick<StickerLayer, 'shape' | 'style' | 'size' | 'color' | 'key'>>
  ) => void;
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
  active,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
        active
          ? 'text-blue-600 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-900/40'
          : 'text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-500 dark:hover:bg-gray-700 dark:hover:text-gray-200'
      }`}
    >
      {children}
    </button>
  );
}

const EyeIcon = ({ off }: { off?: boolean }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    {off && <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18" />}
  </svg>
);

const LockIcon = ({ open }: { open?: boolean }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    {open ? (
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 11V7a4 4 0 017-2.65" />
    ) : (
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 11V7a4 4 0 118 0v4" />
    )}
  </svg>
);

const CopyIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
  </svg>
);

const TrashIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M8 6V4h8v2m-9 0l1 14h8l1-14" />
  </svg>
);

const PlusIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
  </svg>
);

const ArrowUpIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5M5 12l7-7 7 7" />
  </svg>
);

const ArrowDownIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M19 12l-7 7-7-7" />
  </svg>
);

export default function LayersCard({
  mainSize,
  mainVisible,
  mainLocked,
  onToggleMainVisible,
  onToggleMainLocked,
  referenceLayers,
  onAddReferenceFiles,
  onToggleReferenceVisible,
  onToggleReferenceLocked,
  onDuplicateReference,
  onRemoveReference,
  onMoveReference,
  onReferenceOpacityChange,
  stickerLayers,
  selectedStickerId,
  onSelectSticker,
  onToggleStickerVisible,
  onToggleStickerLocked,
  onDuplicateSticker,
  onRemoveSticker,
  onMoveSticker,
  onStickerOpacityChange,
  onStickerShapeChange,
}: LayersCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedSticker = stickerLayers.find((l) => l.id === selectedStickerId) || null;

  // 形状盖章预览：160×160 的方格，直接复用真正盖章用的 stickerCells，
  // 所以看到的形状/风格/大小与点下去画到网格上的完全一致（不是另画的示意图）。
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !selectedSticker) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const BOX = 160;
    const dpr = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 2);
    canvas.width = BOX * dpr;
    canvas.height = BOX * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, BOX, BOX);

    const size = Math.max(3, Math.round(selectedSticker.size));
    const cell = BOX / size;

    // 细网格线：浅灰半透明，在明暗两种主题下都看得见
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1;
    for (let k = 0; k <= size; k++) {
      const p = Math.round(k * cell) + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, BOX);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(BOX, p);
      ctx.stroke();
    }

    const half = (size - 1) / 2;
    const cells = stickerCells(selectedSticker.shape, selectedSticker.style, size, half, half);
    ctx.fillStyle = selectedSticker.color || '#EC4899';
    for (const [i, j] of cells) {
      const w = Math.max(1, cell - 1);
      ctx.fillRect(i * cell + 0.5, j * cell + 0.5, w, w);
    }
  }, [selectedSticker]);

  return (
    <section className="w-full rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-100">图层</h2>
        <span className="text-[11px] text-gray-400 dark:text-gray-500">
          {1 + stickerLayers.length + referenceLayers.length} 层
        </span>
      </div>

      {/* 主体图层 */}
      <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2 py-2 dark:border-gray-600 dark:bg-gray-700/70">
        <span className="grid h-7 w-7 flex-shrink-0 place-items-center rounded border border-gray-200 bg-white text-[10px] font-semibold text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300">
          主
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium text-gray-800 dark:text-gray-100">主体</span>
          <span className="block truncate text-[10px] text-gray-400 dark:text-gray-500">{mainSize}</span>
        </span>
        <IconButton label={mainVisible ? '隐藏主体' : '显示主体'} onClick={onToggleMainVisible} active={!mainVisible}>
          <EyeIcon off={!mainVisible} />
        </IconButton>
        <IconButton label={mainLocked ? '解锁主体' : '锁定主体'} onClick={onToggleMainLocked} active={mainLocked}>
          <LockIcon open={!mainLocked} />
        </IconButton>
      </div>

      {/* 贴纸图层（形状盖章生成，可整体管理） */}
      {stickerLayers.length > 0 && (
        <div className="mt-2 space-y-2">
          {stickerLayers.map((layer, index) => {
            const shapeMeta = STICKER_SHAPES.find((s) => s.key === layer.shape);
            const selected = layer.id === selectedStickerId;
            return (
              <div
                key={layer.id}
                className={`rounded-lg border px-2 py-2 dark:border-gray-600 ${
                  selected ? 'border-blue-400 bg-blue-50/50 dark:bg-blue-900/20' : 'border-gray-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectSticker(selected ? null : layer.id)}
                    title="选中后可编辑形状"
                    className="grid h-7 w-7 flex-shrink-0 place-items-center rounded border border-gray-200 bg-white text-sm leading-none text-gray-600 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
                  >
                    {shapeMeta?.icon ?? '◆'}
                  </button>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs text-gray-800 dark:text-gray-100">{layer.name}</span>
                    <span className="block text-[10px] text-gray-400 dark:text-gray-500">
                      贴纸 · {shapeMeta?.label ?? layer.shape} · {layer.cells.length} 格
                    </span>
                  </span>
                  <IconButton
                    label={layer.visible ? '隐藏贴纸' : '显示贴纸'}
                    onClick={() => onToggleStickerVisible(layer.id)}
                    active={!layer.visible}
                  >
                    <EyeIcon off={!layer.visible} />
                  </IconButton>
                  <IconButton
                    label={layer.locked ? '解锁贴纸' : '锁定贴纸'}
                    onClick={() => onToggleStickerLocked(layer.id)}
                    active={layer.locked}
                  >
                    <LockIcon open={!layer.locked} />
                  </IconButton>
                </div>
                <div className="mt-1.5 flex items-center gap-1 pl-9">
                  {/* 复制 / 上移 / 下移 / 删除：原来挤在第一行把图层名压到 0 宽，下沉到第二行 */}
                  <IconButton label="复制贴纸" onClick={() => onDuplicateSticker(layer.id)}>
                    <CopyIcon />
                  </IconButton>
                  <IconButton
                    label="上移贴纸"
                    onClick={() => onMoveSticker(layer.id, 'up')}
                    disabled={index === stickerLayers.length - 1}
                  >
                    <ArrowUpIcon />
                  </IconButton>
                  <IconButton
                    label="下移贴纸"
                    onClick={() => onMoveSticker(layer.id, 'down')}
                    disabled={index === 0}
                  >
                    <ArrowDownIcon />
                  </IconButton>
                  <IconButton
                    label="删除贴纸"
                    onClick={() => onRemoveSticker(layer.id)}
                    disabled={layer.locked}
                  >
                    <TrashIcon />
                  </IconButton>
                  <span className="ml-1 shrink-0 text-[10px] text-gray-400 dark:text-gray-500">透明度</span>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={layer.opacity}
                    onChange={(event) => onStickerOpacityChange(layer.id, Number(event.target.value))}
                    className="h-1 flex-1 cursor-pointer appearance-none rounded bg-gray-200 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow dark:bg-gray-600"
                    aria-label="贴纸透明度"
                  />
                  <span className="w-8 text-right text-[10px] tabular-nums text-gray-400 dark:text-gray-500">
                    {Math.round(layer.opacity * 100)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 贴纸设置区：选中某个贴纸后可改形状 / 风格 / 大小 / 颜色 */}
      {selectedSticker && (
        <div className="mt-2 space-y-2 rounded-lg border border-blue-200 bg-blue-50/60 p-2 dark:border-blue-800 dark:bg-blue-900/20">
          <p className="text-[10px] font-medium text-gray-600 dark:text-gray-300">贴纸设置</p>
          <div className="flex justify-center">
            <canvas
              ref={previewCanvasRef}
              width={320}
              height={320}
              aria-label="形状盖章预览"
              className="h-40 w-40 rounded-lg border border-blue-200 bg-white dark:border-blue-800 dark:bg-gray-900"
            />
          </div>
          <div className="grid grid-cols-4 gap-1">
            {STICKER_SHAPES.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => onStickerShapeChange(selectedSticker.id, { shape: s.key as StickerShape })}
                className={`min-h-[32px] rounded border py-1 text-center text-xs transition-colors ${
                  selectedSticker.shape === s.key
                    ? 'border-blue-500 bg-white text-blue-600 dark:bg-gray-800 dark:text-blue-300'
                    : 'border-gray-200 bg-white/70 text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300'
                }`}
              >
                <span className="block text-sm leading-none">{s.icon}</span>
                <span className="mt-0.5 block text-[9px]">{s.label}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {STICKER_STYLES.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => onStickerShapeChange(selectedSticker.id, { style: s.key as StickerStyle })}
                className={`h-8 rounded border text-[10px] transition-colors ${
                  selectedSticker.style === s.key
                    ? 'border-blue-500 bg-white text-blue-600 dark:bg-gray-800 dark:text-blue-300'
                    : 'border-gray-200 bg-white/70 text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-gray-500 dark:text-gray-400">大小</span>
            <input
              type="range"
              min="5"
              max="31"
              step="2"
              value={selectedSticker.size}
              onChange={(event) =>
                onStickerShapeChange(selectedSticker.id, { size: Number(event.target.value) })
              }
              className="h-1 flex-1 cursor-pointer appearance-none rounded bg-gray-200 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow dark:bg-gray-600"
              aria-label="贴纸大小"
            />
            <span className="w-8 text-right text-[10px] tabular-nums text-gray-500 dark:text-gray-400">
              {selectedSticker.size}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-gray-500 dark:text-gray-400">颜色</span>
            <span
              className="inline-block h-4 w-4 rounded border border-gray-300 dark:border-gray-500"
              style={{ backgroundColor: selectedSticker.color }}
            />
            <span className="text-[10px] text-gray-500 dark:text-gray-400">{selectedSticker.key}</span>
          </div>
        </div>
      )}

      {/* 参考图层 */}
      <div className="mt-2 space-y-2">
        {referenceLayers.map((layer) => (
          <div
            key={layer.id}
            className="rounded-lg border border-gray-200 px-2 py-2 dark:border-gray-600"
          >
            <div className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={layer.src}
                alt=""
                className="h-7 w-7 flex-shrink-0 rounded border border-gray-200 object-cover dark:border-gray-600"
                draggable={false}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs text-gray-800 dark:text-gray-100">
                  {layer.name}
                </span>
                <span className="block text-[10px] text-gray-400 dark:text-gray-500">参考图</span>
              </span>
              <IconButton
                label={layer.visible ? '隐藏参考图' : '显示参考图'}
                onClick={() => onToggleReferenceVisible(layer.id)}
                active={!layer.visible}
              >
                <EyeIcon off={!layer.visible} />
              </IconButton>
              <IconButton
                label={layer.locked ? '解锁参考图' : '锁定参考图'}
                onClick={() => onToggleReferenceLocked(layer.id)}
                active={layer.locked}
              >
                <LockIcon open={!layer.locked} />
              </IconButton>
            </div>
            <div className="mt-1.5 flex items-center gap-1 pl-9">
              {/* 复制 / 上移 / 下移 / 删除：原来挤在第一行把图层名压到 0 宽，下沉到第二行 */}
              <IconButton label="复制参考图" onClick={() => onDuplicateReference(layer.id)}>
                <CopyIcon />
              </IconButton>
              <IconButton
                label="上移参考图"
                onClick={() => onMoveReference(layer.id, 'up')}
                disabled={referenceLayers.indexOf(layer) === referenceLayers.length - 1}
              >
                <ArrowUpIcon />
              </IconButton>
              <IconButton
                label="下移参考图"
                onClick={() => onMoveReference(layer.id, 'down')}
                disabled={referenceLayers.indexOf(layer) === 0}
              >
                <ArrowDownIcon />
              </IconButton>
              <IconButton
                label="删除参考图"
                onClick={() => onRemoveReference(layer.id)}
                disabled={layer.locked}
              >
                <TrashIcon />
              </IconButton>
              <span className="ml-1 shrink-0 text-[10px] text-gray-400 dark:text-gray-500">透明度</span>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.05"
                value={layer.opacity}
                onChange={(event) => onReferenceOpacityChange(layer.id, Number(event.target.value))}
                className="h-1 flex-1 cursor-pointer appearance-none rounded bg-gray-200 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow dark:bg-gray-600"
                aria-label="参考图透明度"
              />
              <span className="w-8 text-right text-[10px] tabular-nums text-gray-400 dark:text-gray-500">
                {Math.round(layer.opacity * 100)}%
              </span>
            </div>
          </div>
        ))}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          onAddReferenceFiles(event.target.files);
          event.target.value = '';
        }}
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="mt-2 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 text-xs text-gray-500 transition-colors hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:text-gray-400 dark:hover:border-blue-500/60 dark:hover:text-blue-300"
      >
        <PlusIcon />
        添加参考图
      </button>
      <p className="mt-2 text-[10px] leading-relaxed text-gray-400 dark:text-gray-500">
        参考图只用于临摹，保存在当前浏览器会话里，不会上传或存进云端。
      </p>
    </section>
  );
}
