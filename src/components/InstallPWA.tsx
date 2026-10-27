'use client';

import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function InstallPWA({
  hideOnMobile = false,
  variant = 'floating',
}: {
  hideOnMobile?: boolean;
  /** floating：右下角悬浮圆钮；inline：跟着内容排的普通按钮（放进「更多信息」里用） */
  variant?: 'floating' | 'inline';
}) {
  const [supportsPWA, setSupportsPWA] = useState(false);
  const [promptInstall, setPromptInstall] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    const handler = (e: BeforeInstallPromptEvent) => {
      e.preventDefault();
      console.log('PWA 安装提示已准备');
      setSupportsPWA(true);
      setPromptInstall(e);
    };

    window.addEventListener('beforeinstallprompt', handler as EventListener);

    // 检查是否已安装
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    return () => window.removeEventListener('beforeinstallprompt', handler as EventListener);
  }, []);

  const onClick = async (evt: React.MouseEvent) => {
    evt.preventDefault();
    if (!promptInstall) {
      return;
    }
    promptInstall.prompt();
    const { outcome } = await promptInstall.userChoice;
    if (outcome === 'accepted') {
      setPromptInstall(null);
      setSupportsPWA(false);
    }
  };

  if (isInstalled) {
    return null;
  }

  if (!supportsPWA) {
    return null;
  }

  // 移动端抬到底部标签栏之上；工作台有底栏且内容密集，移动端直接不显示，避免遮住面板
  // 手机上限宽成圆形图标按钮，避免横条压住页面里的按钮和文字（320px 屏尤其明显）
  //
  // 2026-10-28：首页手机上不再挂浮钮 —— 它会正好压住「上传图片 / 导入底稿」那张卡片
  // （用户反馈「两个按钮重叠」）。首页改成把 inline 版放进「更多信息」折叠区；
  // hideOnMobile 现在是 hidden lg:flex，桌面端仍然保留右下角那颗胶囊。
  if (variant === 'inline') {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-2xl border border-gray-900/10 bg-white/60 text-xs font-medium text-gray-700 transition-colors hover:bg-white/90 dark:border-white/10 dark:bg-white/[0.06] dark:text-gray-200 dark:hover:bg-white/[0.12]"
      >
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m0 0l-4-4m4 4l4-4M5 12h14" />
        </svg>
        安装到桌面（离线也能用）
      </button>
    );
  }

  return (
    <button
      className={`fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+1rem)] z-50 h-12 w-12 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-purple-500 to-blue-500 text-sm text-white shadow-lg transition-all duration-200 hover:scale-105 hover:shadow-xl lg:right-6 lg:bottom-6 lg:h-auto lg:w-auto lg:px-6 lg:py-3 ${
        hideOnMobile ? 'hidden lg:flex' : 'flex'
      }`}
      onClick={onClick}
      aria-label="安装应用"
    >
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m0 0l-4-4m4 4l4-4M5 12h14" />
      </svg>
      <span className="hidden lg:inline">安装应用</span>
    </button>
  );
}