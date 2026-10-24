'use client';

/**
 * 登录态 hook：把 API 客户端的账号能力包成 React 状态。
 *
 * 关键约束：后端不可用时**绝不能**阻塞页面。站点的核心功能是纯前端的，
 * 这里的任何失败都只体现在「登录按钮显示离线」上，不影响出图和导出。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  UserProfile,
  checkHealth,
  clearToken,
  fetchMe,
  getToken,
  login as apiLogin,
  logout as apiLogout,
  register as apiRegister,
  setToken,
} from '../lib/api';

export interface AccountState {
  /** 当前用户；未登录为 null */
  user: UserProfile | null;
  /** 是否正在做首次会话恢复 */
  loading: boolean;
  /** 后端是否可达 */
  backendOnline: boolean;
  /** 登录/注册过程中的错误信息 */
  error: string | null;
  /** 正在提交表单 */
  submitting: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  register: (email: string, password: string, displayName?: string) => Promise<boolean>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  clearError: () => void;
}

export function useAccount(): AccountState {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [backendOnline, setBackendOnline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // 会话恢复 + 后端探活
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const health = await checkHealth();
        if (!cancelled && health?.ok) setBackendOnline(true);
      } catch {
        if (!cancelled) setBackendOnline(false);
      }

      if (!getToken()) {
        if (!cancelled) setLoading(false);
        return;
      }

      try {
        const res = await fetchMe();
        if (!cancelled) setUser(res.user);
      } catch {
        // token 失效在 api 客户端里已经清掉了，这里只需回到未登录态
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiLogin(email, password);
      setToken(res.token);
      setUser(res.user);
      setBackendOnline(true);
      return true;
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : '登录失败，请稍后再试';
      setError(msg);
      return false;
    } finally {
      setSubmitting(false);
    }
  }, []);

  const register = useCallback(async (email: string, password: string, displayName?: string) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRegister(email, password, displayName);
      setToken(res.token);
      setUser(res.user);
      setBackendOnline(true);
      return true;
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : '注册失败，请稍后再试';
      setError(msg);
      return false;
    } finally {
      setSubmitting(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } catch {
      /* 后端不可达也要能退出本地登录态 */
    } finally {
      clearToken();
      setUser(null);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      return;
    }
    try {
      const res = await fetchMe();
      setUser(res.user);
      setBackendOnline(true);
    } catch {
      setUser(null);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    user,
    loading,
    backendOnline,
    error,
    submitting,
    login,
    register,
    logout,
    refresh,
    clearError,
  };
}
