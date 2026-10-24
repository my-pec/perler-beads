# 自部署上线清单（基于七卡瓦 perler-beads / AGPL-3.0）

本目录已经过一轮"可自有部署"改造，下面是**仍需你决策或补齐**的事项，以及已经处理掉的部分。

---

## 一、已经处理掉的部分（可直接用）

| 项 | 处理方式 | 位置 |
| --- | --- | --- |
| 非本地域名被强制跳转到 `perlerbeadsold.zippland.com` | 已删除该重定向逻辑 | `src/app/page.tsx`（原 1113-1156 行区域，已替换为注释说明） |
| 每次进页面弹"专业工作台已上线" | 改为配置开关，默认关闭 | `src/config/brand.ts` → `showProWorkbenchModal` |
| 捐赠入口 / 收奶茶按钮与二维码 | 默认关闭 | `brand.ts` → `showDonation` |
| Vercel Analytics（自托管时必然报错） | 已从 `layout.tsx` 移除 | `src/app/layout.tsx` |
| 导出图纸带作者 logo / 二维码 / "小红书@七卡瓦"水印 | 改为品牌配置，导出图保留 AGPL 来源说明 | `src/utils/imageDownloader.ts`、`brand.ts` |
| 页面/manifest/标题/页脚的"七卡瓦"字样 | 集中到 `brand.ts` 一处修改 | `brand.ts`、`layout.tsx`、`public/manifest.json` |
| **默认"颜色合并阈值 30"会把照片压成 4 色**（Oklab×100 语义） | 默认值改为 0 | `src/app/page.tsx` → `similarityThreshold` |
| 超大照片直接按原分辨率建画布，易卡死浏览器 | 采样前把原图缩到最长边 2000px；上传 >25MB 提示 | `page.tsx`（`pixelateImage` / `processFile`） |
| next-pwa 与 Next 15 App Router 不兼容导致 SW 不注册 | 新增 `PwaRegister` 手动注册 `/sw.js` | `src/components/PwaRegister.tsx` |

已验证（2026-10-24，本地生产构建）：
`npm ci` → `npm run build` → `npm start` 全通过；上传鹦鹉图 → 58×58 → 3364 颗 → 导出 PNG 正常（见 `verify-export-58.png`）；PWA 可安装（页面出现"安装应用"按钮）。

已验证（2026-10-25，**静态导出模式**，即 Cloudflare Pages / Vercel 静态托管的实际形态）：
`npm run build`（`output:"export"`）→ `out/` 55 个文件 / 1.56 MB；
本地静态服务器（复刻 Cloudflare 的 URL 规则）实测 `/`、`/focus`、`/sw.js`、`/manifest.json`、`/_headers` 全部 200；
浏览器实测：上传 1024×1024 图 → 100×100 网格 → 75 色 → 导出 `bead-grid-100x100-keys-palette_MARD.png`（3288×5659，2.05 MB，sharp 独立解码校验通过，含逐格色号、四边坐标、用量统计、AGPL 来源署名，无作者二维码）；
Service Worker 在静态模式下正常注册（scope = 根路径）。

已验证（2026-10-25，**线上 Cloudflare Pages**，`https://pindou-tuyang.pages.dev`）：
部署成功（production / main 分支）；线上逐条校验 precache 清单 37/37 全部 200；
浏览器实测 SW `active: "activated"`、`navigator.serviceWorker.controller === true`、
precache 缓存 37 条、`start-url` 缓存里存着首页 HTML（断网回落路径成立）。
中途修掉一个线上必踩的坑：precache 清单里有 404 会让整个 SW 安装失败（详见 `KNOWN-ISSUES.md` T-19）。

---

## 二、必须你决策的三件事

### 1. 许可：AGPL-3.0 是硬门槛
- 内部/自己团队使用：没问题。
- 公网提供服务（哪怕免费）：AGPL-3.0 §13 要求**向网络用户提供完整对应源码**。做法二选一：
  - 页面底部"开源仓库"链接指向你自己的 fork 仓库（已默认指向上游，`brand.ts` → `sourceLinks` 改成你的仓库地址）；
  - 或在站点放一个"下载本服务源码"页面。
- **闭源包装售卖：不允许**。上游 LICENSE 里的"开源共创声明"明确写着"请勿将本项目代码恶意抄袭后包装为闭源商业产品"。你之前的目标（闭源商业售卖）在这份代码上走不通——要做闭源商业产品，底座请换 豆格工坊（Apache-2.0）或 BeadRelief（MIT）。

