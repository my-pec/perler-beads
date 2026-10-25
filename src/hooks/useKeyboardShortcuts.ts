'use client';

import { useEffect, useRef } from 'react';

/**
 * 全局键盘快捷键。
 *
 * 键位（对齐对标产品）：
 *   Ctrl/Cmd+Z            撤销
 *   Ctrl/Cmd+Shift+Z / Y  重做
 *   Ctrl/Cmd+C / X        复制 / 剪切（选区）
 *   Ctrl/Cmd+V            粘贴（**内部剪贴板有内容时**才接管，否则放行浏览器默认粘贴）
 *   Delete / Backspace    删除选区
 *   Esc                   取消当前交互态（裁剪 > 粘贴 > 选区 > 换色 > 擦除）
 *   B E I F L R S G       切换工具（画笔 橡皮 取色 填充 直线 矩形 选区 形状）
 *   Space（按住）         临时平移画布（未接入平移时不拦截空格，页面仍可正常滚动）
 *
 * 忽略规则（避免和输入框、弹窗打架）：
 *   - 焦点在 input / textarea / select / contenteditable → 全部忽略；
 *   - 焦点在 button / a 上 → 忽略字母键与空格（否则空格会同时「激活按钮」和「平移」）；
 *   - 任何弹窗开着（modalCount > 0）→ 全部忽略，Esc 交给弹窗自己处理；
 *   - Alt 组合忽略；字母键忽略长按重复。
 */

export interface ShortcutHandlers {
  onUndo?: () => void;
  onRedo?: () => void;
  onCopy?: () => void;
  onCut?: () => void;
  onPaste?: () => void;
  onDelete?: () => void;
  onEscape?: () => void;
  /** 工具快捷键：传工具 key（brush/eraser/picker/fill/line/rect/select/shape） */
  onTool?: (tool: string) => void;
  /** 按住空格临时平移（不提供这两个回调时，空格不拦截） */
  onSpaceDown?: () => void;
  onSpaceUp?: () => void;
}

export interface ShortcutOptions {
  /** 总开关：关掉就不监听任何键 */
  enabled: boolean;
  /** 工具字母键只在编辑模式生效 */
  toolKeysEnabled: boolean;
  /** 有选区才响应复制/剪切/删除 */
  hasSelection: boolean;
  /** 内部剪贴板有内容才接管 Ctrl+V */
  hasClipboard: boolean;
  /** 当前打开的弹窗数（>0 时不接管任何键） */
  modalCount: number;
  handlers: ShortcutHandlers;
}

const TOOL_KEYS: Record<string, string> = {
  b: 'brush',
  e: 'eraser',
  i: 'picker',
  f: 'fill',
  l: 'line',
  r: 'rect',
  s: 'select',
  g: 'shape',
  h: 'pan',
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return target.isContentEditable;
}

function isButtonTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'button' || tag === 'a';
}

export function useKeyboardShortcuts(options: ShortcutOptions): void {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const spaceDownRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const opt = optionsRef.current;
      if (!opt.enabled) return;
      // 有弹窗开着就完全不接管（Esc 由弹窗自己处理）
      if (opt.modalCount > 0) return;
      if (e.altKey) return;
      if (isEditableTarget(e.target)) return;

      const mod = e.metaKey || e.ctrlKey;

      if (mod) {
        const key = e.key.toLowerCase();
        if (key === 'z') {
          e.preventDefault();
          if (e.shiftKey) opt.handlers.onRedo?.();
          else opt.handlers.onUndo?.();
          return;
        }
        if (key === 'y') {
          e.preventDefault();
          opt.handlers.onRedo?.();
          return;
        }
        if (key === 'c') {
          if (!opt.hasSelection) return;
          e.preventDefault();
          opt.handlers.onCopy?.();
          return;
        }
        if (key === 'x') {
          if (!opt.hasSelection) return;
          e.preventDefault();
          opt.handlers.onCut?.();
          return;
        }
        if (key === 'v') {
          // 内部剪贴板没内容就别抢浏览器的默认粘贴（用户可能想贴截图）
          if (!opt.hasClipboard) return;
          e.preventDefault();
          opt.handlers.onPaste?.();
          return;
        }
        return;
      }

      if (e.key === 'Escape') {
        opt.handlers.onEscape?.();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!opt.hasSelection) return;
        e.preventDefault();
        opt.handlers.onDelete?.();
        return;
      }

      if (e.key === ' ') {
        // 没接平移就别拦空格，否则页面无法用空格滚动
        if (!opt.handlers.onSpaceDown) return;
        // 空格在按钮上时是「激活按钮」，不要抢
        if (isButtonTarget(e.target)) return;
        if (!spaceDownRef.current) {
          spaceDownRef.current = true;
          opt.handlers.onSpaceDown();
        }
        e.preventDefault();
        return;
      }

      if (opt.toolKeysEnabled && !e.repeat && e.key.length === 1) {
        const tool = TOOL_KEYS[e.key.toLowerCase()];
        if (!tool) return;
        if (isButtonTarget(e.target)) return;
        e.preventDefault();
        opt.handlers.onTool?.(tool);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        if (!spaceDownRef.current) return;
        spaceDownRef.current = false;
        optionsRef.current.handlers.onSpaceUp?.();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);
}
