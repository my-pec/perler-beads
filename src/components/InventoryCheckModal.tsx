'use client';

import React from 'react';
import { InventoryCheckResult } from '../utils/inventory';
import { useModalStack } from '../hooks/useModalStack';
import { useEscapeToClose } from '../hooks/useEscapeToClose';

/**
 * 库存预检弹窗：进入拼豆（施工）前对一遍豆库库存。
 *
 * 结构对齐参考站 2.0：标题（库存充足 / 库存预检）+ 用量说明 +
 * 不足的颜色单独列出 + 「全部 N 种颜色明细」可折叠 + 三个动作
 * （扣减并开始 / 不扣减直接开始 / 取消）。视觉与文案自有。
 */

interface InventoryCheckModalProps {
  isOpen: boolean;
  result: InventoryCheckResult | null;
  /** 扣减库存并继续 */
  onConfirm: () => void;
  /** 不扣减，直接继续 */
  onSkip: () => void;
  onCancel: () => void;
}

function ItemRow({ item }: { item: InventoryCheckResult['items'][number] }) {
  const deficit = item.deficit > 0;
  return (
    <div
      className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm ${
        deficit ? 'bg-red-50 dark:bg-red-950/30' : ''
      }`}
    >
      <span
        className="h-5 w-5 shrink-0 rounded border border-gray-300 dark:border-gray-600"
        style={{ backgroundColor: item.hex }}
      />
      <span className="w-14 shrink-0 font-mono text-xs text-gray-700 dark:text-gray-300">
        {item.displayKey}
      </span>
      <span className="ml-auto text-xs tabular-nums text-gray-600 dark:text-gray-300">
        需 {item.required}
      </span>
      <span className="w-14 shrink-0 text-right text-xs tabular-nums">
        <span className={deficit ? 'text-red-500 dark:text-red-400' : 'text-gray-600 dark:text-gray-300'}>
          存 {item.stock}
        </span>
      </span>
      {deficit && (
        <span className="w-14 shrink-0 text-right text-xs font-medium tabular-nums text-red-500 dark:text-red-400">
          缺 {item.deficit}
        </span>
      )}
    </div>
  );
}

export default function InventoryCheckModal({
  isOpen,
  result,
  onConfirm,
  onSkip,
  onCancel,
}: InventoryCheckModalProps) {
  useModalStack(isOpen);
  useEscapeToClose(isOpen, onCancel);
  if (!isOpen || !result) return null;

  const { sufficient, items, totalRequired, totalDeficit } = result;
  const deficits = items.filter((i) => i.deficit > 0);
  const hasStock = items.some((i) => i.stock > 0);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-gray-800">
        <div className="shrink-0 border-b border-gray-200 p-4 dark:border-gray-700">
          <h3 className="text-base font-semibold text-gray-800 dark:text-gray-100">
            {sufficient ? '库存充足' : '库存预检'}
          </h3>
          <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">
            本作品共需{' '}
            <strong className="text-gray-700 dark:text-gray-300">
              {totalRequired.toLocaleString()}
            </strong>{' '}
            颗豆豆，涉及 <strong className="text-gray-700 dark:text-gray-300">{items.length}</strong> 种颜色
            {!sufficient && (
              <span className="text-red-500 dark:text-red-400">
                ，其中 {deficits.length} 种不足（共缺 {totalDeficit.toLocaleString()} 颗）
              </span>
            )}
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          {!sufficient && deficits.length > 0 && (
            <div className="mb-3">
              <p className="mb-2 text-xs font-medium text-red-500 dark:text-red-400">库存不足的颜色</p>
              <div className="space-y-1">
                {deficits.map((item) => (
                  <ItemRow key={item.hex} item={item} />
                ))}
              </div>
            </div>
          )}

          <details className={sufficient ? '' : 'mt-2'}>
            <summary className="mb-2 inline-flex min-h-[32px] items-center cursor-pointer select-none text-xs text-gray-600 dark:text-gray-300">
              全部 {items.length} 种颜色明细
            </summary>
            <div className="space-y-1">
              {items.map((item) => (
                <ItemRow key={item.hex} item={item} />
              ))}
            </div>
          </details>
        </div>

        <div className="shrink-0 space-y-2 border-t border-gray-200 p-4 dark:border-gray-700">
          {hasStock && (
            <button
              type="button"
              onClick={onConfirm}
              className={`min-h-[44px] w-full rounded-lg py-2.5 text-sm font-medium text-white transition-colors ${
                sufficient
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-amber-500 hover:bg-amber-600'
              }`}
            >
              {sufficient ? '确认扣减库存并开始' : '仍然扣减并开始'}
            </button>
          )}
          <button
            type="button"
            onClick={onSkip}
            className="min-h-[44px] w-full rounded-lg border border-gray-300 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            不扣减，直接开始
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] w-full py-2 text-xs text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400"
          >
            取消
          </button>
        </div>
      </div>
    </div>
  );
}
