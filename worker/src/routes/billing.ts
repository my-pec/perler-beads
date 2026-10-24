/**
 * 订阅 / 权益查询。
 * 注意：真正开通会员走 /api/webhook/:provider（支付平台回调），这里只做查询和人工开通入口。
 */
import { Hono } from 'hono';
import { requireAuth } from '../lib/guard';
import { getUserPlan, planLimits } from '../lib/user';
import { PLAN_LIMITS, AppVars, Env, Plan } from '../types';

export const billingRoutes = new Hono<{ Bindings: Env; Variables: AppVars }>();

billingRoutes.get('/plans', (c) => {
  return c.json({
    plans: Object.entries(PLAN_LIMITS).map(([id, limits]) => ({ id, ...limits })),
  });
});

billingRoutes.get('/subscription', requireAuth, async (c) => {
  const userId = c.get('userId');
  const rows = await c.env.DB.prepare(
    `SELECT id, plan, status, provider, provider_order_id, expires_at, created_at, updated_at
     FROM subscriptions WHERE user_id = ?1 ORDER BY created_at DESC`
  )
    .bind(userId)
    .all();
  const plan = await getUserPlan(c.env.DB, userId);
  return c.json({ plan, limits: planLimits(plan), subscriptions: rows.results || [] });
});

interface ManualGrantBody {
  email?: string;
  plan?: Plan;
  expiresAt?: number;
}

/**
 * 人工开通（管理员用）。
 * 为避免出现「任何人给自己发会员」的口子，这个接口要求请求头带一个独立的管理密钥。
 */
billingRoutes.post('/grant', async (c) => {
  const adminKey = c.req.header('X-Admin-Key');
  if (!c.env.WEBHOOK_SECRET || adminKey !== c.env.WEBHOOK_SECRET) {
    return c.json({ error: 'forbidden' }, 403);
  }
  const body = (await c.req.json().catch(() => ({}))) as ManualGrantBody;
  const email = (body.email || '').trim().toLowerCase();
  const plan = body.plan || 'pro';
  if (!email || !['free', 'pro', 'lifetime'].includes(plan)) {
    return c.json({ error: 'invalid_request', message: 'email 与 plan 必填' }, 400);
  }
  const user = await c.env.DB.prepare(`SELECT id FROM users WHERE email = ?1`).bind(email).first<{ id: string }>();
  if (!user) return c.json({ error: 'user_not_found' }, 404);

  const ts = Date.now();
  const id = `sub_${ts.toString(36)}`;
  await c.env.DB.prepare(
    `INSERT INTO subscriptions (id, user_id, plan, status, provider, expires_at, created_at, updated_at)
     VALUES (?1, ?2, ?3, 'active', 'manual', ?4, ?5, ?6)`
  )
    .bind(id, user.id, plan, body.expiresAt ?? null, ts, ts)
    .run();
  return c.json({ ok: true, id, plan });
});
