/**
 * 后端 API 客户端（Cloudflare Worker + D1）。
 *
 * 设计前提：站点的核心功能（图片处理、生成图纸、导出）**完全在浏览器里跑**，
 * 不依赖后端。所以这里的所有调用都必须是「锦上添花」：
 * 后端挂了、用户离线、网络不通，核心流程一律不能受影响。
 *
 * 默认走**同源** /api/*：线上由 Pages Functions（functions/api/[[path]].ts）
 * 转发到 Worker，开发时由 next.config.ts 的 rewrites 转发到本地 wrangler dev。
 * 这样浏览器永远只访问站点自己的域名，不依赖 workers.dev 在国内的可达性。
 *
 * 需要直连后端（比如单独调试）时，用 NEXT_PUBLIC_API_BASE 覆盖成绝对地址。
 */
import type { PreviewPayload } from './preview';

/** 后端地址前缀，构建时内联；默认空字符串 = 同源 */
export const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE || ''
).replace(/\/+$/, '');

const TOKEN_KEY = 'perler.auth.token';

/** 权益等级 */
export type Plan = 'free' | 'pro' | 'lifetime';

export interface PlanLimits {
  maxProjects: number;
  /** 单张图纸最多多少颗豆子（不是边长） */
  maxBeads: number;
  exportWatermark: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: number;
  plan: Plan;
  limits: PlanLimits;
}

export interface Project {
  id: string;
  name: string;
  kind: string;
  gridSize: string | null;
  palette: string | null;
  thumbnailKey: string | null;
  /** 列表缩略图（调色板+索引，见 src/lib/preview.ts） */
  preview: PreviewPayload | null;
  isPublic?: boolean;
  shareCode?: string | null;
  publishedAt?: number | null;
  createdAt: number;
  updatedAt: number;
  /** 分享时填的联系方式（微信 / QQ / 邮箱），未填为 null */
  contact?: string | null;
  data?: unknown;
}

/** 画廊卡片：只有缩略图，不携带整张网格 */
export interface GalleryItem {
  id: string;
  name: string;
  gridSize: string | null;
  palette: string | null;
  preview: PreviewPayload | null;
  colorCount: number;
  shareCode: string | null;
  isPublic: boolean;
  publishedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface GalleryPage {
  items: GalleryItem[];
  hasMore: boolean;
  nextCursor: number | null;
  filter: string;
}

export interface Subscription {
  id: string;
  plan: Plan;
  status: string;
  provider: string | null;
  provider_order_id: string | null;
  expires_at: number | null;
  created_at: number;
  updated_at: number;
}

/** 接口错误：带上 HTTP 状态码和后端返回的错误码，方便界面区分「没登录」和「服务器炸了」 */
export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }

  /** 登录态失效 → 调用方应该清 token 并回到未登录态 */
  get isAuthError(): boolean {
    return this.status === 401;
  }

  /** 网络层失败（离线、DNS、被墙、Worker 未部署） */
  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

// ---------------- token 存取 ----------------

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null; // 隐私模式 / 存储被禁用
  }
}

export function setToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* 忽略 */
  }
}

export function clearToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* 忽略 */
  }
}

