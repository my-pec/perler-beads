'use client';

import { useEffect, useRef } from 'react';

/**
 * 弹窗的 Esc 关闭。
 *
 * 全局快捷键在「有弹窗开着」时会整体让位，所以 Esc 必须由弹窗自己处理，
 * 否则弹窗就再也关不掉了（除非点按钮）。
 *
 * @param active 弹窗当前是否打开
 * @param onClose 关闭回调
 */
export function useEscapeToClose(active: boolean, onClose: () => void): void {
  const handlerRef = useRef(onClose);
  handlerRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      handlerRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}
