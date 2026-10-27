/**
 * 账号：注册 / 登录 / 读取当前用户 / 退出 / 改密码 / 注销
 */
import { Hono } from 'hono';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword, signJwt, randomToken } from '../lib/auth';
import { requireAuth } from '../lib/guard';
import { getUserProfile } from '../lib/user';
import { fail, isEmail, newId, now } from '../lib/util';
import { checkRateLimit, clearFailures, clientIp, recordAttempt } from '../lib/ratelimit';
import { AppVars, Env } from '../types';

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVars }>();

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 天

/** 被限流时的统一响应：带上 Retry-After，前端可以拿来到点提示 */
function tooMany(c: any, retryAfter: number) {
  c.header('Retry-After', String(retryAfter));
  const minutes = Math.max(1, Math.ceil(retryAfter / 60));
  return fail(c, 429, 'too_many_attempts', `尝试过于频繁，请 ${minutes} 分钟后再试`);
}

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

  // 先看限流：防「同一 IP 批量注册」，也防「同一邮箱被反复试注册」
  const ids = { email, ip: clientIp(c) };
  const verdict = await checkRateLimit(c.env.DB, ids, 'register');
  if (verdict.blocked) return tooMany(c, verdict.retryAfter);

  if (!isEmail(email)) return fail(c, 400, 'invalid_email', '邮箱格式不正确');
  if (password.length < 8) return fail(c, 400, 'weak_password', '密码至少 8 位');
  if (password.length > 200) return fail(c, 400, 'password_too_long', '密码过长');

  // 注册成功也要占额度（见 recordAttempt 注释），所以两条分支都要记
  await recordAttempt(c.env.DB, ids, 'register');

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

  const ids = { email, ip: clientIp(c) };
  const verdict = await checkRateLimit(c.env.DB, ids, 'login');
  if (verdict.blocked) return tooMany(c, verdict.retryAfter);

  const user = await c.env.DB.prepare(`SELECT id, email, password_hash FROM users WHERE email = ?1`).bind(email).first<{
    id: string;
    email: string;
    password_hash: string;
  }>();
  // 无论用户是否存在都走一次完整迭代的校验，避免用响应时间探测账号是否注册
  const stored = user?.password_hash ?? DUMMY_PASSWORD_HASH;
  const ok = await verifyPassword(password, stored);
  if (!user || !ok) {
    await recordAttempt(c.env.DB, ids, 'login');
    return fail(c, 401, 'invalid_credentials', '邮箱或密码不正确');
  }

  // 成功才清空该邮箱的失败记录；IP 维度故意不清（见 clearFailures 注释）
  await clearFailures(c.env.DB, email, 'login');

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

interface PasswordBody {
  currentPassword?: string;
  newPassword?: string;
}

/**
 * 修改密码（已登录用户）。
 *
 * 因为 JWT 是无状态的，改完密码旧 token 仍然有效到过期为止 —— 这是已知取舍：
 * 要让它立刻失效就得引入会话表 / 黑名单，成本明显上升。补偿措施是
 * token 只有 30 天，且改密码必须提供旧密码（拿到 token 的人不能静默改密）。
 */
authRoutes.post('/password', requireAuth, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as PasswordBody;
  const currentPassword = body.currentPassword || '';
  const newPassword = body.newPassword || '';

  if (newPassword.length < 8) return fail(c, 400, 'weak_password', '新密码至少 8 位');
  if (newPassword.length > 200) return fail(c, 400, 'password_too_long', '新密码过长');
  if (newPassword === currentPassword) return fail(c, 400, 'same_password', '新密码不能与当前密码相同');

  const userId = c.get('userId');
  const user = await c.env.DB.prepare(`SELECT id, password_hash FROM users WHERE id = ?1`)
    .bind(userId)
    .first<{ id: string; password_hash: string }>();
  if (!user) return fail(c, 404, 'user_not_found');

  const ok = await verifyPassword(currentPassword, user.password_hash);
  if (!ok) return fail(c, 400, 'wrong_password', '当前密码不正确');

  const hash = await hashPassword(newPassword);
  await c.env.DB.prepare(`UPDATE users SET password_hash = ?1, updated_at = ?2 WHERE id = ?3`)
    .bind(hash, now(), userId)
    .run();

  return c.json({ ok: true });
});

interface DeleteAccountBody {
  password?: string;
}

/**
 * 注销账号 —— 删除用户及其全部数据。
 *
 * 合规背景：《网络数据安全管理条例》要求提供便捷的账号注销途径，
 * 注销后应删除个人信息。所以这里做**真删**，不是标记删除。
 *
 * 数据处置：
 *  · projects / subscriptions → 直接删（含云端图纸）
 *  · orders → 保留订单行（对账与法定留存需要），但清空 user_id 与 email，
 *             即「保留交易事实、不保留个人信息」
 *
 * 为什么显式逐表删而不只靠 ON DELETE CASCADE：
 * D1 的 foreign_keys pragma 依运行时而定，显式删除能保证行为稳定。
 */
authRoutes.delete('/account', requireAuth, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as DeleteAccountBody;
  const password = body.password || '';
  const userId = c.get('userId');

  const user = await c.env.DB.prepare(`SELECT id, email, password_hash FROM users WHERE id = ?1`)
    .bind(userId)
    .first<{ id: string; email: string; password_hash: string }>();
  if (!user) return fail(c, 404, 'user_not_found');

  // 注销不可撤销，必须再验一次密码，防止「别人借着没锁屏的页面把账号删了」
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) return fail(c, 400, 'wrong_password', '密码不正确，无法注销账号');

  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM projects WHERE user_id = ?1`).bind(userId),
    c.env.DB.prepare(`DELETE FROM subscriptions WHERE user_id = ?1`).bind(userId),
    // 订单保留用于对账，但抹掉与个人身份关联的字段
    c.env.DB.prepare(`UPDATE orders SET user_id = NULL, email = NULL, raw_payload = NULL WHERE user_id = ?1`).bind(userId),
    c.env.DB.prepare(`DELETE FROM auth_attempts WHERE identifier = ?1`).bind(`email:${user.email}`),
    c.env.DB.prepare(`DELETE FROM users WHERE id = ?1`).bind(userId),
  ]);

  return c.json({ ok: true });
});

/** 生成一个随机 token（内部工具，便于将来做邀请码/兑换码） */
export function newInviteCode(): string {
  return randomToken(9);
}