### 2. 品牌：填 `src/config/brand.ts`
```ts
name: '拼豆图纸生成器',   // 你的品牌名
product: '拼豆底稿生成器',
siteUrl: 'https://example.com',  // 你的站点地址
sourceNote: '基于七卡瓦拼豆底稿生成器 (AGPL-3.0) 修改', // 导出图纸底部署名
showQrInExport: false,   // 想在图纸上放自己的二维码时置 true，并把 qrImageSrc 换成你的图
```
同时需要替换的静态资源：`public/icon-*.png`（PWA 图标）、`public/manifest.json`（已改文字）、`src/app/favicon.ico`、以及 `public/website_qrcode.png`（如启用自己的二维码）。

### 3. 域名与合规
- 域名 + HTTPS：建议 Nginx / Caddy 反代 `127.0.0.1:3000`，或直接 Cloudflare Tunnel。
- **中国大陆服务器必须做 ICP 备案**，否则 80/443 端口会被拦。
- 用户上传的图片全程在浏览器本地处理，**服务端不落盘、不存储**，这是隐私优势，写进产品说明即可。

---

## 三、部署方式（三选一）

### A. Node 直跑（最省事）
```bash
node -v            # 需 Node 20/22 LTS
npm ci
npm run build
npm start          # 监听 3000，生产模式
```
Nginx 反代示例见 `deploy/nginx.conf`。

### B. Docker
```bash
docker build -t perler-beads .
docker run -d -p 3000:3000 --name perler-beads perler-beads
```

### C. 纯静态托管（零运维成本，推荐自用/内网）
本项目全部计算在浏览器端完成，可以导成静态站点丢到任意 CDN/对象存储：
```ts
// next.config.ts
const nextConfig: NextConfig = {
  output: 'export',
  images: { unoptimized: true },   // next/image 在静态导出下必须关掉
};
```
```bash
npm run build && npx serve out   # out/ 目录直接上传
```
注意：静态导出后 PWA 仍可用，但 `next/image` 的图片优化失效（已默认关闭，不影响功能）。

### D. 免费托管（"给个地址就能打开"）

> 结论依据见官方文档，核实时间 2026-10-24。

#### D-1 Cloudflare Pages 免费版 —— **推荐**

| 项 | 免费额度 |
| --- | --- |
| 构建次数 | 500 次/月 |
| 站点数 / 自定义域名 | 100 个 / 每项目 100 个 |
| 文件数 / 单文件大小 | 20,000 个（拖拽上传 1,000 个）/ 25 MiB |
| 静态资源请求 | **不限量** |
| SSL | 自动签发 |
| 商业用途 | 官方无禁止条款 ✅ |

本项目静态导出实测（2026-10-25）：**55 个文件 / 1.56 MB**，远低于限制。

**本项目已备好的工具链**（新增文件）：

| 文件 | 作用 |
| --- | --- |
| `scripts/deploy-cloudflare.cjs` | 一键部署：切静态导出 → 构建 → 本地自检 → 上传 → 还原配置 |
| `scripts/serve-static.cjs` | 本地预览 `out/`（用 Cloudflare 的 URL 规则，方便对照） |
| `scripts/cf-accounts.cjs` | 列出当前 token 能访问的 Cloudflare 账号（名字 + Account ID） |
| `public/_headers` | Cloudflare Pages 缓存头（sw.js 不缓存、/_next/static 长缓存）+ 安全头 |
| `package.json` → `npm run deploy:cf` | 上面脚本的快捷入口 |

##### 路径 A：Wrangler CLI 直传（推荐）

**先准备凭证（二选一，推荐 API Token）**

**A-1 API Token（不走浏览器，国内最稳）**
1. 打开 <https://dash.cloudflare.com/profile/api-tokens>
2. `Create Token` → `Create Custom Token` → 填这些权限：

   | 资源 | 权限 | 必要性 |
   | --- | --- | --- |
   | Account | Cloudflare Pages | Edit | 必须（建项目、传文件） |
   | Account | Workers Scripts | Edit | 建议（Pages 走 Workers 平台） |
   | Account | Account Settings | Read | 建议（读账号信息） |
   | User | User Details | Read | 建议 |
   | Zone | Zone | Read | 绑自定义域名时需要 |

3. `Generate token` → 复制那串 token
4. 在项目根目录建 `.env` 文件，写一行（`.env` 已被 `.gitignore` 的 `.env*` 忽略，不会误提交）：

   ```
   CLOUDFLARE_API_TOKEN=你的token
   ```

