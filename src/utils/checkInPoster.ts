/**
 * 作品打卡图：把拼豆图纸做成一张能发朋友圈的竖版海报。
 *
 * 三种版式（自有设计，不照搬参考站）：
 *  - 简约：白底 + 居中图 + 标题
 *  - 杂志：深色标题条 + 大图 + 信息行
 *  - 手账：圆角卡片 + 胶带 + 手写感标签
 *
 * 全部在浏览器里用 canvas 画，产出 720px 宽的 JPEG。
 */

/** 版式 */
export type PosterStyle = 'simple' | 'magazine' | 'handbook';

export const POSTER_STYLES: { key: PosterStyle; label: string; hint: string }[] = [
  { key: 'simple', label: '简约', hint: '白底居中，适合纯作品展示' },
  { key: 'magazine', label: '杂志', hint: '标题条 + 大图，信息更完整' },
  { key: 'handbook', label: '手账', hint: '圆角卡片 + 胶带，有点生活感' },
];

export const POSTER_WIDTH = 720;
const JPEG_QUALITY = 0.92;

export interface PosterSource {
  /** 拼豆图纸（已渲染好的图片） */
  pattern: CanvasImageSource;
  patternWidth: number;
  patternHeight: number;
  /** 用户自己的照片（可选） */
  photo?: CanvasImageSource | null;
  photoWidth?: number;
  photoHeight?: number;
  title: string;
  meta: string;
  siteLabel: string;
}

export interface PosterResult {
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
}

/** 圆角矩形路径 */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * 画一张打卡图。
 * photo 存在时：上半部分放照片、下半部分放图纸；否则整张就是图纸。
 */
export function renderCheckInPoster(
  source: PosterSource,
  style: PosterStyle
): PosterResult {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器无法创建打卡图画布');

  const { pattern, patternWidth, patternHeight, photo, photoWidth, photoHeight, title, meta } = source;

  const hasPhoto = !!photo && !!(photoWidth && photoHeight);

  // 版式参数：左右留白、图宽、标题区高度、标题与副标题的基线位置
  const cfg = {
    simple: { pad: 40, imageW: 640, header: 112, titleY: 58, metaY: 92 },
    magazine: { pad: 36, imageW: 648, header: 142, titleY: 64, metaY: 104 },
    handbook: { pad: 56, imageW: 608, header: 162, titleY: 70, metaY: 112 },
  }[style];

  // 图区高度：按图纸比例算（最长边限制在 900 内）
  const imageH = Math.max(
    120,
    Math.min(900, Math.round((cfg.imageW * patternHeight) / Math.max(1, patternWidth)))
  );
  const photoH = hasPhoto ? Math.round(cfg.imageW * 0.62) : 0;
  const gap = 18;
  const contentH = photoH + (hasPhoto ? gap : 0) + imageH;
  const footerH = 88;
  const height = cfg.header + contentH + footerH;

  canvas.width = POSTER_WIDTH;
  canvas.height = height;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, POSTER_WIDTH, height);

  const centerX = POSTER_WIDTH / 2;

  // ---- 标题区 ----
  ctx.textAlign = 'center';
  if (style === 'magazine') {
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, POSTER_WIDTH, cfg.header);
    ctx.fillStyle = '#ffffff';
  } else if (style === 'handbook') {
    ctx.fillStyle = '#faf7f2';
    ctx.fillRect(0, 0, POSTER_WIDTH, height);
  } else {
    ctx.fillStyle = '#18181b';
  }

  ctx.font = '700 40px system-ui, -apple-system, "PingFang SC", sans-serif';
  ctx.fillText(title || '我的拼豆作品', centerX, cfg.titleY);

  ctx.font = '400 20px system-ui, -apple-system, "PingFang SC", sans-serif';
  ctx.fillStyle = style === 'magazine' ? 'rgba(255,255,255,0.72)' : '#71717a';
  ctx.fillText(meta, centerX, cfg.metaY);

  // ---- 图片区 ----
  let y = cfg.header;
  if (hasPhoto) {
    const pw = cfg.imageW;
    const ph = photoH;
    const px = (POSTER_WIDTH - pw) / 2;
    ctx.save();
    roundRect(ctx, px, y, pw, ph, style === 'handbook' ? 24 : 12);
    ctx.clip();
    // cover 铺满
    const scale = Math.max(pw / (photoWidth as number), ph / (photoHeight as number));
    const dw = (photoWidth as number) * scale;
    const dh = (photoHeight as number) * scale;
    ctx.drawImage(photo as CanvasImageSource, px + (pw - dw) / 2, y + (ph - dh) / 2, dw, dh);
    ctx.restore();
    y += ph + gap;
  }

  const ix = (POSTER_WIDTH - cfg.imageW) / 2;
  ctx.save();
  if (style === 'handbook') {
    roundRect(ctx, ix, y, cfg.imageW, imageH, 24);
    ctx.clip();
  }
  ctx.drawImage(pattern, ix, y, cfg.imageW, imageH);
  ctx.restore();

  if (style === 'handbook') {
    // 胶带装饰
    ctx.save();
    ctx.translate(POSTER_WIDTH / 2, cfg.header + 8);
    ctx.rotate(-0.06);
    ctx.fillStyle = 'rgba(244, 190, 200, 0.75)';
    ctx.fillRect(-70, -16, 140, 30);
    ctx.restore();
  }

  // ---- 页脚 ----
  const footerY = cfg.header + contentH;
  ctx.textAlign = 'center';
  ctx.font = '500 20px system-ui, -apple-system, "PingFang SC", sans-serif';
  ctx.fillStyle = '#a1a1aa';
  ctx.fillText(source.siteLabel, centerX, footerY + 44);

  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const sizeTag = `${Math.round(patternWidth)}×${Math.round(patternHeight)}`;
  return {
    dataUrl,
    filename: `拼豆打卡-${sizeTag}.jpg`,
    width: POSTER_WIDTH,
    height,
  };
}
