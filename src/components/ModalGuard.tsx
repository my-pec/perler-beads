'use client';

import { useModalStack } from '../hooks/useModalStack';

/**
 * 弹窗栈登记器：给「直接写在页面里的弹窗」占一个名额。
 *
 * 组件形式的弹窗自己调 useModalStack()；这种没有独立组件的（例如页面里
 * 内联渲染的自定义色板编辑器），用 <ModalGuard active={...} /> 代替。
 */
export default function ModalGuard({ active }: { active: boolean }): null {
  useModalStack(active);
  return null;
}
