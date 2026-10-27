/**
 * 深浅色的唯一判断出口。
 *
 * 全站已固定浅色（见 app/globals.css 的 @custom-variant dark 与 color-scheme: light），
 * 但 CSS 层面锁浅色并不会改变 prefers-color-scheme 这个媒体查询本身 —— 系统深色偏好下
 * window.matchMedia('(prefers-color-scheme: dark)').matches 依然是 true。
 * 所以用 canvas 自绘底色的地方（预览画布、缩略地图）必须走这里，不能各自读 matchMedia，
 * 否则会出现「页面白底、图纸灰底」的错位。
 *
 * 想恢复「跟随系统」，只改 FOLLOW_OS 一处，调用点全部不用动。
 */

/** 是否跟随系统深浅色。整站固定浅色期间恒为 false。 */
const FOLLOW_OS = false;

/** 当前是否应按暗色绘制。 */
export function prefersDarkMode(): boolean {
  if (!FOLLOW_OS) return false;
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * 订阅系统深浅色变化。
 * 固定浅色时不做任何监听，返回一个空清理函数，调用方的 effect 结构可以保持不变。
 */
export function subscribeDarkMode(onChange: () => void): () => void {
  if (!FOLLOW_OS || typeof window === 'undefined') return () => {};
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
