/**
 * 分享码工具：8 位基础码 + 派生口令段。
 *
 * 设计：
 *  - 基础码（8 位）是作品在画廊/列表里的标识。
 *  - 私密作品可以额外加一道「口令」：完整分享码 = `基础码-口令段`。
 *  - 口令段不落库，而是由 (基础码 + 服务端密钥) 用 HMAC 派生：
 *      · 作者随时能重新取回完整码（不用记住、也不会因为换设备而丢失）；
 *      · 数据库里没有明文口令；
 *      · 换掉 JWT_SECRET 会让已发出的口令段失效（需要重新分享），这是可接受的代价。
 */

export const SHARE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** 基础码长度 */
export const SHARE_CODE_LENGTH = 8;

/** 口令段长度 */
export const SHARE_PASSWORD_LENGTH = 6;

export const SHARE_CODE_RE = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/;

/** 口令段与基础码之间的分隔符 */
export const SHARE_SEPARATOR = '-';

/** 生成随机基础码（调用方负责查重） */
export function generateShareCode(): string {
  const bytes = new Uint8Array(SHARE_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < SHARE_CODE_LENGTH; i++) {
    out += SHARE_ALPHABET[bytes[i] % SHARE_ALPHABET.length];
  }
  return out;
}

/** 由服务端密钥派生口令段 */
export async function deriveSharePassword(code: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`share-password:${code}`));
  const bytes = new Uint8Array(sig);
  let out = '';
  for (let i = 0; i < SHARE_PASSWORD_LENGTH; i++) {
    out += SHARE_ALPHABET[bytes[i] % SHARE_ALPHABET.length];
  }
  return out;
}

/** 拼出完整分享码 */
export function joinShareCode(code: string, password?: string | null): string {
  return password ? `${code}${SHARE_SEPARATOR}${password}` : code;
}

/**
 * 拆解用户输入：允许只给基础码，也允许给「基础码-口令段」。
 * 返回 { code, password }，password 为空串表示没带口令。
 */
export function parseShareInput(raw: string): { code: string; password: string } {
  const text = (raw || '').trim().toUpperCase();
  const idx = text.indexOf(SHARE_SEPARATOR);
  if (idx < 0) return { code: text, password: '' };
  return { code: text.slice(0, idx), password: text.slice(idx + 1) };
}
