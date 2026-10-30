/**
 * 拼豆站点后端 —— Cloudflare Worker 入口
 *
 * 设计原则：
 *  - 前端（Next.js 静态导出）负责所有图片处理；后端只管「账号 / 权益 / 云端项目 / 支付回调」
 *  - 所有接口以 /api/ 前缀挂在 Worker 上，通过 CORS 允许站点来源
 *  - 鉴权用 HMAC-SHA256 签名的 JWT（Web Crypto，无三方依赖）
 */
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';

import { authRoutes } from './routes/auth';
import { projectRoutes } from './routes/projects';
import { galleryRoutes, shareRoutes } from './routes/gallery';
import { billingRoutes } from './routes/billing';
import { webhookRoutes } from './routes/webhooks';
import { healthRoutes } from './routes/health';
import { adminRoutes } from './routes/admin';
import { adminFeedbackRoutes, feedbackRoutes } from './routes/feedback';
import { usageRoutes } from './routes/usage';
import { AppVars, Env } from './types';

const app = new Hono<{ Bindings: Env; Variables: AppVars }>();

app.use('*', logger());
app.use(
  '/api/*',
  cors({
    // 白名单从环境变量读；不在白名单内的来源直接拒绝（返回空字符串＝不带 CORS 头）
    origin: (origin, c) => {
      if (!origin) return origin;
      const allowed = (c.env.ALLOWED_ORIGINS || '')
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean);
      if (allowed.length === 0) return origin; // 没配置就先放行
      return allowed.includes(origin) ? origin : '';
    },
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    // 限流时后端会返回 Retry-After，不 expose 的话跨域前端读不到
    exposeHeaders: ['Retry-After'],
    maxAge: 86400,
  })
);

app.route('/api', healthRoutes);
app.route('/api/auth', authRoutes);
app.route('/api/projects', projectRoutes);
app.route('/api/gallery', galleryRoutes);
app.route('/api/share', shareRoutes);
app.route('/api/billing', billingRoutes);
app.route('/api/webhook', webhookRoutes);
// 反馈的路由分两段：提交公开（游客可写），列表/回复只给管理员
app.route('/api/feedback', feedbackRoutes);
app.route('/api/admin/feedback', adminFeedbackRoutes);
app.route('/api/admin', adminRoutes);
// 匿名使用统计上报。路径故意起得中性（/api/e 而不是 /api/track）：
// 广告拦截器按路径名拦请求，带 track/analytics 字样的会被 uBlock 一类直接掐掉，
// 而这类用户放弃上报会让「手机端时长」系统性偏低。
app.route('/api', usageRoutes);

app.notFound((c) => c.json({ error: 'not_found', path: c.req.path }, 404));

app.onError((err, c) => {
  // 细节只进日志（wrangler tail 能看到），响应里不吐内部信息
  console.error('未捕获异常', c.req.method, c.req.path, err);
  const detail = c.env.ENV === 'development' ? err.message : '服务器开小差了，请稍后再试';
  return c.json({ error: 'internal_error', message: detail }, 500);
});

export default app;
