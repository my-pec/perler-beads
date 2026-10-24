'use client';

import { useEffect } from 'react';

/**
 * next-pwa 5.6 与 Next 15 App Router 组合时不会自动注入注册脚本，
 * 结果是 public/sw.js 生成了却没人注册。这里手动注册，恢复离线/可安装能力。
 */
export default function PwaRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV === 'development') return;

    const register = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
        console.warn('Service worker 注册失败:', err);
      });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register);
      return () => window.removeEventListener('load', register);
    }
  }, []);

  return null;
}
