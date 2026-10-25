'use client';

import { useEffect, useState } from 'react';

/**
 * 弹窗栈：登记「当前有几个弹窗开着」。
 *
 * 为什么要这个：全局快捷键（Esc / Ctrl+Z…）不能和弹窗自己的 Esc 打架——
 * 弹窗关掉的同时把画布的擦除态、选区也取消掉，是很别扭的体验。
 * 所以约定：弹窗组件挂载时登记 +1、卸载时 −1，全局快捷键读这个计数，
 * 计数 > 0 就不接管任何按键。
 *
 * 新增弹窗时记得在组件里调用 useModalStack()。
 */

let modalCount = 0;
const subscribers = new Set<(n: number) => void>();

function bump(delta: number): void {
  modalCount = Math.max(0, modalCount + delta);
  subscribers.forEach((fn) => fn(modalCount));
}

/** 当前打开的弹窗数（同步读，给非 React 场景用） */
export function getModalCount(): number {
  return modalCount;
}

/**
 * 在弹窗组件里调用：挂载即登记，返回当前弹窗数。
 * 典型用法：
 *   const count = useModalStack();          // 组件本身就是弹窗（挂载即占用）
 *   const count = useModalStack(isOpen);    // 组件常驻、用 isOpen 控制显隐
 */
export function useModalStack(active = true): number {
  const [count, setCount] = useState(modalCount);

  useEffect(() => {
    if (!active) return;
    const listener = (n: number) => setCount(n);
    subscribers.add(listener);
    bump(1);
    setCount(modalCount);
    return () => {
      subscribers.delete(listener);
      bump(-1);
    };
  }, [active]);

  return count;
}

/** 只订阅计数，不登记（给全局快捷键这类「只关心有没有弹窗」的地方用） */
export function useModalCount(): number {
  const [count, setCount] = useState(modalCount);

  useEffect(() => {
    const listener = (n: number) => setCount(n);
    subscribers.add(listener);
    setCount(modalCount);
    return () => {
      subscribers.delete(listener);
    };
  }, []);

  return count;
}