5. 确认这个 token 落在哪个账号下（一个 token 可能覆盖多个账号，建 token 时要选对）：

   ```bash
   node scripts/cf-accounts.cjs
   #   → 列出该 token 能访问的所有账号：账号名 / Account ID / 类型 / 创建时间
   ```

**A-2 浏览器 OAuth**
```bash
npx wrangler@4 login
```
浏览器跳到 Cloudflare 授权页后，**要把页面上的权限全部勾上，再点最下面的 `Allow` / `授权`**。
点取消、直接关页面、或账号只是成员身份，都会返回 `access_denied`，wrangler 报的就是
`Consent denied. You must grant consent to Wrangler in order to login.`
（本机 2026-10-25 第一次登录就是这么失败的：日志 `wrangler-2026-10-24_16-27-35_059.log`，
`errorType: UserError / user oauth consent denied`）

**然后部署**

```bash
# 一键部署（项目名只能用小写字母/数字/连字符，它决定线上地址）
cd D:\git\my-project\zippland-perler-beads
npm run deploy:cf -- my-perler-site
#    → https://my-perler-site.pages.dev

# 只想先验证产物不实际上传：
npm run deploy:cf:dry
```

脚本内部会依次完成：

1. **认证自检**：`npx wrangler@4 whoami`，没登录就直接退出并打印上面那套凭证指引（不会白跑一次构建）
2. 备份 `next.config.ts` → 临时注入 `output: "export"` + `images: { unoptimized: true }`
3. `npm run build` → 产物在 `out/`
4. 起一个本地静态服务器自检 `/`、`/focus`、`/sw.js`、`/manifest.json`、`/icon-192x192.png`，
   任一非 200 直接中止；`/_headers` 必须返回 **404**（复刻 Cloudflare 平台消费的行为）
5. **precache 清单校验**：解析 `out/sw.js` 里的 workbox 清单，逐条请求本地服务器，
   任何一条不是 200 就**中止部署**并打印是哪几条（这是"线上 SW 装不上"的元凶，见 `KNOWN-ISSUES.md` T-19）
6. `npx wrangler@4 pages deploy out --project-name=<名> --branch=main`
7. 无论成功失败都把 `next.config.ts` 原样还原（备份文件用完即删）

> 脚本会优先读环境变量 `CLOUDFLARE_API_TOKEN`，没有再读项目根目录的 `.env`。
> `CLOUDFLARE_API_TOKEN` 的优先级高于 OAuth 登录状态（wrangler 源码 `hasEnvCredentials()` 判定）。

> **⚠️ 以后从 `public/` 删文件，务必同步维护 `next.config.ts` 的 `publicExcludes`。**
> 被 precache 的文件如果线上不存在，整个 Service Worker 会安装失败（离线能力和 PWA 安装全废）。
> 第 5 步会在上传前拦住你，但别等它报错才发现。

若不想用脚本，等价的裸命令：

```bash
node scripts/use-static-export.cjs on
npm run build
npx wrangler@4 pages deploy out --project-name=my-perler-site --branch=main
node scripts/use-static-export.cjs off
```

##### 路径 B：Dashboard 拖拽上传（不想装 CLI）

1. 本地生成产物：`node scripts/use-static-export.cjs on && npm run build && node scripts/use-static-export.cjs off`
2. 把 `out/` 整个文件夹**压缩成 zip**（注意是压缩 out 里面的内容，不是压缩 out 这一层）
3. Cloudflare Dashboard → **Workers & Pages** → Create application → **Pages** → Upload assets → 拖入 zip
4. 填项目名 → 部署 → 得到 `https://<项目名>.pages.dev`

> 拖拽上传上限 1,000 个文件，本项目 55 个文件，安全。

##### 路径 C：Git 集成（以后想自动部署再用）

Cloudflare Pages → Create → Pages → **Connect to Git**，选仓库后设置：

| 配置项 | 值 |
| --- | --- |
| Framework preset | None |
| Build command | `npm ci && node scripts/use-static-export.cjs on && npm run build` |
| Build output directory | `out` |
| Environment variable | `NODE_VERSION` = `22` |

> ⚠️ 走 Git 路径**必须先把工作区改动 commit + push**，否则 `src/config/brand.ts`、`src/components/PwaRegister.tsx`、`public/_headers` 这些新文件不会上线。
> ⚠️ 构建机默认会访问 Google Fonts（`next/font/google`），见第四节「已知问题」第 1 条。

