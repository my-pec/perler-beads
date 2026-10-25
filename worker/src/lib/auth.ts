/**
 * 密码哈希与 JWT —— 全部基于 Web Crypto，Workers 边缘运行时原生支持，无需任何三方依赖。
 *
 * 口令哈希用 PBKDF2-SHA256。
 *
 * 迭代次数取 100,000 而不是 OWASP 建议的 210,000：
 * Workers 运行时的 Web Crypto 对 PBKDF2 迭代数有硬上限，超过 100,000 会直接抛
 * "iteration counts above 100000 are not supported"。已实测踩过这个坑。
 * （Workers 免费版每次请求有 10ms CPU 上限，但 WebCrypto 派生是异步的，不计入该额度。）
 *
 * 若将来要提高强度，优先换算法（scrypt / argon2 需 WASM，Workers 上可行但复杂），
 * 或改走「邮箱验证码 + 第三方登录」这种不存口令的方案。
 */
const PBKDF2_ITERATIONS = 100_000;
/** Workers Web Crypto 允许的最大迭代数 */
const PBKDF2_MAX_ITERATIONS = 100_000;
const PBKDF2_HASH = 'SHA-256';
const SALT_BYTES = 16;
const KEY_BITS = 256;

const encoder = new TextEncoder();

function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

/** 生成 `pbkdf2$<iterations>$<salt_b64url>$<hash_b64url>` 格式的哈希 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations: PBKDF2_ITERATIONS, hash: PBKDF2_HASH },
    key,
    KEY_BITS
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(bits)}`;
}

/**
 * 账号不存在时拿来「陪跑」的假哈希。
 *
 * 迭代数和真实哈希一样是 100,000 —— 这样「邮箱未注册」与「邮箱已注册但密码错」
 * 的响应耗时接近，不能靠响应时间枚举出哪些邮箱注册过。
 * 盐和哈希都是全 0，永远匹配不上任何口令。
 */
export const DUMMY_PASSWORD_HASH =
  'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

/** 恒定时间比较，避免时序侧信道 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const rawIterations = parseInt(parts[1], 10);
  if (!Number.isFinite(rawIterations) || rawIterations < 1) return false;
  // 超过 Workers 上限的迭代数会被 Web Crypto 直接拒绝，这里夹到上限
  const iterations = Math.min(rawIterations, PBKDF2_MAX_ITERATIONS);
  const salt = fromBase64Url(parts[2]);
  const expected = fromBase64Url(parts[3]);
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations, hash: PBKDF2_HASH },
    key,
    KEY_BITS
  );
  return timingSafeEqual(toBase64Url(bits), toBase64Url(expected));
}

/** 生成 URL 安全的随机 token（用于会话 ID、邀请码等） */
export function randomToken(bytes = 24): string {
  return toBase64Url(randomBytes(bytes));
}

export interface JwtPayload {
  sub: string; // user id
  email: string;
  iat: number;
  exp: number;
  /** 权限域：普通用户为空；管理后台为 'admin' */
  scope?: string;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  if (!secret) throw new Error('JWT_SECRET 未配置');
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signJwt(payload: JwtPayload, secret: string): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const data = `${header}.${body}`;
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
  return `${data}.${toBase64Url(sig)}`;
}

export async function verifyJwt(token: string, secret: string): Promise<JwtPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  let valid = false;
  try {
    const key = await hmacKey(secret);
    // fromBase64Url / subtle.verify 遇到非法 base64 会抛异常，
    // 这里必须吞掉并当作「无效 token」，否则一个 "a.b.c" 就能打成 500
    valid = await crypto.subtle.verify('HMAC', key, fromBase64Url(sig), encoder.encode(`${header}.${body}`));
  } catch {
    return null;
  }
  if (!valid) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as JwtPayload;
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}