// ---------------- 底层请求 ----------------

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** 覆盖默认的登录态 */
  auth?: boolean;
  /** 指定要用的 token（管理后台用独立的 token，不占用用户登录态） */
  token?: string;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, token, signal } = options;
  const headers: Record<string, string> = {};

  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token !== undefined) {
    if (token) headers['Authorization'] = `Bearer ${token}`;
  } else if (auth) {
    const userToken = getToken();
    if (userToken) headers['Authorization'] = `Bearer ${userToken}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (e) {
    // 网络层失败：区分主动 abort 和真的连不上
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new ApiError('请求已取消', 0, 'aborted');
    }
    throw new ApiError(
      '无法连接服务器，请检查网络后重试',
      0,
      'network_error'
    );
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const payload = (data ?? {}) as { error?: string; message?: string };
    const code = payload.error || 'http_error';
    const message = payload.message || payload.error || `请求失败（${res.status}）`;
    // 401 时清掉对应的登录态：用户态清用户 token，管理态清管理 token
    if (res.status === 401) {
      if (token !== undefined) clearAdminToken();
      else clearToken();
    }
    throw new ApiError(message, res.status, code);
  }

  // 200 但响应体不是 JSON 时（例如静态托管把 /api 兜底成 404.html、网关回了 HTML 错误页），
  // data 会是 null，调用方一解构就 TypeError 白屏。改成抛 ApiError，页面走既有的错误态。
  if (data === null) {
    throw new ApiError('服务器返回了无法解析的内容', res.status, 'bad_response');
  }

  return data as T;
}

// ---------------- 接口封装 ----------------

export interface HealthResult {
  ok: boolean;
  env: string;
  time: string;
  tables: string[];
  dbOk: boolean;
}

/** 健康检查：用于判断后端是否可用（不携带 token） */
export function checkHealth(signal?: AbortSignal): Promise<HealthResult> {
  return request<HealthResult>('/api/health', { auth: false, signal });
}

export function register(email: string, password: string, displayName?: string) {
  return request<{ token: string; user: UserProfile }>('/api/auth/register', {
    method: 'POST',
    auth: false,
    body: { email, password, displayName },
  });
}

export function login(email: string, password: string) {
  return request<{ token: string; user: UserProfile }>('/api/auth/login', {
    method: 'POST',
    auth: false,
    body: { email, password },
  });
}

export function logout() {
  return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }).finally(clearToken);
}

export function fetchMe() {
  return request<{ user: UserProfile }>('/api/auth/me');
}

/** 修改密码：必须提供当前密码（拿到 token 的人不能静默改密） */
export function changePassword(currentPassword: string, newPassword: string) {
  return request<{ ok: boolean }>('/api/auth/password', {
    method: 'POST',
    body: { currentPassword, newPassword },
  });
}

/**
 * 注销账号：真删，不可撤销，所以要带密码二次确认。
 *
 * 注意后端在「密码不正确」时返回 400 而不是 401 —— 401 会触发上面的
 * clearToken()，用户会被当场踢下线，这里只是密码打错不该有这种副作用。
 */
export function deleteAccount(password: string) {
  return request<{ ok: boolean }>('/api/auth/account', {
    method: 'DELETE',
    body: { password },
  });
}

export function listProjects(limit = 50) {
  return request<{ projects: Project[]; plan: Plan; limits: PlanLimits }>(
    `/api/projects?limit=${limit}`
  );
}

export function getProject(id: string) {
  return request<{ project: Project }>(`/api/projects/${id}`);
}

export interface ProjectPayload {
  name?: string;
  kind?: string;
  gridSize?: string;
  palette?: string;
  data?: unknown;
  /** 用 buildPreview() 生成；不传后端就不存缩略图 */
  preview?: PreviewPayload | null;
  thumbnailKey?: string;
}

export function createProject(payload: ProjectPayload) {
  return request<{ project: Project }>('/api/projects', { method: 'POST', body: payload });
}

export function updateProject(id: string, payload: Partial<ProjectPayload>) {
  return request<{ ok: boolean; id: string }>(`/api/projects/${id}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function deleteProject(id: string) {
  return request<{ ok: boolean }>(`/api/projects/${id}`, { method: 'DELETE' });
}

/**
 * 发布/取消发布到画廊；首次调用会生成分享码，之后重复调用不换码。
 * 私密作品传 lock=true 时会返回带口令段的完整分享码（fullShareCode）。
 */
export function publishProject(
  id: string,
  isPublic: boolean,
  lock = false,
  /**
   * 可选的联系方式。传字符串＝写入，传 null＝清空，**不传＝保持库里的原值**
   * （服务端按字段是否存在判断），所以切换公开/私密时不用把联系方式一起带上。
   */
  contact?: string | null
) {
  const body: Record<string, unknown> = { isPublic, lock };
  if (contact !== undefined) body.contact = contact;
  return request<{
    shareCode: string;
    fullShareCode: string;
    isPublic: boolean;
    publishedAt: number;
    passwordRequired: boolean;
    contact: string | null;
  }>(`/api/projects/${id}/share`, { method: 'POST', body });
}

export function unpublishProject(id: string) {
  return request<{ ok: boolean }>(`/api/projects/${id}/share`, { method: 'DELETE' });
}

export function listGallery(filter: 'all' | 'public' | 'private', cursor?: number | null, limit = 24) {
  const qs = new URLSearchParams({ filter, limit: String(limit) });
  if (cursor) qs.set('cursor', String(cursor));
  return request<GalleryPage>(`/api/gallery?${qs.toString()}`);
}

/** 按分享码取回完整图纸（公开/私密都可，凭码即授权） */
export function getSharedProject(code: string) {
  return request<{ project: Project & { data: unknown } }>(
    `/api/share/${encodeURIComponent(code.trim().toUpperCase())}`,
    { auth: false }
  );
}

/** 画廊作品详情（只对公开作品开放） */
export interface GalleryWork extends GalleryItem {
  author: string | null;
  /** 作者留下的联系方式（微信 / QQ / 邮箱），未填为 null */
  contact: string | null;
}

export function getGalleryWork(id: string) {
  return request<{ work: GalleryWork }>(`/api/gallery/${encodeURIComponent(id)}`, { auth: false });
}

export function fetchPlans() {
  return request<{ plans: (PlanLimits & { id: Plan })[] }>('/api/billing/plans', { auth: false });
}

// ---------------- 管理后台 ----------------

const ADMIN_TOKEN_KEY = 'perler.admin.token';

export function getAdminToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {
    /* 忽略 */
  }
}

