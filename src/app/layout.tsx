import type { Metadata, Viewport } from "next";
import { brand } from "../config/brand";
import PwaRegister from "../components/PwaRegister";
import ResourceGuard from "../components/ResourceGuard";
import "./globals.css";

export const metadata: Metadata = {
  // 品牌名 + 品类词两层，和参考站「七卡瓦拼豆底稿生成器 2.0 | …」同构
  title: `${brand.name} · ${brand.product} | Perler Beads Generator`,
  description: "上传图片，调整精细度，一键生成像素画图纸，简单实用的像素画生成工具",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: brand.name,
  },
  icons: {
    icon: [
      { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  // 全站固定浅色，所以不再按 prefers-color-scheme 分档：深色系统下浏览器状态栏也保持白底。
  // colorScheme: 'light' 输出 <meta name="color-scheme">，管的是滚动条与表单控件这些浏览器自带样式。
  themeColor: "#ffffff",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  // 让 env(safe-area-inset-*) 在 iOS 上真正生效，底栏与安装按钮才不会被 Home 指示条压住
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="">
      <body
        className="antialiased overflow-x-hidden bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100"
      >
        <ResourceGuard />
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
