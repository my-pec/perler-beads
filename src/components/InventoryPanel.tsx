'use client';

import React, { useMemo, useState } from 'react';
import { PaletteColor } from '../utils/pixelation';
import { ColorSystem, getDisplayColorKey } from '../utils/colorSystemUtils';
import { Inventory, inventoryTotal } from '../utils/inventory';
import ConfirmDialog from './ConfirmDialog';
import { useModalStack } from '../hooks/useModalStack';
import { useEscapeToClose } from '../hooks/useEscapeToClose';

/**
 * 豆库：登记每个色号还剩多少颗豆子。
 *
 * 参考站把库存放在色板设置里的「豆库」页签；我们单独做成一个轻量弹窗，
 * 从「色彩」卡片进入。库存只存在浏览器本地。
 */

interface InventoryPanelProps {
  isOpen: boolean;
  allColors: PaletteColor[];
  inventory: Inventory;
  onChange: (inventory: Inventory) => void;
  onClose: () => void;
  selectedColorSystem: ColorSystem;
}

export default function InventoryPanel({
  isOpen,
  allColors,
  inventory,
  onChange,
  onClose,
  selectedColorSystem,
}: InventoryPanelProps) {
  useModalStack(isOpen);
  const [search, setSearch] = useState('');
  // 「清空全部」一键抹掉所有库存记录，先确认一次
  const [confirmClear, setConfirmClear] = useState(false);
  // 二次确认框开着时，Esc 只关确认框（由 ConfirmDialog 自己处理），不再关面板
  useEscapeToClose(isOpen && !confirmClear, onClose);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allColors;
    return allColors.filter((c) => {
      const key = getDisplayColorKey(c.hex, selectedColorSystem).toLowerCase();
      return c.key.toLowerCase().includes(q) || key.includes(q) || c.hex.toLowerCase().includes(q);
    });
  }, [allColors, search, selectedColorSystem]);

  if (!isOpen) return null;

  const setStock = (hex: string, value: number) => {
    const next = { ...inventory };
    const n = Math.max(0, Math.floor(Number(value) || 0));
    if (n > 0) next[hex.toUpperCase()] = n;
    else delete next[hex.toUpperCase()];
    onChange(next);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-gray-800">
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3 dark:border-gray-700">
          <div>
            <h3 className="text-base font-semibold text-gray-800 dark:text-gray-100">豆库</h3>
            <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
              共 {inventoryTotal(inventory).toLocaleString()} 颗 · 库存只存在本机
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="grid h-9 w-9 place-items-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 dark:hover:text-gray-200"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="border-b border-gray-100 px-4 py-2.5 dark:border-gray-700">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索色号..."
            className="h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
          {filtered.length === 0 && (
            <p className="px-2 py-6 text-center text-xs text-gray-400">没有匹配的颜色</p>
          )}
          {filtered.map((c) => {
            const hex = c.hex.toUpperCase();
            const stock = inventory[hex] ?? 0;
            const displayKey = getDisplayColorKey(c.hex, selectedColorSystem);
            return (
              <div
                key={hex}
                className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-700/50"
              >
                <span
                  className="h-5 w-5 shrink-0 rounded border border-gray-300 dark:border-gray-600"
                  style={{ backgroundColor: c.hex }}
                />
                <span className="w-12 shrink-0 font-mono text-xs text-gray-700 dark:text-gray-300">
                  {displayKey}
                </span>
                <span className="w-16 shrink-0 text-[10px] uppercase text-gray-400">{hex}</span>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={stock === 0 ? '' : stock}
                  placeholder="0"
                  onChange={(e) => setStock(hex, Number(e.target.value))}
                  className="ml-auto h-8 w-20 rounded-md border border-gray-300 bg-white px-2 text-right text-xs tabular-nums text-gray-900 focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                />
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-gray-200 px-4 py-3 dark:border-gray-700">
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            disabled={inventoryTotal(inventory) === 0}
            className="text-xs text-gray-500 transition-colors hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-400"
          >
            清空全部
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-lg bg-gray-900 px-5 text-sm font-medium text-white transition-colors hover:bg-gray-700 dark:bg-white dark:text-gray-900"
          >
            完成
          </button>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmClear}
        title="清空豆库"
        message={`将清空全部 ${inventoryTotal(inventory).toLocaleString()} 颗库存记录，不可恢复。`}
        confirmLabel="清空"
        cancelLabel="取消"
        danger
        onConfirm={() => {
          onChange({});
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
