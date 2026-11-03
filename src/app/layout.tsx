import type { Metadata, Viewport } from "next";
import { brand } from "../config/brand";
import { OG_IMAGES, abs } from "../lib/seo";
import PwaRegister from "../components/PwaRegister";
import ResourceGuard from "../components/ResourceGuard";
import StructuredData from "../components/seo/StructuredData";
import "./globals.css";

/**
 * 根 metadata 同时承担两件事：全站默认值（子路由不写就继承）+ 首页自己的元数据
 * （首页的 layout 就是根 layout）。其余路由在各自的 layout.tsx 里走 src/lib/seo.ts 的 pageSeo。
 */
/**
 * 把 brand.ts 里的验证 token 拼成 Next 的 `verification` 字段。
 *
 * 两条规则：
 *  1. **空值必须丢掉**：输出 `<meta name="x" content="">` 会被站长平台判成
 *     「验证内容错误」，比根本不输出更难排查。
 *  2. 具名键只放 Next 认识的（google / bing / yandex），其余一律走 `other`，
 *     键名直接沿用平台给的那个 name —— 见 brand.ts 里 `siteVerification.other` 的注释。
 */
function buildVerification(): Metadata["verification"] {
  const { google, bing, yandex, baidu, other } = brand.siteVerification;

  const named: Record<string, string> = {};
  if (google) named.google = google;
  if (bing) named.bing = bing;
  if (yandex) named.yandex = yandex;

  const others: Record<string, string> = {};
  if (baidu) others["baidu-site-verification"] = baidu;
  for (const [name, token] of Object.entries(other)) {
    if (token) others[name] = token;
  }

  return {
    ...named,
    ...(Object.keys(others).length ? { other: others } : {}),
  } as Metadata["verification"];
}

export const metadata: Metadata = {
  // K-02：所有相对地址（og:image 等）都以品牌域名解析，而不是当前请求的 host。
  metadataBase: new URL(brand.siteUrl),

  // 品牌名 + 品类词两层。B-05：英文尾巴从 <title> 摘掉了 —— 中文站的标题里
  // 挂一段英文既占字数又抢不到英文词，英文品类词改放 keywords 与 JSON-LD 的 alternateName。
  // template 读 brand.name，不在这里硬编码品牌名，否则换品牌要改的地方就不止 brand.ts。
  title: {
    default: `${brand.name} · ${brand.product}`,
    template: `%s | ${brand.name}`,
  },
  description: brand.description,
  keywords: brand.keywords,
  applicationName: `${brand.name} · ${brand.product}`,
  creator: brand.name,
  authors: [{ name: brand.name, url: brand.siteUrl }],

  // 绝对地址且带尾斜杠，与 sitemap 第一条逐字一致（见 src/lib/seo.ts 的 abs 注释）
  alternates: { canonical: abs("/") },

  openGraph: {
    type: "website",
    url: abs("/"),
    siteName: `${brand.name} · ${brand.product}`,
    locale: brand.ogLocale,
    images: OG_IMAGES,
  },
  twitter: { card: "summary_large_image" },

  // 百度/神马判断「这是移动版还是 PC 版」看这个；不写时它们只能靠响应式猜
  other: { "applicable-device": "pc,mobile" },

  // 站长平台验证 token。全部留空时不输出任何标签，所以可以先合代码、拿到 token 再填
  // （SEO-07 / D-7）。目前接了 google / bing / baidu / yandex 四个具名，
  // 搜狗 / 360 / 神马 / 头条走 brand.siteVerification.other 自由映射。
  verification: buildVerification(),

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
        {/* 站点级结构化数据：放在 body 起始处，静态导出时会烧进每个 out/*.html
            的原始字节，不执行 JS 的抓取器也能读到。 */}
        <StructuredData />
        <ResourceGuard />
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
