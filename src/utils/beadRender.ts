/**
 * 拼豆「材质 / 阴影」渲染。
 *
 * 对齐参考站 2.0 的预览模式：预览不再只是平涂色块，而是能挑豆子的材质
 * （哑光 / 亮片 / 绒面 / 木纹 / 磨砂 / 条纹 / 纯色）并给豆子加阴影
 * （无 / 浮雕 / 投影）。
 *
 * 性能约定：格子小于 3px 时一律走平涂（否则 300×300 的图会卡住）。
 */

/** 材质 */
export type BeadMaterial = 'matte' | 'glitter' | 'velvet' | 'wood' | 'frosted' | 'stripe' | 'solid';

/** 阴影 */
export type BeadShadow = 'none' | 'emboss' | 'drop';

export const BEAD_MATERIALS: { key: BeadMaterial; label: string; hint: string }[] = [
  { key: 'matte', label: '哑光', hint: '默认质感，接近实拍' },
  { key: 'glitter', label: '亮片', hint: '带闪点的反光质感' },
  { key: 'velvet', label: '绒面', hint: '边缘微微发暗的绒布感' },
  { key: 'wood', label: '木纹', hint: '横向木纹纹理' },
  { key: 'frosted', label: '磨砂', hint: '柔和的磨砂表面' },
  { key: 'stripe', label: '条纹', hint: '斜向条纹' },
  { key: 'solid', label: '纯色', hint: '不叠加任何纹理' },
];

export const BEAD_SHADOWS: { key: BeadShadow; label: string }[] = [
  { key: 'none', label: '无' },
  { key: 'emboss', label: '浮雕' },
  { key: 'drop', label: '投影' },
];

/**
 * 预览背景（拍照/发朋友圈用的中性底色）。
 * 前六档的色值与命名跟参考站一致（暖白 / 纯白 / 米色 / 深色 / 黑色 / 木纹），
 * 棋盘格是我们额外加的一档，用来透出图片以外的区域。
 */
export type PreviewBackdrop =
  | 'light'
  | 'warm'
  | 'beige'
  | 'wood'
  | 'dark'
  | 'black'
  | 'checker';

export const PREVIEW_BACKDROPS: { key: PreviewBackdrop; label: string }[] = [
  { key: 'light', label: '纯白' },
  { key: 'warm', label: '暖白' },
  { key: 'beige', label: '米色' },
  { key: 'wood', label: '木纹' },
  { key: 'dark', label: '深色' },
  { key: 'black', label: '黑色' },
  { key: 'checker', label: '棋盘格' },
];