export function clearAdminToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    /* 忽略 */
  }
}

export function adminLogin(password: string) {
  return request<{ ok: boolean; token: string; expiresAt: number }>('/api/admin/login', {
    method: 'POST',
    auth: false,
    body: { password },
  });
}

export function adminSession() {
  return request<{ ok: boolean }>('/api/admin/session', {
    auth: false,
    token: getAdminToken() || '',
  });
}

export interface AdminStats {
  users: number;
  projects: number;
  published: number;
  hidden: number;
  newThisWeek: number;
}

export function adminStats() {
  return request<{ stats: AdminStats }>('/api/admin/stats', { token: getAdminToken() || '' });
}

/** 某一天的汇总（只包含有数据的天，没访问的日子不会出现） */
export interface AdminUsageDaily {
  day: string;
  visitors: number;
  sessions: number;
  minutes: number;
}

export interface AdminUsageModule {
  key: string;
  label: string;
  ms: number;
  minutes: number;
  /** 占总时长的比例，0~1 */
  share: number;
  /** 进入次数 */
  enters: number;
  /** 平均每次进入停留多少秒 —— 比总时长更能说明这个模块好不好用 */
  avgSeconds: number;
}

export interface AdminUsage {
  ok: boolean;
  retentionDays: number;
  range: { days: number; from: string; to: string };
  totals: {
    visitors: number;
    sessions: number;
    minutes: number;
    avgMinutes: number;
    /** 有使用的会话里，真的导出过图纸的比例 */
    downloadRate: number;
  };
  daily: AdminUsageDaily[];
  modules: AdminUsageModule[];
  actions: Array<{ key: string; label: string; count: number }>;
  devices: Array<{ device: string; sessions: number }>;
}

/**
 * 使用情况统计。
 * visitors 是「按浏览器去重的设备数」不是人数，sessions 是会话数，两者差 2~3 倍属正常。
 */
export function adminUsage(days = 30) {
  return request<AdminUsage>(`/api/admin/usage?days=${days}`, { token: getAdminToken() || '' });
}

export interface AdminProject {
  id: string;
  name: string;
  kind: string;
  gridSize: string | null;
  palette: string | null;
  shareCode: string | null;
  isPublic: boolean;
  isHidden: boolean;
  publishedAt: number | null;
  createdAt: number;
  updatedAt: number;
  ownerEmail: string | null;
  beadCount: number;
}

export function adminListProjects(q = '', limit = 50, offset = 0) {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (q) qs.set('q', q);
  return request<{ items: AdminProject[]; limit: number; offset: number }>(
    `/api/admin/projects?${qs.toString()}`,
    { token: getAdminToken() || '' }
  );
}

// ---------------- 反馈（游客可提交，只有管理员能看） ----------------

export type FeedbackCategory = 'bug' | 'feature' | 'data' | 'other';
export type FeedbackStatus = 'new' | 'read' | 'replied' | 'closed';

/** 截图（前端已压缩；裸 base64，不带 data: 前缀） */
export interface FeedbackImageInput {
  data: string;
  mime: string;
  width?: number;
  height?: number;
}

