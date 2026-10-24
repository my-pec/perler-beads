/**
 * 参考图读取：把用户选的图片压到合理尺寸后转成 dataURL。
 *
 * 参考图只用于临摹，不存云端；但仍然要限制尺寸，否则一张 20MB 的原图
 * 以 dataURL 形式挂在 DOM 上会明显吃内存。
 */
const DEFAULT_MAX_SIDE = 1600;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

export async function fileToReferenceImage(
  file: File,
  maxSide: number = DEFAULT_MAX_SIDE
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('请选择图片文件');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('参考图超过 20MB，请压缩后再试');
  }

  const raw = await readAsDataUrl(file);
  const img = await loadImage(raw);

  const longest = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
  if (longest <= maxSide) return raw;

  const scale = maxSide / longest;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  canvas.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建 Canvas 上下文');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // 线稿用 PNG 更清楚，照片用 JPEG 更省内存
  const isPng = file.type === 'image/png';
  return isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = src;
  });
}
