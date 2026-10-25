/**
 * Worker 运行时环境变量与绑定。
 */
export interface Env {
  /** D1 数据库绑定 */
  DB: D1Database;
  /** 运行环境标记 */
  ENV: string;
  /** 允许跨域的前端来源，逗号分隔 */
  ALLOWED_ORIGINS: string;
  /** JWT 签名密钥（wrangler secret put JWT_SECRET 设置，勿写进代码库） */
  JWT_SECRET?: string;
  /** 支付平台 webhook 签名密钥 */
  WEBHOOK_SECRET?: string;
  /** 管理后台密码（wrangler secret put ADMIN_PASSWORD 设置，勿写进代码库） */
  ADMIN_PASSWORD?: string;
}

/** 计划定义：与前端的权益判断保持一致 */
export type Plan = 'free' | 'pro' | 'lifetime';

/**
 * 套餐额度。
 *
 * 为什么用「豆子颗数」而不是「网格边长」：
 * App 里「横轴切割数量」只控制宽，高度跟着图片比例走——
 * 100 宽的竖图会变成 100×168。按边长卡会让正常图片直接存不进去，
 * 而且边长和存储成本没有对应关系（颗数才是，1 颗 ≈ 1 个字符）。
 */
export const PLAN_LIMITS: Record<Plan, { maxProjects: number; maxBeads: number; exportWatermark: boolean }> = {
  free: { maxProjects: 3, maxBeads: 20_000, exportWatermark: true },
  pro: { maxProjects: 200, maxBeads: 60_000, exportWatermark: false },
  lifetime: { maxProjects: 1000, maxBeads: 100_000, exportWatermark: false },
};

/** 鉴权中间件塞进 context 的变量 */
export interface AppVars {
  userId: string;
  userEmail: string;
}
