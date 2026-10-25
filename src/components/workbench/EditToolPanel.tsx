'use client';

import React from 'react';
import { STICKER_SHAPES, STICKER_STYLES, type StickerShape, type StickerStyle } from '../../utils/gridShapes';

/** 编辑工具种类（与参考站的工具网格一致：画笔 / 橡皮 / 取色 / 填充 / 直线 / 矩形 / 选区 + 形状 + 平移） */
export type EditTool =
  | 'brush'
  | 'eraser'
  | 'picker'
  | 'fill'
  | 'line'
  | 'rect'
  | 'select'
  | 'shape'
  | 'pan';

/** 选中贴纸层时要停用的网格编辑类工具（贴纸是独立层，只能整体管理） */
export const STICKER_SELECTED_BLOCKED_TOOLS: EditTool[] = [
  'brush',
  'eraser',
  'fill',
  'line',
  'rect',
];

export const EDIT_TOOLS: { key: EditTool; label: string; hint: string; shortcut: string }[] = [  { key: 'brush', label: '画笔', hint: '按住拖动即可连续上色；笔刷越大盖得越宽。', shortcut: 'B' },
  { key: 'eraser', label: '橡皮', hint: '把格子擦成透明（不摆豆子）。', shortcut: 'E' },
  { key: 'picker', label: '取色', hint: '在画布上点击拾取颜色，拾到的颜色会成为当前色。', shortcut: 'I' },
  { key: 'fill', label: '填充', hint: '在画布上点击，用当前色替换该处连通的同色区域。', shortcut: 'F' },
  { key: 'line', label: '直线', hint: '按住拖出一条直线。', shortcut: 'L' },
  { key: 'rect', label: '矩形', hint: '按住拖出一个矩形；关掉「实心填充」就只画边框。', shortcut: 'R' },
  { key: 'select', label: '选区', hint: '框选后在选区内拖动即移动内容；复制 / 剪切会进入连续粘贴态。', shortcut: 'S' },
  { key: 'shape', label: '形状', hint: '选好形状与风格后，在画布上点击盖章（用当前色）。', shortcut: 'G' },
  { key: 'pan', label: '平移', hint: '按住拖动即可拖动画布；也可以随时按住空格临时平移。', shortcut: 'H' },
];

interface EditToolPanelProps {
  tool: EditTool;
  onToolChange: (tool: EditTool) => void;
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  /** 矩形工具：实心填充（关 = 仅描边） */
  rectFilled: boolean;
  onRectFilledChange: (filled: boolean) => void;
  /** 水平镜像 */
  mirrorX: boolean;
  onMirrorXChange: (value: boolean) => void;
  /** 垂直镜像 */
  mirrorY: boolean;
  onMirrorYChange: (value: boolean) => void;
  /** 当前色 */
  currentColorLabel: string;
  currentColorHex: string | null;
  /** 选区信息 */
  selectionText: string;
  canCopy: boolean;
  canPaste: boolean;
  isPasteMode: boolean;
  onCopy: () => void;
  onCut: () => void;
  onPaste: () => void;
  onDeleteSelection: () => void;
  onClearSelection: () => void;
  /** 形状盖章 */
  stickerShape: StickerShape;
  onStickerShapeChange: (shape: StickerShape) => void;
  stickerStyle: StickerStyle;
  onStickerStyleChange: (style: StickerStyle) => void;
  stickerSize: number;
  onStickerSizeChange: (size: number) => void;
  /** 撤销 / 重做 */
  canUndo: boolean;
  onUndo: () => void;
  canRedo: boolean;
  onRedo: () => void;
  /** 选中了贴纸层时要停用的工具 */
  disabledTools?: EditTool[];
  /** 调色盘 / 放大镜 / 退出编辑：原右下角 FloatingToolbar 的三个按钮并入本卡顶部 */
  isPaletteOpen: boolean;
  onTogglePalette: () => void;
  isMagnifierActive: boolean;
  onToggleMagnifier: () => void;
  onExitManualMode: () => void;
}

const toolButtonClass = (active: boolean) =>
  `h-8 rounded-lg text-xs font-medium transition-colors ${
    active
      ? 'bg-blue-600 text-white shadow-sm'
      : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-900/60 dark:text-gray-300 dark:hover:bg-gray-800'
  }`;

