'use client';

import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function InstallPWA({ hideOnMobile = false }: { hideOnMobile?: boolean }) {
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
  return (
    <button
      className={`fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-50 h-12 w-12 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-purple-500 to-blue-500 text-sm text-white shadow-lg transition-all duration-200 hover:scale-105 hover:shadow-xl lg:right-6 lg:bottom-6 lg:h-auto lg:w-auto lg:px-6 lg:py-3 lg:text-base ${
        hideOnMobile ? 'hidden' : 'flex'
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