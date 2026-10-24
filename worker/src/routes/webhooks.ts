/**
 * 支付回调。
 *
 * 当前按 Lemon Squeezy 的签名方式实现（`X-Signature` = HMAC-SHA256(原始 body, secret) 的 hex），
 * Paddle / 面包多卖 / 爱发电 等平台的签名算法不同，接入时在这里加分支即可。
 *
 * 没有营业执照 → 微信支付/支付宝走不通，只能用代收平台（MoR），
 * 这类平台都是「平台收款 + 回调通知」模式，逻辑与这里一致。
 */
import { Hono } from 'hono';
import { fail } from '../lib/util';
import { Env } from '../types';

export const webhookRoutes = new Hono<{ Bindings: Env }>();

async function hmacHex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

interface WebhookPayload {
  meta?: { event_name?: string; custom_data?: { user_id?: string; email?: string; plan?: string } };
  data?: { id?: string | number; attributes?: Record<string, any> };
}

webhookRoutes.post('/:provider', async (c) => {
  const provider = c.req.param('provider');
  const secret = c.env.WEBHOOK_SECRET;
  if (!secret) return fail(c, 500, 'server_misconfigured', 'WEBHOOK_SECRET 未设置');

  const raw = await c.req.text();
  const signature = c.req.header('X-Signature') || c.req.header('x-signature') || '';
  const expected = await hmacHex(secret, raw);
  if (!signature || !timingSafeEqual(signature, expected)) {
    return fail(c, 401, 'bad_signature', '签名校验失败');
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(raw) as WebhookPayload;
  } catch {
    return fail(c, 400, 'invalid_json');
  }

  const event = payload.meta?.event_name || '';
  const attrs = payload.data?.attributes || {};
  const custom = payload.meta?.custom_data || {};
  const providerOrderId = String(payload.data?.id ?? '');

  // 邮箱和用户 ID：优先取我们自己在下单时塞进 custom_data 的值
  const email = (custom.email || attrs.user_email || attrs.email || '').toString().trim().toLowerCase();
  const userId = custom.user_id || '';

  const ts = Date.now();
  const status = /refunded|cancelled|failed/.test(event) ? 'refunded' : 'paid';
  const plan = (attrs.plan || custom.plan || 'pro').toString();

  // 记录订单（同一笔平台订单重复回调时覆盖）
  await c.env.DB.prepare(
    `INSERT INTO orders (id, user_id, email, provider, provider_order_id, amount_cents, currency, status, plan, raw_payload, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
     ON CONFLICT(provider, provider_order_id) DO UPDATE SET
       status = excluded.status, plan = excluded.plan, raw_payload = excluded.raw_payload, updated_at = excluded.updated_at`
  )
    .bind(
      `ord_${providerOrderId || ts.toString(36)}`,
      userId || null,
      email || null,
      provider,
      providerOrderId,
      Math.round(Number(attrs.total || 0) || 0),
      (attrs.currency || 'CNY').toString(),
      status,
      plan,
      raw.slice(0, 4000),
      ts,
      ts
    )
    .run();

  // 只有支付成功才开通权益
  if (status === 'paid') {
    let targetUserId = userId;
    if (!targetUserId && email) {
      const u = await c.env.DB.prepare(`SELECT id FROM users WHERE email = ?1`).bind(email).first<{ id: string }>();
      targetUserId = u?.id || '';
    }
    if (targetUserId) {
      const expiresAt = attrs.renews_at ? new Date(attrs.renews_at).getTime() : null;
      // 支付平台会重试回调，同一笔订单必须能重复写入 → 用 id 冲突更新而不是直接插入
      await c.env.DB.prepare(
        `INSERT INTO subscriptions (id, user_id, plan, status, provider, provider_order_id, expires_at, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'active', ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(id) DO UPDATE SET
           plan = excluded.plan, status = 'active', expires_at = excluded.expires_at, updated_at = excluded.updated_at`
      )
        .bind(`sub_${providerOrderId || ts.toString(36)}`, targetUserId, plan, provider, providerOrderId, expiresAt, ts, ts)
        .run();
    } else {
      console.warn('支付成功但找不到对应用户', { email, userId });
    }
  } else {
    // 退款/取消：把对应订阅置为失效
    await c.env.DB.prepare(
      `UPDATE subscriptions SET status = 'canceled', updated_at = ?1 WHERE provider = ?2 AND provider_order_id = ?3`
    )
      .bind(ts, provider, providerOrderId)
      .run();
  }

  return c.json({ ok: true, event, orderId: providerOrderId });
});
