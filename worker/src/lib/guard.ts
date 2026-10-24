/**
 * 鉴权中间件：校验 Authorization: Bearer <JWT>，把用户信息放进 context。
 */
import { MiddlewareHandler } from 'hono';
import { verifyJwt } from '../lib/auth';
import { fail } from '../lib/util';
import { AppVars } from '../types';

export const requireAuth: MiddlewareHandler<{ Bindings: any; Variables: AppVars }> = async (c, next) => {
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