##### 绑定腾讯云域名

1. Cloudflare Pages → 你的项目 → **Custom domains** → Add a domain → 填 `www.你的域名.com` 或 `你的域名.com`
2. Cloudflare 会给你一条 CNAME 目标（如 `my-perler-site.pages.dev`）
3. 到**腾讯云 DNS 控制台**加一条 CNAME 记录：主机记录 `www`（或 `@`），记录值 = 上面那条 CNAME 目标，TTL 600
4. 等 Cloudflare 自动签发证书（通常几分钟，最长 24 小时）
5. 验证：`https://你的域名.com` 能打开，且地址栏是 🔒

> Cloudflare 会自动把域名的 DNS 托管切到自己名下（如果用 CNAME 方式，通常不需要改 NS）。如果不切 NS，Cloudflare 只能托管这个子域的证书，顶级域仍需在腾讯云解析。

##### 更新与回滚

- 每次 `npm run deploy:cf -- <项目名>` 都会生成一个新部署，Cloudflare Pages 默认保留**最近 10 个部署**，出错点 **Rollback** 即回退。
- ⚠️ Service Worker 缓存策略是 NetworkFirst（30 天），老用户可能短时间内拿不到新版本。`public/_headers` 已把 `sw.js` / `workbox-*.js` / `manifest.json` 设为不缓存，但浏览器端的 workbox 缓存条目仍需 30 天自然过期 —— 紧急发版时在 `next.config.ts` 的 `runtimeCaching` 里改 `maxAgeSeconds` 再构建。

#### D-2 Vercel Hobby 免费版 —— ⚠️ 有商业用途限制

**技术可行性：已实测通过（2026-10-24）。** 模拟 Vercel 构建流程（干净目录 → `npm ci` → `npm run build` → `npm start`）：
`npm ci` 625 包 37s → `Compiled successfully in 10.0s` → 7 个静态页全部生成 → 首页/sw.js/manifest.json/focus 全部 200。

已为 Vercel 做的适配：
| 项 | 处理 |
| --- | --- |
| `package-lock.json` registry 混杂 | 原 346 条 npmjs + 348 条 npmmirror → 已全部统一为 npmjs（integrity 哈希未变） |
| Node 版本 | `package.json` 加 `engines.node: "22.x"`，避免 Vercel 默认版本漂移 |
| 上传体积 | Vercel 默认已忽略 `node_modules`/`.next`/`.git`；另加 `.vercelignore` 排除 `out/`、`verify/`、日志等本地文件 |
| 缓存头 | `vercel.json` 已配：`/_next/static` 长缓存、`sw.js`/`manifest.json` 不缓存 |
| `next-pwa` | 构建时自动生成 `sw.js` + workbox 到 `public/`，实测正常 |
| `sharp` | 只在 `DonationModal` 用 `next/image` 且是字符串 src（非静态 import）→ 构建期不需要它，不装也不会挂 |

部署（CLI 路径，无需 GitHub）：
```bash
npm i -g vercel
cd D:\git\my-project\zippland-perler-beads
vercel            # 首次登录 + 选账号
vercel --prod     # 产出 https://xxx.vercel.app
```

> ⚠️ 走 GitHub 部署路径时，**必须先把工作区改动 commit + push**，否则 `src/config/brand.ts`、`src/components/PwaRegister.tsx` 这些新文件不会上线。

额度：100 GB 流量/月、100 万次函数调用、部署 100 次/天、项目 200 个、每项目 50 个域名
- **免费子域名 `xxx.vercel.app`**
- ⚠️ **官方原文**："Hobby teams are restricted to non-commercial personal use only. All commercial usage of the platform requires either a Pro or Enterprise plan."
  商业用途定义包含：向访客收费、广告、联盟营销。**但"接受捐赠"不算商业用途**
  → 一旦你要加广告 / 会员 / 付费功能，必须升 Pro（$20/用户/月）
- ⚠️ 官方 KB 明写：Vercel 在中国大陆**没有服务器和 CDN 节点**，`.vercel.app` 子域名会被阻断或限速 → **必须绑定自己的域名**才能在国内稳定访问（不是可选项）
- 流量也是真实约束：按本项目首屏 207 KB(gzip) 算，Hobby 的 100 GB/月 ≈ **48 万次首屏加载/月**，超了直接暂停
- 零配置部署 Next.js（`vercel.json` 已备好）

