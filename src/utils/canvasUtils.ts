/*
 * 来源提示：本文件目前派生自上游 Zippland/perler-beads（AGPL-3.0）。
 * 计划以自有实现替换，进度与验收口径见仓库根目录 REWRITE-PLAN.md；权利声明见 NOTICE。
 * 在完成重写并勾选状态之前，请勿把本文件当作本项目的原创实现。
 */
/**
 * 画布坐标计算工具函数
 */

/**
 * 将鼠标/触摸坐标转换为画布内的格子坐标
 * @param clientX 客户端X坐标
 * @param clientY 客户端Y坐标
 * @param canvas 画布元素
 * @param gridDimensions 网格尺寸
 * @returns 格子坐标 {i, j} 或 null（如果超出范围）
 */
export function clientToGridCoords(
  clientX: number,
  clientY: number,
  canvas: HTMLCanvasElement,
  gridDimensions: { N: number; M: number }
): { i: number; j: number } | null {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const canvasX = (clientX - rect.left) * scaleX;
  const canvasY = (clientY - rect.top) * scaleY;

  const { N, M } = gridDimensions;
  const cellWidthOutput = canvas.width / N;
  const cellHeightOutput = canvas.height / M;

  const i = Math.floor(canvasX / cellWidthOutput);
  const j = Math.floor(canvasY / cellHeightOutput);

  // 检查是否在有效范围内
  if (i >= 0 && i < N && j >= 0 && j < M) {
    return { i, j };
  }

  return null;
}

/**
 * 检查触摸是否被认为是移动而不是点击
 * @param startPos 开始位置
 * @param currentPos 当前位置
 * @param threshold 移动阈值（像素）
 * @returns 是否是移动
 */
export function isTouchMove(
  startPos: { x: number; y: number },
  currentPos: { x: number; y: number },
  threshold: number = 10
): boolean {
  const dx = Math.abs(currentPos.x - startPos.x);
  const dy = Math.abs(currentPos.y - startPos.y);
  return dx > threshold || dy > threshold;
} 