import type { Metadata, Viewport } from "next";
import { brand } from "../config/brand";
import { Geist, Geist_Mono } from "next/font/google";
import PwaRegister from "../components/PwaRegister";
import ResourceGuard from "../components/ResourceGuard";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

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
  // 与页面实际底色一致：浅色纯白、深色 #0a0a0a（globals.css 的 body 背景）
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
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
        className={`${geistSans.variable} ${geistMono.variable} antialiased overflow-x-hidden bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100`}
      >
        <ResourceGuard />
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
