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
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, signal } = options;
  const headers: Record<string, string> = {};

  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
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
    if (res.status === 401) clearToken(); // 登录态过期，直接清掉
    throw new ApiError(message, res.status, code);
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

/** 发布/取消发布到画廊；首次调用会生成分享码，之后重复调用不换码 */
export function publishProject(id: string, isPublic: boolean) {
  return request<{ shareCode: string; isPublic: boolean; publishedAt: number }>(
    `/api/projects/${id}/share`,
    { method: 'POST', body: { isPublic } }
  );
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

export function fetchPlans() {
  return request<{ plans: (PlanLimits & { id: Plan })[] }>('/api/billing/plans', { auth: false });
}

export function fetchSubscription() {
  return request<{ plan: Plan; limits: PlanLimits; subscriptions: Subscription[] }>(
    '/api/billing/subscription'
  );
}
