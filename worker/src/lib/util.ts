/**
 * 通用小工具：ID 生成、时间戳、错误响应。
 */
import { randomToken } from './auth';

/** 业务主键：带前缀的时间有序 ID，方便排序和排查 */
export function newId(prefix: string): string {
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}${randomToken(6)}`;
}

export function now(): number {
  return Date.now();
}

export function isoNow(): string {
  return new Date().toISOString();
}

/** 统一错误响应 */
export function fail(c: any, status: number, code: string, message?: string) {
  return c.json({ error: code, message: message ?? code }, status);
}

/** 简单的邮箱格式校验（够用即可，不追求 RFC 完全合规） */
export function isEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}