export interface FeedbackInput {
  content: string;
  /** 选填；填了管理员才能回复你 */
  email?: string;
  category?: FeedbackCategory;
  pageUrl?: string;
  /** 蜜罐字段，前端永远留空，只有脚本会填 */
  website?: string;
  /** 截图，最多 3 张 */
  images?: FeedbackImageInput[];
}

/**
 * 提交反馈 —— **不需要登录**。
 *
 * 带不带用户 token 都行：带了就关联到账号，不带就是游客反馈。
 */
export function submitFeedback(input: FeedbackInput) {
  return request<{ ok: boolean; id: string; images?: number }>('/api/feedback', {
    method: 'POST',
    body: input,
  });
}

/** 截图元数据（列表里只给这些，二进制要单独取） */
export interface AdminFeedbackImage {
  id: string;
  feedbackId: string;
  mime: string;
  byteSize: number;
  width: number | null;
  height: number | null;
}

export interface AdminFeedback {
  id: string;
  userId: string | null;
  email: string | null;
  category: FeedbackCategory;
  content: string;
  pageUrl: string | null;
  userAgent: string | null;
  status: FeedbackStatus;
  reply: string | null;
  repliedAt: number | null;
  createdAt: number;
  updatedAt: number;
  /** 是否登录用户提交 */
  fromRegistered: boolean;
  /** 用户随反馈上传的截图（元数据） */
  images: AdminFeedbackImage[];
}

export function adminListFeedback(status = '', limit = 50, offset = 0) {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (status) qs.set('status', status);
  return request<{
    feedback: AdminFeedback[];
    counts: Record<string, number>;
    total: number;
  }>(`/api/admin/feedback?${qs.toString()}`, { token: getAdminToken() || '' });
}

export function adminUpdateFeedback(
  id: string,
  patch: { status?: FeedbackStatus; reply?: string }
) {
  return request<{ ok: boolean; feedback: AdminFeedback | null }>(
    `/api/admin/feedback/${id}`,
    { method: 'PATCH', body: patch, token: getAdminToken() || '' }
  );
}

export function adminDeleteFeedback(id: string) {
  return request<{ ok: boolean }>(`/api/admin/feedback/${id}`, {
    method: 'DELETE',
    token: getAdminToken() || '',
  });
}

/**
 * 取反馈截图，返回可直接给 <img src> 用的 object URL。
 *
 * 为什么不直接把接口地址写进 src：管理端鉴权走 Authorization 头，而 <img> 发不出
 * 自定义头。所以先带 token fetch 成 blob，再 createObjectURL。
 * 调用方负责在不需要时 URL.revokeObjectURL，否则会漏内存。
 */
export async function fetchAdminFeedbackImage(feedbackId: string, imageId: string): Promise<string> {
  const token = getAdminToken() || '';
  const res = await fetch(
    `${API_BASE}/api/admin/feedback/${encodeURIComponent(feedbackId)}/images/${encodeURIComponent(imageId)}`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} }
  );
  if (!res.ok) {
    const status = res.status;
    let message = '截图加载失败';
    try {
      const body = (await res.json()) as { message?: string };
      if (body?.message) message = body.message;
    } catch {
      /* 非 JSON 错误体 */
    }
    throw new ApiError(message, status, 'image_fetch_failed');
  }
  return URL.createObjectURL(await res.blob());
}

export function adminListUsers(limit = 50) {
  return request<{
    items: {
      id: string;
      email: string;
      displayName: string | null;
      createdAt: number;
      projectCount: number;
    }[];
  }>(`/api/admin/users?limit=${limit}`, { token: getAdminToken() || '' });
}

export function adminSetVisibility(id: string, isPublic: boolean) {
  return request<{ ok: boolean }>(`/api/admin/projects/${id}/visibility`, {
    method: 'POST',
    token: getAdminToken() || '',
    body: { isPublic },
  });
}

export function adminSetHidden(id: string, hidden: boolean) {
  return request<{ ok: boolean }>(`/api/admin/projects/${id}/hidden`, {
    method: 'POST',
    token: getAdminToken() || '',
    body: { hidden },
  });
}

export function adminDeleteProject(id: string) {
  return request<{ ok: boolean }>(`/api/admin/projects/${id}`, {
    method: 'DELETE',
    token: getAdminToken() || '',
  });
}

export function fetchSubscription() {
  return request<{ plan: Plan; limits: PlanLimits; subscriptions: Subscription[] }>(
    '/api/billing/subscription'
  );
}
