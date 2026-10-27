/**
 * 反馈截图的前端预处理（压缩 → base64）。
 *
 * 为什么必须在前端压：
 *  · 截图存进 D1 的 BLOB 列，D1 单行上限 1MB，一张手机原图就 3~8MB，传不进去；
 *  · 用户多半在手机上传，原图上传还慢、还费流量。
 *
 * 目标：最长边 ≤1400px、webp 质量 0.72，压到 ~200KB。
 * 实测 390×844@2x 的手机截图（PNG 500KB 左右）压完约 60~120KB，
 * 画布上的色块边缘仍然清楚 —— 反馈用图不需要无损。
 *
 * 输出是**裸 base64**（不带 data: 前缀），服务端两种都接受，裸的更省请求体。
 */

export interface PreparedImage {
  /** 裸 base64（无 data: 前缀） */
  data: string;
  mime: string;
  width: number;
  height: number;
  /** 解码后的字节数（用于显示和前端预校验） */
  bytes: number;
  /** 用于缩略图预览的 data URL */
  preview: string;
}

/** 上传前的客户端硬上限，与后端保持一致（后端 400KB） */
export const MAX_IMAGE_BYTES = 400 * 1024;
/** 客户端压缩目标，留足余量 */
const TARGET_BYTES = 220 * 1024;
const MAX_SIDE = 1400;
const MAX_IMAGES = 3;

export { MAX_IMAGES };

function dataUrlToBase64(url: string): string {
  const i = url.indexOf(',');
  return i >= 0 ? url.slice(i + 1) : url;
}

function base64Bytes(b64: string): number {
  // 4 个 base64 字符 = 3 字节；去掉 padding 修正
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

/** 用 canvas 把位图缩放并编码；返回 data URL */
function encode(
  bitmap: CanvasImageSource,
  srcW: number,
  srcH: number,
  scale: number,
  quality: number,
  mime: string
): string {
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持图片处理');
  // jpeg 没有 alpha，透明区域会变黑，先铺白底
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  return canvas.toDataURL(mime, quality);
}

/** 解码图片文件；失败返回 null（HEIC 等浏览器不认识的格式） */
async function decode(file: File): Promise<{ bitmap: CanvasImageSource; w: number; h: number; dispose: () => void } | null> {
  // createImageBitmap 更快，且按 EXIF 方向摆正
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        bitmap,
        w: bitmap.width,
        h: bitmap.height,
        dispose: () => bitmap.close(),
      };
    } catch {
      /* 退回 <img> 解码 */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = url;
    });
    return { bitmap: img, w: img.naturalWidth, h: img.naturalHeight, dispose: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

/**
 * 压缩一张截图。
 * 逐步降低质量/尺寸，直到落到目标体积以内；实在压不下去就报错（不传原图，
 * 否则后端 400KB 那道校验会直接拒掉，用户白等一场）。
 */
export async function prepareScreenshot(file: File): Promise<PreparedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('只能选图片文件');
  }
  // 单张源文件上限 30MB：再大基本不是截图，是相机原片，手机上解码也会卡死
  if (file.size > 30 * 1024 * 1024) {
    throw new Error('图片太大了（超过 30MB），请先裁一下再传');
  }

  const decoded = await decode(file);
  if (!decoded) {
    throw new Error('这张图浏览器打不开，换成 PNG / JPG 再试');
  }

  try {
    const { bitmap, w, h } = decoded;
    let scale = Math.min(1, MAX_SIDE / Math.max(w, h));

    // webp 体积最优；个别旧 Safari 不支持编码会回退成 png，那就改用 jpeg
    let mime = 'image/webp';
    const probe = encode(bitmap, w, h, Math.min(scale, 0.2), 0.5, mime);
    if (!probe.startsWith('data:image/webp')) mime = 'image/jpeg';

    let best = '';
    for (let round = 0; round < 3; round++) {
      for (const quality of [0.72, 0.6, 0.5, 0.42]) {
        const url = encode(bitmap, w, h, scale, quality, mime);
        const b64 = dataUrlToBase64(url);
        const bytes = base64Bytes(b64);
        if (!best || bytes < base64Bytes(dataUrlToBase64(best))) best = url;
        if (bytes <= TARGET_BYTES) {
          return {
            data: b64,
            mime,
            width: Math.round(w * scale),
            height: Math.round(h * scale),
            bytes,
            preview: url,
          };
        }
      }
      scale *= 0.8; // 质量降到底还超标 → 缩尺寸
    }

    // 兜底：用最小的一版，只要没超过后端上限就发
    const b64 = dataUrlToBase64(best);
    const bytes = base64Bytes(b64);
    if (bytes > MAX_IMAGE_BYTES) {
      throw new Error('这张图压不下来，请先裁成局部截图再传');
    }
    return {
      data: b64,
      mime,
      width: Math.round(w * scale),
      height: Math.round(h * scale),
      bytes,
      preview: best,
    };
  } finally {
    decoded.dispose();
  }
}
