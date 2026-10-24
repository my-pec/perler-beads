/**
 * 账号：注册 / 登录 / 读取当前用户 / 退出
 */
import { Hono } from 'hono';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword, signJwt, randomToken } from '../lib/auth';
import { requireAuth } from '../lib/guard';
import { getUserProfile } from '../lib/user';
import { fail, isEmail, newId, now } from '../lib/util';
import { AppVars, Env } from '../types';

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVars }>();

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 天

interface RegisterBody {
  email?: string;
  password?: string;
  displayName?: string;
}

authRoutes.post('/register', async (c) => {
  if (!c.env.JWT_SECRET) return fail(c, 500, 'server_misconfigured', 'JWT_SECRET 未设置');
  const body = (await c.req.json().catch(() => ({}))) as RegisterBody;
  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';

  if (!isEmail(email)) return fail(c, 400, 'invalid_email', '邮箱格式不正确');
  if (password.length < 8) return fail(c, 400, 'weak_password', '密码至少 8 位');
  if (password.length > 200) return fail(c, 400, 'password_too_long', '密码过长');

  const existing = await c.env.DB.prepare(`SELECT id FROM users WHERE email = ?1`).bind(email).first();
  if (existing) return fail(c, 409, 'email_taken', '该邮箱已注册');

  const id = newId('usr');
  const ts = now();
  const hash = await hashPassword(password);

  try {
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, password_hash, display_name, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
    )
      .bind(id, email, hash, body.displayName?.trim().slice(0, 50) || null, ts, ts)
      .run();
  } catch (e) {
    // 并发注册同一邮箱时，上面的 SELECT 可能都查不到，靠唯一索引兜底
    if (String((e as Error).message).includes('UNIQUE')) {
      return fail(c, 409, 'email_taken', '该邮箱已注册');
    }
    throw e;
  }

  const token = await signJwt({ sub: id, email, iat: Math.floor(ts / 1000), exp: Math.floor(ts / 1000) + TOKEN_TTL_SECONDS }, c.env.JWT_SECRET);
  const profile = await getUserProfile(c.env.DB, id);
  return c.json({ token, user: profile }, 201);
});

interface LoginBody {
  email?: string;
  password?: string;
}

authRoutes.post('/login', async (c) => {
  if (!c.env.JWT_SECRET) return fail(c, 500, 'server_misconfigured', 'JWT_SECRET 未设置');
  const body = (await c.req.json().catch(() => ({}))) as LoginBody;
  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';

  const user = await c.env.DB.prepare(`SELECT id, email, password_hash FROM users WHERE email = ?1`).bind(email).first<{
    id: string;
    email: string;
    password_hash: string;
  }>();
  // 无论用户是否存在都走一次完整迭代的校验，避免用响应时间探测账号是否注册
  const stored = user?.password_hash ?? DUMMY_PASSWORD_HASH;
  const ok = await verifyPassword(password, stored);
  if (!user || !ok) return fail(c, 401, 'invalid_credentials', '邮箱或密码不正确');

  const ts = Math.floor(Date.now() / 1000);
  const token = await signJwt({ sub: user.id, email: user.email, iat: ts, exp: ts + TOKEN_TTL_SECONDS }, c.env.JWT_SECRET);
  const profile = await getUserProfile(c.env.DB, user.id);
  return c.json({ token, user: profile });
});

authRoutes.get('/me', requireAuth, async (c) => {
  const profile = await getUserProfile(c.env.DB, c.get('userId'));
  if (!profile) return fail(c, 404, 'user_not_found');
  return c.json({ user: profile });
});

authRoutes.post('/logout', requireAuth, async (c) => {
  // 目前是无状态 JWT，服务端不保存会话；这个接口留给将来接会话表/黑名单
  return c.json({ ok: true });
});

/** 生成一个随机 token（内部工具，便于将来做邀请码/兑换码） */
export function newInviteCode(): string {
  return randomToken(9);
}
