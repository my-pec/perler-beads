/**
 * 烫豆预览图：把图纸渲染成「熨烫成型」的一颗颗豆子，并导出成 PNG。
 *
 * 参考站的「下载图纸设置」里有一项「生成并下载预览图」：按材质（哑光 / 亮片 /
 * 绒面 / 磨砂）、熨烫圆边与弧度、可选投影（角度 + 距离）渲染一张成品图。
 * 我们按同样的信息结构实现，视觉自有。
 */
import { MappedPixel } from './pixelation';
import { drawMaterial, type BeadMaterial } from './beadRender';

/** 透明格（擦除）不算豆子 */
const TRANSPARENT_KEY = 'ERASE';

export interface IronedPreviewOptions {
  /** 豆子材质 */
  material: BeadMaterial;
  /** 熨烫圆边 */
  roundedEdge: boolean;
  /** 弧度 0~1（面板上是 10%~80%） */
  edgeRadius: number;
  /** 显示投影 */
  showShadow: boolean;
  /** 投影角度（度） */
  shadowAngle: number;
  /** 投影距离（以格子边长为 1 计） */
  shadowDistance: number;
  /** 每格边长（像素），留空按网格大小自动算 */
  cellSize?: number;
}

export const DEFAULT_IRONED_PREVIEW_OPTIONS: IronedPreviewOptions = {
  material: 'matte',
  roundedEdge: true,
  edgeRadius: 0.45,
  showShadow: true,
  shadowAngle: 45,
  shadowDistance: 0.12,
};

/** 面板上可挑的材质（与参考站一致的四档） */
export const IRONED_PREVIEW_MATERIALS: { key: BeadMaterial; label: string }[] = [
  { key: 'matte', label: '哑光' },
  { key: 'glitter', label: '亮片' },
  { key: 'velvet', label: '绒面' },
  { key: 'frosted', label: '磨砂' },
];

/** 单张图最长边上限，避免 300×300 时把浏览器内存吃爆 */
const MAX_EDGE = 4096;

/** 按格子数算出合适的每格像素 */
function resolveCellSize(dims: { N: number; M: number }, preferred?: number): number {
  const longest = Math.max(dims.N, dims.M, 1);
  if (preferred && preferred > 0) {
    return Math.max(2, Math.min(preferred, Math.floor(MAX_EDGE / longest)));
  }
  // 默认 16px/格，但不超过上限
  return Math.max(2, Math.min(16, Math.floor(MAX_EDGE / longest)));
}

/** 圆角矩形路径 */
function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  if (radius <= 0.5) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** 这一格是不是要画（排除图外区域与擦除格） */
function isDrawableCell(cell: MappedPixel | undefined): boolean {
  if (!cell) return false;
  if (cell.isExternal) return false;
  if (!cell.color) return false;
  if (cell.key === TRANSPARENT_KEY) return false;
  return true;
}

/**
 * 渲染烫豆预览图。
 * 返回的画布背景透明，图外区域不画豆子。
 */
export function renderIronedPreview(
  data: MappedPixel[][] | null,
  dims: { N: number; M: number } | null,
  options: IronedPreviewOptions
): HTMLCanvasElement | null {
  if (!data || !dims || dims.N <= 0 || dims.M <= 0) return null;

  const cell = resolveCellSize(dims, options.cellSize);
  const pad = Math.round(cell * 0.5);
  const width = dims.N * cell + pad * 2;
  const height = dims.M * cell + pad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const radius = options.roundedEdge ? cell * Math.min(0.9, Math.max(0, options.edgeRadius)) * 0.5 : 0;

  // --- 投影层：先把整张图的剪影按角度偏移画一遍 ---
  if (options.showShadow && options.shadowDistance > 0) {
    const silhouette = document.createElement('canvas');
    silhouette.width = width;
    silhouette.height = height;
    const sctx = silhouette.getContext('2d');
    if (sctx) {
      sctx.fillStyle = '#000000';
      for (let j = 0; j < dims.M; j++) {
        for (let i = 0; i < dims.N; i++) {
          if (!isDrawableCell(data[j]?.[i])) continue;
          roundRectPath(
            sctx,
            pad + i * cell,
            pad + j * cell,
            cell,
            cell,
            radius
          );
          sctx.fill();
        }
      }
      const rad = (options.shadowAngle * Math.PI) / 180;
      const dist = options.shadowDistance * cell;
      const dx = Math.cos(rad) * dist;
      const dy = Math.sin(rad) * dist;
      ctx.save();
      ctx.globalAlpha = 0.32;
      if (typeof ctx.filter === 'string') {
        ctx.filter = `blur(${Math.max(1, cell * 0.18)}px)`;
      }
      ctx.drawImage(silhouette, dx, dy);
      ctx.restore();
    }
  }

  // --- 豆子本体 ---
  for (let j = 0; j < dims.M; j++) {
    for (let i = 0; i < dims.N; i++) {
      const cellData = data[j]?.[i];
      if (!isDrawableCell(cellData)) continue;
      const x = pad + i * cell;
      const y = pad + j * cell;

      roundRectPath(ctx, x, y, cell, cell, radius);
      ctx.fillStyle = cellData.color;
      ctx.fill();

      // 熨烫后的立体感：底部压暗 + 一小点顶部高光（不要整条横带，不然像药片）
      ctx.save();
      roundRectPath(ctx, x, y, cell, cell, radius);
      ctx.clip();
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      ctx.fillRect(x, y + cell * 0.78, cell, cell * 0.22);
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.beginPath();
      ctx.ellipse(x + cell * 0.38, y + cell * 0.32, cell * 0.24, cell * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 材质纹理
      drawMaterial(ctx, options.material, x, y, cell, cell, i, j);
    }
  }

  return canvas;
}

/** 文件名：烫豆预览图-100×100.png */
export function ironedPreviewFileName(dims: { N: number; M: number } | null): string {
  const n = dims?.N ?? 0;
  const m = dims?.M ?? 0;
  return `烫豆预览图-${n}×${m}.png`;
}

/**
 * 渲染并下载烫豆预览图。
 * 返回 'downloaded'（自动下载成功）/ 'manual'（浏览器拦截，需要用户手动保存）。
 */
export async function downloadIronedPreview(
  data: MappedPixel[][] | null,
  dims: { N: number; M: number } | null,
  options: IronedPreviewOptions
): Promise<'downloaded' | 'manual' | 'error'> {
  const canvas = renderIronedPreview(data, dims, options);
  if (!canvas) return 'error';

  try {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/png');
    });
    if (!blob) return 'error';

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = ironedPreviewFileName(dims);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'downloaded';
  } catch {
    return 'error';
  }
}