export default function EditToolPanel({
  tool,
  onToolChange,
  brushSize,
  onBrushSizeChange,
  rectFilled,
  onRectFilledChange,
  mirrorX,
  onMirrorXChange,
  mirrorY,
  onMirrorYChange,
  currentColorLabel,
  currentColorHex,
  selectionText,
  canCopy,
  canPaste,
  isPasteMode,
  onCopy,
  onCut,
  onPaste,
  onDeleteSelection,
  onClearSelection,
  stickerShape,
  onStickerShapeChange,
  stickerStyle,
  onStickerStyleChange,
  stickerSize,
  onStickerSizeChange,
  canUndo,
  onUndo,
  canRedo,
  onRedo,
  disabledTools = [],
  isPaletteOpen,
  onTogglePalette,
  isMagnifierActive,
  onToggleMagnifier,
  onExitManualMode,
}: EditToolPanelProps) {
  const active = EDIT_TOOLS.find((t) => t.key === tool);
  const showShapeOptions = tool === 'line' || tool === 'rect';

  return (
    <section className="w-full rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-100">编辑工具</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="撤销（Ctrl+Z）"
            className="min-h-[32px] rounded-md border border-gray-200 px-2.5 py-1 text-xs text-gray-600 transition-colors hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-600 dark:text-gray-300"
          >
            撤销
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="重做（Ctrl+Shift+Z）"
            className="min-h-[32px] rounded-md border border-gray-200 px-2.5 py-1 text-xs text-gray-600 transition-colors hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-600 dark:text-gray-300"
          >
            重做
          </button>
        </div>
      </div>

      {/* 调色盘 / 放大镜 / 退出编辑：原来浮在画布右下角。放进卡片给固定 44px，
          手机上不再有第二层浮动按钮挡画布。桌面底栏是 lg:hidden，这三个按钮是桌面唯一入口，不能省。 */}
      <div className="mb-3 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={onTogglePalette}
          aria-pressed={isPaletteOpen}
          aria-label={isPaletteOpen ? '关闭调色盘' : '打开调色盘'}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors ${
            isPaletteOpen
              ? 'border-blue-500 bg-blue-500 text-white'
              : 'border-gray-200 text-gray-600 hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:text-gray-300 dark:hover:border-blue-500/60'
          }`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M4 2a2 2 0 00-2 2v11a3 3 0 106 0V4a2 2 0 00-2-2H4zm1 14a1 1 0 100-2 1 1 0 000 2zm5-1.757l4.9-4.9a2 2 0 000-2.828L13.485 5.1a2 2 0 00-2.828 0L10 5.757v8.486zM16 18H9.071l6-6H16a2 2 0 012 2v2a2 2 0 01-2 2z" clipRule="evenodd" />
          </svg>
          调色盘
        </button>

        <button
          type="button"
          onClick={onToggleMagnifier}
          aria-pressed={isMagnifierActive}
          aria-label={isMagnifierActive ? '关闭放大镜' : '打开放大镜'}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors ${
            isMagnifierActive
              ? 'border-green-500 bg-green-500 text-white'
              : 'border-gray-200 text-gray-600 hover:border-green-300 hover:text-green-600 dark:border-gray-600 dark:text-gray-300 dark:hover:border-green-500/60'
          }`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          放大镜
        </button>

        <button
          type="button"
          onClick={onExitManualMode}
          aria-label="退出编辑模式"
          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-600 transition-colors hover:border-red-300 hover:bg-red-50 dark:border-red-500/40 dark:text-red-400 dark:hover:bg-red-500/10"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
          退出编辑
        </button>
      </div>

      {/* 工具网格 */}
      <div className="grid grid-cols-4 gap-1.5">
        {EDIT_TOOLS.map((t) => {
          const disabled = disabledTools.includes(t.key);
          return (
            <button
              key={t.key}
              type="button"
              disabled={disabled}
              onClick={() => onToolChange(t.key)}
              title={
                disabled
                  ? `${t.label}（选中贴纸层时不可用）`
                  : `${t.label}（${t.shortcut}）`
              }
              className={`${toolButtonClass(tool === t.key)} ${
                disabled ? 'cursor-not-allowed opacity-40' : ''
              }`}
            >
              {t.label}
              <span className="ml-0.5 text-[9px] align-super opacity-60">{t.shortcut}</span>
            </button>
          );
        })}
      </div>
      {disabledTools.length > 0 && (
        <p className="mt-1.5 text-[10px] leading-relaxed text-amber-600 dark:text-amber-400">
          已选中贴纸层：贴纸是独立图层，画笔 / 填充 / 直线 / 矩形暂时不可用。
        </p>
      )}

      {/* 笔刷大小 */}
      {(tool === 'brush' || tool === 'eraser' || showShapeOptions) && (
        <div className="mt-3 space-y-1">
          <div className="flex items-center justify-between">
            <label htmlFor="editBrushSize" className="text-xs font-medium text-gray-700 dark:text-gray-300">
              笔刷大小
            </label>
            <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{brushSize}</span>
          </div>
          <input
            id="editBrushSize"
            type="range"
            min={1}
            max={7}
            step={1}
            value={brushSize}
            onChange={(e) => onBrushSizeChange(Number(e.target.value))}
            className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-gray-200 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow dark:bg-gray-700"
          />
        </div>
      )}

      {/* 形状工具的实心 / 镜像 */}
      {showShapeOptions && (
        <div className="mt-3 space-y-2 border-t border-gray-100 pt-3 dark:border-gray-700">
          {tool === 'rect' && (
            <div className="flex items-center justify-between">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-gray-700 dark:text-gray-300">
                <span>实心填充（关=仅描边）</span>
                <span className="relative inline-flex items-center">
                  <input
                    type="checkbox"
                    className="peer sr-only"
                    checked={rectFilled}
                    onChange={(e) => onRectFilledChange(e.target.checked)}
                  />
                  <span className="h-6 w-11 rounded-full bg-gray-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white peer-checked:bg-blue-600 dark:bg-gray-700" />
                </span>
              </label>
            </div>
          )}
          <div className="flex items-center justify-between">
            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-gray-700 dark:text-gray-300">
              <span>水平镜像</span>
              <span className="relative inline-flex items-center">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={mirrorX}
                  onChange={(e) => onMirrorXChange(e.target.checked)}
                />
                <span className="h-6 w-11 rounded-full bg-gray-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white peer-checked:bg-blue-600 dark:bg-gray-700" />
              </span>
            </label>
          </div>
          <div className="flex items-center justify-between">
            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-gray-700 dark:text-gray-300">
              <span>垂直镜像</span>
              <span className="relative inline-flex items-center">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={mirrorY}
                  onChange={(e) => onMirrorYChange(e.target.checked)}
                />
                <span className="h-6 w-11 rounded-full bg-gray-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white peer-checked:bg-blue-600 dark:bg-gray-700" />
              </span>
            </label>
          </div>
        </div>
      )}

      {/* 形状工具：形状 / 风格 / 大小 */}
      {tool === 'shape' && (
        <div className="mt-3 space-y-2.5 border-t border-gray-100 pt-3 dark:border-gray-700">
          <div>
            <p className="text-xs font-medium text-gray-600 dark:text-gray-300">形状</p>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {STICKER_SHAPES.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => onStickerShapeChange(s.key)}
                  className={`rounded-lg border py-1.5 text-center transition-colors ${
                    stickerShape === s.key
                      ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-300'
                      : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-600 dark:text-gray-300'
                  }`}
                >
                  <span className="block text-base leading-none">{s.icon}</span>
                  <span className="mt-0.5 block text-[10px]">{s.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-medium text-gray-600 dark:text-gray-300">风格</p>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {STICKER_STYLES.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => onStickerStyleChange(s.key)}
                  className={`h-8 rounded-lg border text-xs transition-colors ${
                    stickerStyle === s.key
                      ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-300'
                      : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-600 dark:text-gray-300'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor="stickerSize" className="text-xs font-medium text-gray-600 dark:text-gray-300">
                大小
              </label>
              <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
                {stickerSize}×{stickerSize}
              </span>
            </div>
            <input
              id="stickerSize"
              type="range"
              min={5}
              max={31}
              step={2}
              value={stickerSize}
              onChange={(e) => onStickerSizeChange(Number(e.target.value))}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-gray-200 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow dark:bg-gray-700"
            />
          </div>
        </div>
      )}

      {/* 当前色 */}
      <div className="mt-3 flex items-center gap-2 border-t border-gray-100 pt-3 dark:border-gray-700">
        <span className="text-xs text-gray-500 dark:text-gray-400">当前：</span>
        <span
          className="inline-block h-4 w-4 rounded border border-gray-300 dark:border-gray-500"
          style={{ backgroundColor: currentColorHex ?? '#ffffff' }}
        />
        <span className="text-xs text-gray-700 dark:text-gray-200">{currentColorLabel}</span>
      </div>

      {/* 选区操作 */}
      {tool === 'select' && (
        <div className="mt-3 space-y-2 border-t border-gray-100 pt-3 dark:border-gray-700">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-gray-700 dark:text-gray-300">选区尺寸</span>
            <span className="tabular-nums text-gray-500 dark:text-gray-400">{selectionText}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onCopy}
              disabled={!canCopy}
              className="h-8 rounded-lg border border-gray-200 text-xs text-gray-700 transition-colors hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-600 dark:text-gray-300"
            >
              复制
            </button>
            <button
              type="button"
              onClick={onCut}
              disabled={!canCopy}
              className="h-8 rounded-lg border border-gray-200 text-xs text-gray-700 transition-colors hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-600 dark:text-gray-300"
            >
              剪切
            </button>
            <button
              type="button"
              onClick={onPaste}
              disabled={!canPaste}
              className={`h-8 rounded-lg border text-xs transition-colors ${
                isPasteMode
                  ? 'border-blue-500 bg-blue-500/10 text-blue-600'
                  : 'border-gray-200 text-gray-700 hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-600 dark:text-gray-300'
              }`}
            >
              {isPasteMode ? '粘贴中（点画布放置）' : '粘贴'}
            </button>
            <button
              type="button"
              onClick={onDeleteSelection}
              disabled={!canCopy}
              className="h-8 rounded-lg border border-gray-200 text-xs text-gray-700 transition-colors hover:border-red-300 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-600 dark:text-gray-300"
            >
              删除
            </button>
          </div>
          {canCopy && (
            <button
              type="button"
              onClick={onClearSelection}
              className="min-h-[32px] w-full rounded-lg border border-gray-200 px-3 text-xs text-gray-500 transition-colors hover:border-gray-300 hover:text-gray-700 dark:border-gray-600 dark:text-gray-400"
            >
              取消选区
            </button>
          )}
        </div>
      )}

      {active && <p className="mt-3 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">{active.hint}</p>}
    </section>
  );
}