/** 由坐标推一个稳定的伪随机数（0~1），让纹理不会每帧乱跳 */
function hash01(i: number, j: number, salt: number): number {
  let h = (i * 374761393 + j * 668265263 + salt * 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 最小可绘制尺寸：小于这个像素就不画纹理了 */
export const MIN_DETAIL_SIZE = 3;

/**
 * 在已经填好底色的格子上叠加材质纹理。
 * 调用方负责保证 cell 尺寸足够大（见 MIN_DETAIL_SIZE）。
 */
export function drawMaterial(
  ctx: CanvasRenderingContext2D,
  material: BeadMaterial,
  x: number,
  y: number,
  w: number,
  h: number,
  i: number,
  j: number
): void {
  if (material === 'solid' || material === 'matte') return;

  const r1 = hash01(i, j, 1);
  const r2 = hash01(i, j, 2);
  const r3 = hash01(i, j, 3);

  switch (material) {
    case 'glitter': {
      // 闪点：固定几个高光点，位置由坐标决定
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      const dots = 2;
      for (let k = 0; k < dots; k++) {
        const rx = hash01(i, j, 10 + k);
        const ry = hash01(i, j, 20 + k);
        ctx.beginPath();
        ctx.arc(x + rx * w, y + ry * h, Math.max(0.4, w * 0.07), 0, Math.PI * 2);
        ctx.fill();
      }
      // 一道斜向反光
      ctx.strokeStyle = `rgba(255,255,255,${0.12 + r1 * 0.12})`;
      ctx.lineWidth = Math.max(0.5, w * 0.12);
      ctx.beginPath();
      ctx.moveTo(x - w * 0.2, y + h * (0.3 + r2 * 0.3));
      ctx.lineTo(x + w * 0.6, y - h * 0.2);
      ctx.stroke();
      break;
    }
    case 'velvet': {
      // 绒布：四周压暗、中心略亮
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, w * 0.32, h * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'wood': {
      // 木纹：两条深浅不一的横线
      ctx.strokeStyle = `rgba(0,0,0,${0.10 + r1 * 0.08})`;
      ctx.lineWidth = Math.max(0.4, h * 0.10);
      ctx.beginPath();
      ctx.moveTo(x, y + h * (0.3 + r2 * 0.2));
      ctx.lineTo(x + w, y + h * (0.3 + r2 * 0.2));
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${0.08 + r3 * 0.06})`;
      ctx.beginPath();
      ctx.moveTo(x, y + h * (0.65 + r1 * 0.15));
      ctx.lineTo(x + w, y + h * (0.65 + r1 * 0.15));
      ctx.stroke();
      break;
    }
    case 'frosted': {
      // 磨砂：整体提亮一点 + 一个柔和高光
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.ellipse(x + w * 0.38, y + h * 0.34, w * 0.26, h * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'stripe': {
      // 斜向条纹
      ctx.strokeStyle = `rgba(255,255,255,${0.10 + r1 * 0.08})`;
      ctx.lineWidth = Math.max(0.5, w * 0.18);
      ctx.beginPath();
      ctx.moveTo(x - w * 0.2, y + h * 0.8);
      ctx.lineTo(x + w * 0.8, y - h * 0.2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(0,0,0,${0.08 + r2 * 0.06})`;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.2, y + h * 1.1);
      ctx.lineTo(x + w * 1.1, y - h * 0.2);
      ctx.stroke();
      break;
    }
  }
}

/** 给格子加阴影：浮雕（左上亮、右下暗）/ 投影（右下偏移的暗块） */
export function drawShadow(
  ctx: CanvasRenderingContext2D,
  shadow: BeadShadow,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  if (shadow === 'none') return;
  const t = Math.max(0.5, Math.min(w, h) * 0.14);

  if (shadow === 'emboss') {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(x, y, w, t);
    ctx.fillRect(x, y, t, h);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(x, y + h - t, w, t);
    ctx.fillRect(x + w - t, y, t, h);
    return;
  }

  if (shadow === 'drop') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x + t * 0.6, y + t * 0.6, w, h);
  }
}

/** 预览投影：方向（角度）+ 距离，参考站「阴影」页签的结构 */
export interface BeadProjection {
  enabled: boolean;
  /** 角度 0–360（度） */
  angle: number;
  /** 距离 2–20（按格子尺寸等比缩放） */
  distance: number;
}

export const DEFAULT_BEAD_PROJECTION: BeadProjection = {
  enabled: false,
  angle: 45,
  distance: 8,
};

/** 珠子的方向投影：在珠子上面叠一层偏移的暗影，做出迎光面/背光面的立体感 */
export function drawProjection(
  ctx: CanvasRenderingContext2D,
  projection: BeadProjection | undefined,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  if (!projection || !projection.enabled) return;
  const rad = (projection.angle * Math.PI) / 180;
  const k = (w || 1) / 20; // 距离跟着珠子尺寸走
  const dx = Math.cos(rad) * projection.distance * k;
  const dy = Math.sin(rad) * projection.distance * k;
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x + dx, y + dy, w, h);
}

/** 预览背景色（棋盘格由调用方另外画） */
export function backdropFill(backdrop: PreviewBackdrop, isDark: boolean): string {
  switch (backdrop) {
    case 'warm':
      return '#f5f0eb';
    case 'beige':
      return '#e8e6dc';
    case 'wood':
      return '#f0e6d3';
    case 'dark':
      return '#2d2d2d';
    case 'black':
      return '#1a1a1a';
    case 'checker':
      return isDark ? '#111827' : '#f3f4f6';
    case 'light':
    default:
      return '#ffffff';
  }
}
