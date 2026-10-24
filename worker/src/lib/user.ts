/**
 * 用户与权益查询。
 */
import { Plan, PLAN_LIMITS, Env } from '../types';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string | null;
  created_at: number;
  updated_at: number;
}

export interface SubscriptionRow {
  id: string;
  user_id: string;
  plan: Plan;
  status: string;
  provider: string | null;
  provider_order_id: string | null;
  expires_at: number | null;
  created_at: number;
  updated_at: number;
}

/** 取用户当前生效的权益：优先 lifetime > pro > free，过期自动降级 */
export async function getUserPlan(db: D1Database, userId: string): Promise<Plan> {
  const row = await db
    .prepare(
      `SELECT plan, expires_at FROM subscriptions
       WHERE user_id = ?1 AND status = 'active'
       ORDER BY CASE plan WHEN 'lifetime' THEN 0 WHEN 'pro' THEN 1 ELSE 2 END, created_at DESC
       LIMIT 1`
    )
    .bind(userId)
    .first<{ plan: Plan; expires_at: number | null }>();

  if (!row) return 'free';
  if (row.plan !== 'lifetime' && row.expires_at && row.expires_at < Date.now()) return 'free';
  return row.plan;
}

export function planLimits(plan: Plan) {
  return PLAN_LIMITS[plan];
}

/** 取用户资料 + 权益，用于 /api/auth/me */
export async function getUserProfile(db: D1Database, userId: string) {
  const user = await db
    .prepare(`SELECT id, email, display_name, created_at FROM users WHERE id = ?1`)
    .bind(userId)
    .first<{ id: string; email: string; display_name: string | null; created_at: number }>();
  if (!user) return null;
  const plan = await getUserPlan(db, userId);
  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    createdAt: user.created_at,
    plan,
    limits: planLimits(plan),
  };
}

export type { Env };
