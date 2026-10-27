/**
 * 鉴权中间件：校验 Authorization: Bearer <JWT>，把用户信息放进 context。
 */
import { MiddlewareHandler } from 'hono';
import { verifyJwt } from '../lib/auth';
import { fail } from '../lib/util';
import { AppVars, Env } from '../types';

/**
 * 注意 `Bindings` 必须是具体的 `Env`，不能写 `any`。
 * 写成 any 会让 Hono 把后续 handler 里的 `c.env` 推断成 any，
 * 于是 `c.env.DB.prepare(...).bind(...).first<T>()` 这种带类型参数的调用
 * 会直接报 TS2347「Untyped function calls may not accept type arguments」。
 */
export const requireAuth: MiddlewareHandler<{ Bindings: Env; Variables: AppVars }> = async (c, next) => {
  const header = c.req.header('Authorization') || '';
  if (!header.startsWith('Bearer ')) {
    return fail(c, 401, 'unauthorized', '缺少 Authorization: Bearer <token>');
  }
  const secret = c.env.JWT_SECRET;
  if (!secret) {
    return fail(c, 500, 'server_misconfigured', 'JWT_SECRET 未设置（wrangler secret put JWT_SECRET）');
  }
  const payload = await verifyJwt(header.slice(7), secret);
  if (!payload) {
    return fail(c, 401, 'invalid_token', '登录状态无效或已过期');
  }
  c.set('userId', payload.sub);
  c.set('userEmail', payload.email);
  await next();
};

/**
 * 可选登录：解析得出用户 id，没有 token / token 失效都返回 null，**不拦截**。
 *
 * 用在「游客也能用、但登录后能关联到账号」的接口上（如反馈）。
 * 不能用 requireAuth —— 那会把游客挡在门外。
 */
export async function optionalUserId(c: {
  req: { header: (n: string) => string | undefined };
  env: Env;
}): Promise<string | null> {
  const header = c.req.header('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const secret = c.env.JWT_SECRET;
  if (!secret) return null;
  const payload = await verifyJwt(header.slice(7), secret);
  return payload?.sub ?? null;
}

/**
 * 管理端鉴权：要求 JWT 带 scope='admin'。
 *
 * 管理后台用独立共享密码（ADMIN_PASSWORD）登录，签发的 token 也带 scope，
 * 与普通用户 token 共用 JWT_SECRET 但权限域不同 —— 所以普通用户 token
 * 拿过来调管理接口会在这里被挡掉。
 */
export async function requireAdmin(c: {
  req: { header: (n: string) => string | undefined };
  env: Env;
}): Promise<boolean> {
  const header = c.req.header('Authorization') || '';
  if (!header.startsWith('Bearer ')) return false;
  const secret = c.env.JWT_SECRET;
  if (!secret) return false;
  const payload = await verifyJwt(header.slice(7), secret);
  return !!payload && payload.scope === 'admin';
}