#### D-3 其他选项

| 平台 | 免费额度 | 商业用途 | 结论 |
| --- | --- | --- | --- |
| GitHub Pages | 100 GB/月（软上限） | ❌ **官方明文禁止**跑商业站点 | 排除 |
| 腾讯云 COS + CDN | 存储 50GB(个人)/1TB(企业)，**仅 180 天**，无免费流量包 | 允许 | 不是长期免费，排除 |
| 阿里云 OSS | 新用户 20GB + 2GB 流量，**一次性 3 个月** | 允许 | 不是长期免费，排除 |
| 腾讯云轻量服务器 | 需付费（约 ¥60-100/月） | 允许 | 需 ICP 备案，见 D-4 |

#### D-4 ICP 备案边界（判据是**服务器在哪**，不是域名后缀）

腾讯云官方文档原文：
- **需要备案**：域名解析指向**中国境内**服务器并开通 Web 服务
- **无需备案**：解析指向**非中国境内**服务器

所以：
- 用 Vercel / Cloudflare Pages（境外服务器）→ **不需要 ICP 备案**，`.com` 和 `.cn` 没区别
- 但域名必须完成**实名认证**（腾讯云注册后就要做）
- 公安联网备案是 ICP 备案**之后**才需要的那一步，走境外托管不涉及
- 如果以后要上境内 CDN 或境内服务器，才需要备案，周期约 7–25 天

---

## 四、已知问题与建议

| 问题 | 现状 | 建议 |
| --- | --- | --- |
| 构建时需要访问 Google Fonts（`next/font/google`） | 国内服务器构建会重试甚至失败 | 改成自托管字体，或在 `layout.tsx` 换成本地字体 |
| `npm ci` 时 sharp 的安装脚本被 npm 策略拦截 | 当前构建不受影响（只有捐赠码一张图走 `next/image`） | 生产机若要开图片优化，需 `npm rebuild sharp` 或换 Alpine 基础镜像并装 `libvips` |
| "一键去背景"只清除边界连通且颜色一致的区域 | 渐变背景清不掉（猫图实测只去掉 2430/3364 颗中的背景一部分） | 产品上引导用户先抠图再上传，或手动"去除杂色" |
| 颜色合并阈值 0–5 适合照片；>10 会出现杂色 | 已把默认改成 0 | 保留默认值，用户自行调 |
| `server.js`（3001 端口 HTTPS）需要自备证书 | 不需要 | 用 Nginx/Caddy 终止 TLS 即可，别用这个脚本 |
| PWA 缓存策略是 NetworkFirst（30 天） | 可用 | 上线后改版本要记得提升缓存版本号，否则老用户拿旧包 |
| precache 清单里有 404 会让线上 SW 装不上 | **已修**（`publicExcludes`/`buildExcludes` + 部署前逐条校验） | 见 `KNOWN-ISSUES.md` T-19；以后动 `public/` 记得同步维护 `publicExcludes` |

---

## 五、参考文件

- `src/config/brand.ts` —— 所有品牌/部署开关
- `BRAND-REGISTRY.md` —— **品牌素材登记表**（逐条待改清单，带 file:line 与优先级）
- `KNOWN-ISSUES.md` —— **技术问题登记表**（T-1~T-19，含优先级、修法、上线自检清单）
- `scripts/apply-selfhost-patch.cjs` —— 本轮改造的补丁脚本（幂等性一般，重复执行前先 `git checkout`）
- `scripts/deploy-cloudflare.cjs` —— **Cloudflare Pages 一键部署**（含构建后自检、precache 清单校验、配置自动还原）
- `scripts/serve-static.cjs` —— 本地静态预览（复刻 Cloudflare Pages 的 URL 规则）
- `scripts/cf-accounts.cjs` —— 列出当前 API Token 能访问的 Cloudflare 账号（名字 + Account ID）
- `scripts/use-static-export.cjs` —— 静态导出开关（on / off）
- `public/_headers` —— Cloudflare Pages 缓存与安全响应头
- `verify-home.png` / `verify-grid-58.png` / `verify-export-58.png` —— 改造后的实测截图
- `verify/cf-static-export.png` —— 静态导出模式下的导出图纸实测（3288×5659）
- `verify/cf-static-export-preview.png` —— 上一张的缩略预览
- `verify/` 目录 —— 改造前后对照截图（改造前：旧默认阈值 30 的塌色结果、旧导出图带作者水印）
