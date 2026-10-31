# 品牌素材登记表（BRAND-REGISTRY）

> 扫描对象：`D:\git\my-project\zippland-perler-beads`（上游：七卡瓦 / Zippland perler-beads）
> 首次扫描：2026-10-24　｜　复核扫描：2026-10-25（新增覆盖 `worker/` 后端 + 全文二次 grep）
> 扫描范围：全部受版本控制的文件（含新增 `worker/` 后端、`src/lib/api.ts`、`src/hooks/useAccount.ts`、`src/components/AccountPanel.tsx`），排除 `node_modules/`、`.next/`、`out/`、`.git/`、二进制图片
> 扫描方式：`git ls-files` 枚举 + 关键词 grep（七卡瓦 / Zippland / perlerbeadsold / perlerbeads.zippland / 小红书 / 卡瓦 / 专业工作台 / AlphaTest）
> 复核结论：`worker/` 后端与新增前端 API 客户端**零原项目品牌标识**；新增发现：专注页 `focus/page.tsx:486` 也有 `AlphaTest` 标记（见 C-22），以及 `page.tsx` 注释里残留的 七卡瓦 / perlerbeadsold 字样（见 C-20 更新）。

## 状态图例

| 标记 | 含义 |
|---|---|
| ✅ 已处理 | 已改成品牌配置项或已确认保留，无需再动 |
| ⬜ 待处理 | 需要你拍板或后续执行 |
| 🗑️ 建议删除 | 确认后可删文件 |
| ⚠️ 需注意 | 不删但要留意，或有个坑 |

---

## A. 图片与图标资源（文件级）

| ID | 资源 | 路径 | 判定 | 说明与处理动作 | 状态 |
|---|---|---|---|---|---|
| A-1 | 应用图标 192/256/384/512 | `public/icon-192x192.png` `icon-256x256.png` `icon-384x384.png` `icon-512x512.png` | ⬜ 可留/替换 | 马卡龙色珠子拼成的爱心，浅蓝底。作者自制，无「七卡瓦」字样。**留则整套不动；换则 4 张必须成套换** | ⬜ |
| A-2 | 浏览器标签图标 | `src/app/favicon.ico` | ⬜ 可留/替换 | 同一套爱心图标的 ico 版本。由 `layout.tsx` 的 `icons.icon` 间接引用 | ⬜ |
| A-3 | 站点二维码 | `public/website_qrcode.png` | 🗑️ 建议删除 | 作者站点码。**2026-10-25 解码实测指向 `https://perlerbeads.zippland.com/`（即上游「七卡瓦拼豆底稿生成器 2.0」站点）**。当前 `brand.showQrInExport=false`（`imageDownloader.ts:422` 已 `if` 门控）不绘制；`qrImageSrc` 仍指向它。若要启用导出二维码，请替换为自有站点码。已加入 `publicExcludes` | 🗑️ |
| A-4 | 赞赏码 | ~~`public/donation-qr.jpg`~~ → `public/donation-qr.png` | ✅ 已恢复（2026-10-31） | 旧图 2026-10-25 已 `git rm`。**2026-10-31 重新接入**：从微信赞赏码海报裁出 602×602 白底 PNG（去掉黑底/黄条/海报文案，保留中间青绿小图与右下角点赞——后者压着数据模块，抠掉会留洞）。入口：手机首屏赞赏条 + 页脚文字，桌面页脚按钮。⚠️ 那张码的定位图案是圆环不是标准方形，**jsQR 与 ZXing 均无法解码**，只有微信扫一扫认，文案必须写"用微信扫一扫"。详见 `project-donation-no-payment` 与章节 N | ✅ |
| A-5 | Next.js 脚手架图标 ×5 | `public/file.svg` `globe.svg` `next.svg` `vercel.svg` `window.svg` | 🗑️ 建议删除 | **全仓库零引用**（已 grep 确认），纯脚手架残留。已加入 `publicExcludes` | 🗑️ |
| A-6 | PWA 截图 ×2 | `public/screenshot-mobile.png` `public/screenshot-desktop.png` | ⚠️ 缺失 | **文件根本不存在**，但 `manifest.json` 引用了它们 → 见 `KNOWN-ISSUES.md` T-1 | ⚠️ |

---

## B. 代码里画出来的图形（无独立文件）

| ID | 图形 | 位置 | 判定 | 说明 | 状态 |
|---|---|---|---|---|---|
| B-1 | 页面顶部 16 颗珠子图标 | `src/app/page.tsx:2012-2030` | ✅ 可留 | 纯 div + CSS 的 4×4 彩色圆珠（带浮动动画）。**通用拼豆图形，不含任何品牌字样** | ✅ |
| B-2 | 导出图纸左上角 4×3 珠子 Logo | `src/utils/imageDownloader.ts:360-380` | ✅ 可留 | Canvas 画的圆角方块阵列。**通用图形，非专属标识** | ✅ |
| B-3 | 导出图纸右上角二维码位 | `src/utils/imageDownloader.ts:422-450` | ⬜ 待定 | 改造后该位置已空出。开关：`brand.showQrInExport` + `brand.qrImageSrc`。放自己的站点码就开 | ⬜ |
| B-4 | 页面装饰粒子/星光 | `src/app/page.tsx:2060-2128` | ✅ 可留 | 纯 CSS 动画装饰 | ✅ |

---

## C. 文字、署名与外链（真正需要拍板的部分）

| ID | 位置 | 当前内容 | 判定 | 处理动作 | 状态 |
|---|---|---|---|---|---|
| C-1 | 页面大标题 | `{brand.name}` | ⬜ 待填 | 当前为占位「拼豆图纸生成器」。**改 `src/config/brand.ts` 一个字段即可** | ⬜ |
| C-2 | 页面副标题 | `{brand.product}` | ⬜ 待填 | 当前为占位「拼豆底稿生成器」。原「（竖屏版）」已去掉 | ⬜ |
| C-3 | 标题后缀 | `{brand.edition}` | ✅ 可留 | 留空即不显示 | ✅ |
| C-4 | 页面 Slogan | **硬编码** `src/app/page.tsx:2130`「让像素创意属于每一个人」 | ⚠️ 需注意 | **没走 `brand.ts`**。`brand.tagline` 字段定义了但没人用。要换文案得改这一行，或顺手接上 `brand.tagline` | ⚠️ |
| C-5 | 页脚署名 | `src/app/page.tsx:4560` 页脚区 `{brand.name} · {brand.product} © {年}` | ✅ 已改 | 页脚只拼接品牌名、品类词与年份，不再附加任何说明 | ✅ |
| C-6 | 导出图纸主标题 | `src/utils/imageDownloader.ts:402` `ctx.fillText(brand.name, ...)` | ✅ 已改 | 已走 brand.ts | ✅ |
| C-7 | 导出图纸副标题 | `src/utils/imageDownloader.ts:409` **硬编码**「拼豆图纸生成工具」 | ⚠️ 需注意 | **没走 brand.ts**。改产品名时这里不会跟着变 | ⚠️ |
| C-8 | 导出图纸水印（标题栏） | `src/utils/imageDownloader.ts:628,655` `brand.sourceNote` | ✅ 已改 | 当前「豆格 · pindou.showai.online」，只做站点署名 | ✅ |
| C-9 | 导出图纸水印（统计区） | `src/utils/imageDownloader.ts:754,786` `brand.sourceNote` | ✅ 已改 | 同 C-8 | ✅ |
| C-10 | 完成打卡卡片署名 | `src/components/CompletionCard.tsx:256,369,385` `${brand.name}${brand.product}` | ✅ 已改 | 已走 brand.ts | ✅ |
| C-11 | 完成打卡卡片网址 | `src/components/CompletionCard.tsx:259,372,388` `brand.siteUrl` | ✅ 已改 | 已填 `https://pindou.showai.online`（2026-10-25 域名上线） | ✅ |
| C-12 | 页底链接行 | `src/app/page.tsx` → `brand.sourceLinks` + `brand.extraLinks` | ✅ 已处理 | `sourceLinks` 已置空，页底不再渲染任何外链 | ✅ |
| C-13 | 页面来源提示 | `src/app/page.tsx` 历史位置 2185 | ✅ 已处理 | 提示语已移除，页面不再展示来源说明 | ✅ |
| C-14 | 「专业工作台」弹窗整块 | `src/app/page.tsx:2132-2175`（含标题「专业工作台已上线」） | 🗑️ 建议删除 | 目前被 `brand.showProWorkbenchModal=false` 关着，但**整块 JSX 仍打进产物**。要彻底去掉「七卡瓦专业版」的痕迹，建议整块删掉 | 🗑️ |
| C-15 | 上游专业版链接 | `src/app/page.tsx:2161` `href="https://perlerbeads.zippland.com/"` | 🗑️ 建议删除 | 随 C-14 一并删除 | 🗑️ |
| C-16 | 捐赠按钮文案 | `src/app/page.tsx:2729`「请作者喝一杯奶茶」 | ⚠️ 需注意 | 被 `brand.showDonation=false` 关着，但文案仍在产物里，且「作者」指的是上游作者 | ⚠️ |
| C-17 | 捐赠弹窗全文 | `src/components/DonationModal.tsx:41,44,50,57` | 🗑️ 建议删除 | 整个组件（含 A-4 赞赏码）建议移除 | 🗑️ |
| C-18 | 浏览器标题 | `src/app/layout.tsx:18` `${brand.name} | Perler Beads Generator` | ⚠️ 需注意 | 后半段 `Perler Beads Generator` 是英文硬编码。中文站可改为「拼豆图纸生成器」或你的品牌名 | ⚠️ |
| C-19 | 页面描述 | `src/app/layout.tsx:19` | ✅ 可留 | 「上传图片，调整精细度，一键生成像素画图纸…」 | ✅ |
| C-20 | 强制跳转逻辑 | `src/app/page.tsx:1121-1126` | ⚠️ 需注意 | 实际跳转代码已移除，但 **1122-1123 行注释仍写着「专业工作台弹窗」「perlerbeadsold.zippland.com」**；另 `page.tsx:2060` 注释 `* Brand name - 七卡瓦 with ultra fancy effects *` 也残留。逻辑不影响运行，但源码里仍带原项目痕迹，建议清理注释 | ⚠️ |
| C-21 | 专心模式按钮文案（主页） | 原 `page.tsx` 的「进入专心拼豆模式（AplhaTest）」 | ✅ 已改 | 2026-10-25 工作台改版时整块换成次要入口「进入专心拼豆模式」，测试标记已不存在 | ✅ |
| C-22 | 专心模式标题（专注页） | `src/app/focus/page.tsx:486` | ✅ 已改 | 2026-10-25 改为「专心拼豆」，同时补了 dark 模式的文字颜色 | ✅ |

---

## D. 第三方品牌名与数据（色号牌）

| ID | 对象 | 位置 | 判定 | 说明 | 状态 |
|---|---|---|---|---|---|
| D-1 | 5 套色号牌 | `src/utils/colorSystemUtils.ts:5,9-13`、`src/utils/pixelation.ts:10` | ⬜ 待定 | `MARD / COCO / 漫漫 / 盼盼 / 咪小窝` —— **全是别人家的品牌色卡**。色卡对照数据本身是行业通用数据，但**在商业产品里必须注明是"参考某某品牌色卡"**，否则会被理解成自有色卡 | ⬜ |
| D-2 | 色号对照数据 | `src/app/colorSystemMapping.json`（291 色 × 5 体系） | ✅ 保留 | 数据表，保留 | ✅ |
| D-3 | 色号对应表 | `色号对应表.csv`（仓库根目录） | ✅ 保留 | 同 D-2，建议在 README 注明出处 | ✅ |
| D-4 | 色彩距离算法 | `src/utils/pixelation.ts` | ⚠️ 需注意 | 核心算法，改动风险高，不动 | ⚠️ |

---

## E. 第三方脚本与追踪（**上线前必看**）

| ID | 对象 | 位置 | 判定 | 说明 | 状态 |
|---|---|---|---|---|---|
| E-1 | **不蒜子统计脚本** | ~~`src/app/page.tsx:1944-1985`~~（2026-10-25 整块删除，原位置在 2022-2065） | ✅ 已删除 | 线上实测：每次访问都会请求 `busuanzi.ibruce.info`，且 JSONP 请求带完整 `Referer` + UA；脚本、假基数、`next/script` 引用已一起删掉，产物里搜不到 `busuanzi` | ✅ |
| E-2 | 伪装流量基数 | 随 E-1 删除 | ✅ 已删除 | 378536 / 257864 两个基数的代码已不存在 | ✅ |
| E-3 | Vercel Analytics 依赖 | `package.json:15` `@vercel/analytics` | 🗑️ 建议移除 | `layout.tsx` 里的 import 和 `<Analytics />` 已删，但**依赖还留在 package.json**，会拖慢构建、也是无用的第三方标记 | 🗑️ |
| E-4 | `public/vercel.svg` | — | 🗑️ 随 A-5 删除 | 同上 | 🗑️ |

---

## F. 文档与元数据

| ID | 对象 | 位置 | 判定 | 说明 | 状态 |
|---|---|---|---|---|---|
| F-2 | README 移动端/桌面端徽章 | `README.md:7-8` 指向 `perlerbeadsold.zippland.com` / `perlerbeads.zippland.com` | 🗑️ 建议删除或替换 | 自部署后应改成你的地址 | 🗑️ |
| F-3 | README PR 徽章 | `README.md:10` 指向 `github.com/Zippland/perler-beads/pulls` | ⬜ 待定 | 指向自己的仓库，或删 | ⬜ |
| F-4 | README clone 地址 | `README.md:34` | 🗑️ 建议删除或替换 | 同上 | 🗑️ |
| F-5 | README 部署章节 | `README.md:49` 「部署 \| Vercel」 | ⬜ 待定 | 改成你的实际部署方式 | ⬜ |
| F-6 | README 共创声明 | `README.md:93` | 🗑️ 建议删除 | 「由维护者无偿运营 perlerbeadsold.zippland.com」——**这句在自部署版本里是错的** | 🗑️ |
| F-8 | README 算法描述 | `README.md:55-67` 写「欧氏距离」 | ⚠️ 文档失真 | **实际代码用的是 Oklab ΔE×100**（`src/utils/pixelation.ts`），README 描述已过时 | ⚠️ |
| F-9 | `CLAUDE.md` | 全文（`CLAUDE.md:5` 链接上游站点） | ⬜ 待定 | 作者的算法笔记 + 项目说明。自部署版本建议保留算法笔记、去掉推广段落 | ⬜ |
| F-10 | `.cursor/rules/*.mdc` | `plan.mdc:47` `reviewgate.mdc` | ✅ 可留 | 作者的 AI 协作规则，纯内部文档 | ✅ |
| F-11 | `final_review_gate.py` | 仓库根目录 | ✅ 可留 | 开发用的复核脚本 | ✅ |
| F-12 | `package.json` name | `package.json:2` `"name": "perler-beads"` | ⬜ 待定 | npm 包名，建议改成你的项目名 | ⬜ |
| F-13 | `public/manifest.json` | name / short_name / description | ⬜ 待填 | 已改成通用文案，但**还没上你的品牌名**。`short_name` 要 ≤12 字符（超了安卓会截断） | ⬜ |

---

## G. 品牌配置中枢（改这里就行）

| 文件 | 作用 |
|---|---|
| `src/config/brand.ts` | **唯一入口**。name / product / edition / tagline / sourceNote / showQrInExport / qrImageSrc / siteUrl / sourceLinks / extraLinks / showProWorkbenchModal / showDonation |

> 目前 C-4、C-7 两处文字**没接入** brand.ts，是遗留的硬编码，改产品名时别漏。

---

## H. 改造后新增的本地文件（非上游内容）

| 文件 | 说明 |
|---|---|
| `src/config/brand.ts` | 品牌配置中枢 |
| `src/components/PwaRegister.tsx` | 手动注册 Service Worker（next-pwa 5.6 在 Next 15 App Router 下不自动注册） |
| `scripts/apply-selfhost-patch.cjs` | 一次性打补丁脚本，记录了每一处改动 |
| `scripts/use-static-export.cjs` | 静态导出开关（`on`/`off`） |
| `scripts/deploy-cloudflare.cjs` | Cloudflare Pages 一键部署（切静态导出 → 构建 → 本地自检 → 上传 → 还原配置） |
| `scripts/serve-static.cjs` | 本地静态预览（复刻 Cloudflare Pages 的 URL 规则） |
| `public/_headers` | Cloudflare Pages 缓存头 + 安全响应头（随静态产物一起上传） |
| `DEPLOYMENT.md` | 自部署上线清单 |
| `Dockerfile` / `.dockerignore` / `deploy/nginx.conf` | Docker + Nginx 部署 |
| `BRAND-ASSETS.html` / `brand-assets.png` | 品牌素材可视化盘点表 |
| `BRAND-REGISTRY.md` / `KNOWN-ISSUES.md` | 本文档 + 技术问题登记表 |
| `verify-home.png` / `verify-grid-58.png` / `verify-export-58.png` / `verify-static-grid.png` / `verify-focus.png` | 验证截图（`verify/` 目录已 gitignore） |

### H-2. 后端（2026-10-25 新增，Cloudflare Workers + D1）

| 文件 | 说明 |
|---|---|
| `worker/src/index.ts` | Hono 入口、CORS 白名单、路由挂载 |
| `worker/src/routes/{health,auth,projects,billing,webhooks}.ts` | 健康检查 / 账号 / 云端图纸 / 订阅权益 / 支付回调 |
| `worker/src/lib/{auth,guard,user,util}.ts` | PBKDF2+JWT、鉴权中间件、权益查询、工具函数 |
| `worker/migrations/0001_init.sql` | `users` / `subscriptions` / `orders` / `projects` 表结构 |
| `worker/wrangler.jsonc` | Worker 与 D1 绑定、CORS 白名单、环境变量 |
| `worker/scripts/smoke-test.mjs` | 后端端到端冒烟测试（67 项断言，打真实线上地址） |
| `worker/scripts/edge-cases.mjs` / `_net.mjs` | 对抗测试（34 项）+ 本机代理绕行工具 |
| `worker/migrations/0002_project_preview.sql` | 云端图纸缩略图列（存色号索引，不存图片） |
| `src/lib/preview.ts` / `src/components/ProjectPreview.tsx` | 缩略图编码 + canvas 渲染 |
| `src/lib/project.ts` | 整图序列化（调色板+索引），云端保存/载入用 |
| `src/components/CloudProjectsModal.tsx` | 保存到云端 / 我的图纸 弹窗（列表、载入、删除） |
| `scripts/preview-selftest.mjs` | 缩略图编码自测（26 项）+ 生成视觉核对页 |
| `worker/README.md` | 后端完整说明（目录 / 命令 / 接口表 / 密钥 / 限制） |
| `src/lib/api.ts` | 前端类型化 API 客户端（`NEXT_PUBLIC_API_BASE` 构建时内联） |
| `src/hooks/useAccount.ts` | 登录态 hook（后端不可用不影响主流程） |
| `src/components/AccountPanel.tsx` | 右上角「登录 / 注册」+ 权益徽章 |

---

## 待办汇总（按优先级）

**P0（上线前必做）**
1. ~~E-1 / E-2：删掉不蒜子统计脚本和伪装流量基数~~ ✅ 2026-10-25 已完成（脚本、假基数、`next/script` 引用全部删除，线上零请求）
2. C-14 / C-15：删掉「专业工作台」弹窗整块及其上游链接
3. C-12：页底链接行已整体移除，无需再补
4. A-3 / A-4 / C-17：删掉作者二维码、赞赏码、捐赠弹窗
5. C-1 / C-2 / C-11 / F-13：填品牌名、产品名、站点地址、manifest 名

**P1（建议做）**
6. A-5：删 5 个脚手架 SVG
7. E-3：移除 `@vercel/analytics` 依赖
8. C-4 / C-7：把硬编码 slogan 和导出图副标题接进 `brand.ts`
9. D-1：决定 5 套色号牌的处理方式并加来源说明
10. F-2 ~ F-6：README 全面改写

**P2（可后置）**
11. A-1 / A-2：换图标
12. C-18：浏览器标题英文化
13. F-8 / F-9：README 与 CLAUDE.md 的算法描述对齐真实实现
14. ~~C-21 / C-22：修掉「AplhaTest / AlphaTest」拼写错误~~ ✅ 2026-10-25 已完成

---

## I. 执行清单（逐条整改 · 改一条勾一条）

> 用途：照着改，改完在 `[ ]` 打勾并记录日期。每条对应上方明细的 ID。

### P0 — 上线前必做
- [ ] **C-14 / C-15**：删掉「专业工作台」弹窗整块（含 `perlerbeads.zippland.com` 链接）；C-22 的 `AlphaTest` 已于 2026-10-25 清掉
- [x] **C-21**：已去掉测试标记（2026-10-25，工作台改版）
- [x] **E-1 / E-2**：已删（2026-10-25），`page.tsx` 里再无 `busuanzi` / `next/script`，线上页面零第三方请求（原会把上游 PV/UV 显示在你站上、并把访客 IP 报给第三方）
- [x] **C-12**：页底链接行已移除（`sourceLinks` 置空）
- [ ] **A-3 / A-4 / C-17**：删作者站点二维码 `website_qrcode.png`、赞赏码 `donation-qr.jpg`、整个 `DonationModal` 组件
- [ ] **C-1 / C-2 / C-11 / F-13**：填 `brand.name` / `brand.product` / `brand.siteUrl` / `public/manifest.json` 的品牌名

### P1 — 建议做
- [ ] **A-5 / E-4**：删 5 个脚手架 SVG + `vercel.svg`
- [ ] **E-3**：从 `package.json` 移除 `@vercel/analytics` 依赖
- [ ] **C-4 / C-7**：把硬编码 slogan（`page.tsx:2130`）和导出图副标题（`imageDownloader.ts:409`「拼豆图纸生成工具」）接进 `brand.ts`
- [ ] **C-20 / 注释残留**：清理 `page.tsx:1122-1123`、`page.tsx:2060` 等源码注释里的 七卡瓦 / perlerbeadsold 字样
- [ ] **D-1**：决定 5 套色号牌（MARD/COCO/漫漫/盼盼/咪小窝）处理方式并加「参考某某品牌色卡」来源说明
- [ ] **F-2 ~ F-6**：README 全面改写（去掉 Zippland 徽章、clone 地址、共创声明）
- [ ] **C-18**：浏览器标题英文 `Perler Beads Generator` 改为中文品牌名

### P2 — 可后置
- [ ] **A-1 / A-2**：替换 PWA 图标 / favicon（爱心图换成你自己的）
- [ ] **F-8 / F-9**：README 与 CLAUDE.md 算法描述对齐真实实现（Oklab ΔE×100，非欧氏距离）
- [ ] **DEPLOYMENT.md / BRAND-ASSETS.html / BRAND-REGISTRY.md / scripts/apply-selfhost-patch.cjs**：你自己的改造文档/脚本，里面的「七卡瓦 / Zippland」引用可保留作溯源，或一并改为你的品牌（不影响线上产品）

---

## J. 待处理（残留）快照 —— 2026-10-25 复核

> 本次（2026-10-25）复核确认：上方执行清单里 **E-1 / E-2（不蒜子统计脚本）已删除并勾选**；其余残留项**全部未动**。下面按**问题严重程度**重排（🔴严重 → 🟠较重 → 🟡一般），原 P0/P1/P2 上线顺序作为「原级」列保留，改一条划一条。
> **与域名绑定的耦合（已解决）**：C-11 已填 `https://pindou.showai.online`；域名走「DNSPod CNAME → Pages」上线，**没有迁 NS**（Worker 也不需要自有域名，API 由 Pages Functions 同源转发）。C-1 / C-2（品牌名 / 产品名）仍未拍板。

### 🔴 严重（线上即成现实危害：隐私 / 法律 / 把钱和用户送给上游）
| 原级 | 编号 | 残留内容 | 位置 | 动作 |
|---|---|---|---|---|
| — | C-12 | 页脚已无上游仓库链接，`sourceLinks` 置空 | `page.tsx` → `brand.sourceLinks` | 已处理 |
| P0 | C-14 / C-15 | 「专业工作台已上线」弹窗整块 + 上游 `perlerbeads.zippland.com` 链接（C-22 已清） | `page.tsx` 中删整块 JSX + 链接 | 删整块 JSX + 链接 |
| P0 | A-3 / C-17 | 作者站点二维码（已解码=`perlerbeads.zippland.com`=2.0 站）、捐赠弹窗（**A-4 赞赏码已于 2026-10-25 删除**） | `website_qrcode.png`、`DonationModal.tsx` | 删文件 + 删组件（C-17 弹窗仍 disabled，showDonation=false；其内赞赏码引用已改注释占位） |

### 🟠 较重（影响专业度 / 合规，但非即时危害）
| 原级 | 编号 | 残留内容 | 位置 | 动作 |
|---|---|---|---|---|
| P0 | C-1 / C-2 / F-13 | 品牌名 / 产品名 / manifest 名 仍是通用占位（站点地址 C-11 已填真域名） | `brand.ts`、`manifest.json` | 填入你的品牌名 |
| P1 | ~~C-21~~ | ✅ 已改（2026-10-25），测试标记已去掉 | — | — |
| P1 | D-1 | 5 套色号牌（MARD/COCO/漫漫/盼盼/咪小窝）在商业产品里须注明"参考某某品牌色卡" | `colorSystemUtils.ts`、`pixelation.ts` | 加来源说明 |

### 🟡 一般（内部可见 / 纯冗余 / 文档）
| 原级 | 编号 | 残留内容 | 位置 | 动作 |
|---|---|---|---|---|
| P1 | A-5 / E-4 | 5 个 Next 脚手架 SVG + `vercel.svg`（全仓库零引用） | `public/*.svg` | 删除 |
| P1 | E-3 | `@vercel/analytics` 依赖残留（import 已删但依赖还在） | `package.json:15` | 移除依赖 |
| P1 | C-4 / C-7 | slogan「让像素创意属于每一个人」、导出副标题「拼豆图纸生成工具」硬编码未接 `brand.ts` | `page.tsx:2130`、`imageDownloader.ts:409` | 接 `brand.tagline` / `brand.product` |
| P1 | C-20 / 注释残留 | 源码注释里 七卡瓦 / perlerbeadsold 字样（仅代码内可见，不影响线上） | `page.tsx:1122-1123`、`page.tsx:2060` | 清注释 |
| P1 | F-2 ~ F-6 | README 仍指向 Zippland 徽章 / clone 地址 / 共创声明 | `README.md` | 全面改写 |
| P1 | C-18 | 浏览器标题英文 `Perler Beads Generator` 硬编码 | `layout.tsx:18` | 改为中文品牌名 |
| P2 | A-1 / A-2 | PWA 图标 / favicon 还是作者爱心图 | `public/icon-*.png`、`favicon.ico` | 换自有图标 |
| P2 | F-8 / F-9 | README/CLAUDE.md 写"欧氏距离"，实际是 Oklab ΔE×100 | `README.md:55-67`、`CLAUDE.md` | 对齐真实算法 |
| P2 | 改造文档 | `DEPLOYMENT.md` / `BRAND-ASSETS.html` 等里的七卡瓦/Zippland 引用 | 多文件 | 可保留溯源，或改你品牌 |

---

## K. 上游 2.0 对齐（2026-10-25）

> 触发：用户要求"标记黑白站点码 + 看 2.0 网站有什么功能、要对齐"。黑白码 `website_qrcode.png` 经 opencv 解码 = `https://perlerbeads.zippland.com/`。

### K-1. 重要前提：我们 fork 的是 v1；2.0 是独立产品（详见章节 L 勘误）
- 本仓库（`Zippland/perler-beads`）是 **v1**（移动端竖屏），已于 2026-04-20 归档迁移到 `perlerbeadsold.zippland.com`（代码里 `perlerbeadsold` 字样即源于此）。
- **2.0（`perlerbeads.zippland.com` / "专业工作台"）是独立产品，源码不在本开源仓库**（私库/小程序），我们拉不到。~~曾误记为独立仓库 `perler-beads-new`，该仓库不存在（见 L-0）。~~
- ⇒ 我们 fork 已与上游开源仓库完全持平（`master..upstream/master = 0`），**移动端 v1 代码我们全有**。要做"2.0 桌面端对齐"，只能从在线站反推功能 + 自行重实现（可自行重实现，不可抄私有代码）。

### K-2. 2.0 站点已核实的定位（WebFetch `perlerbeads.zippland.com`）
- 标题「七卡瓦拼豆底稿生成器 2.0」；slogan 与本项目硬编码的 C-4 完全一致：「让像素创意属于每一个人」。
- 推出「新版拼豆工作台」（README 对应"桌面端横屏：完整工作台，适合电脑精细编辑"）。
- **仍主打纯前端、隐私优先**：素材只在设备端处理、无后台服务器、不开源版在 GitHub。
- 社区/反馈走小红书。

### K-3. 对齐要点（决定我们 fork 要不要跟）
- 🔴 **后端立场冲突（合规风险）**：2.0 公开承诺"无后台服务器、一切在浏览器内"。我们 fork 已加 Cloudflare Workers + D1 + 账号（见 `worker/`）。若保留后端，**必须改写我们自己的隐私声明**（不能再照抄 2.0 的"无服务器"话术），否则会误导用户。→ 记为新项 **K-3**。
- 🟠 **"专业工作台"弹窗（C-14/C-15）实际是给 2.0 桌面工作台导流**：弹窗里的 `perlerbeads.zippland.com` 链接正是 2.0 工作台。我们 fork 应改为指向自己的桌面版，或整块删掉（P0 已列入）。
- 🟡 **slogan 撞车（C-4）**：「让像素创意属于每一个人」是 2.0 的原话，我们若想差异化品牌，应换掉；若保留需确认无商标/文案冲突。
- 🟡 **算法描述错位（F-8/F-9）**：v1 README 写"欧氏距离"，但 v1 提交记录有「使用LAB空间距离」，实际实现是 Oklab/LAB 距离；我们代码是 Oklab ΔE×100。README 需对齐真实实现。

### K-4. 待办（对齐动作）
- [ ] **K-3**：核对并改写本项目隐私声明，移除"无服务器"表述（若保留后端）。
- [ ] **K-5**（建议）：从 `Zippland/perler-beads-new` 拉取源码，提取 2.0 相对 v1 的真实功能增量（工作台、抖动、Web Worker、自定义色板、小程序等），产出"功能差异表"再决定移植哪些。→ 用户确认后执行。
- [ ] **A-3**：黑白站点码仍建议删除（`website_qrcode.png`），或替换为自有站点码后开 `brand.showQrInExport`。

### K-6. 功能反推对比（我们 vs 2.0，实测 2026-10-25）
> 方法：本仓库源码 + 线上 `pindou.showai.online`（= `pindou-tuyang.pages.dev`）；对方从 `perlerbeads.zippland.com` 的 JS 包反向提取真实 UI 文案与路由（`/gallery`、`/api/gallery/submit`、`/insights`）。

| 维度 | 我们（pindou，v1 fork + 自建后端） | 对方 2.0（perlerbeads.zippland.com） | 差距/结论 |
|---|---|---|---|
| 设备与版式 | 纯手机竖屏（锁方向，无桌面布局） | 桌面横屏"工作台" + 手机兼容（含应用内浏览器提示） | 🔴 我们缺桌面端 |
| 图片输入 | 拍照 / 选图 | 拍照 / 选图 + **裁剪 / 旋转 / 翻转**编辑 | 🟠 我们缺图片编辑 |
| 像素化配色 | 5 套色板（MARD/COCO/漫漫/盼盼/咪小窝） | **5 套色板**（同上，无第 6 套） | ✅ 2026-10-25 复核推翻原判：对方主包色号映射每个 hex 恰 5 个键；「简白/手账/胶片」是**打卡图版式名**（`{magazine:"简白",cute:"手账",film:"胶片"}`），不是色板 |
| 图稿编辑 | 基本无（生成即定稿） | **图层 / 贴纸 / 参考图 / 画笔 / 橡皮 / 取色 / 填充 / 直线 / 矩形 / 选区 / 撤销重做** | 🔴 对方是完整编辑器 |
| 预览辅助 | 专心拼豆模式（双指缩放 + 放大镜） | 小地图 + 水平镜像 + 预览 | 🟡 各有特色 |
| 豆库 / 采购 | 无 | **豆库**：搜索色号 / 系列 / 库存 | 🟠 对方有采购助手 |
| 社区 / 社交 | 无（我们做私有云端保存） | **社区画廊 + 分享码 + `/api/gallery/submit`** | 🟠 对方有社区 |
| 打卡 / 互动 | 无 | **拼豆打卡**（打卡图生成 / 分享） | 🟡 对方有 |
| 导出 | PNG + 色板 JSON 导入/导出 | **PNG + 色板 JSON 导入/导出** | ✅ 2026-10-25 复核推翻原判：对方产物里 `SVG`/`矢量` 各 0 处（仅 Next 框架的 `dangerouslyAllowSVG` 配置），**没有 SVG 导出**，不构成缺口 |
| 后端 / 账号 | **Cloudflare Workers + D1 + 账号 + 云端保存（我们自建）** | 基本纯前端（仅社区画廊走轻后端） | 🟢 我们独有个人云端；对方有社区后端 |
| 品牌 | 已去七卡瓦 / 捐赠 / 赞赏码 / 二维码（导出图仅保留站点署名） | 保留七卡瓦 / "开源版" / 小红书社区 | 🟢 方向相反（我们去品牌） |
| 隐私声明 | 需改写（因有后端，K-3） | "作品处理全部在设备内"（纯前端） | 🟠 对方话术干净 |

**关键结论（2026-10-25 复核后更新）**
- 我们不是"落后 2.0"，而是**方向不同**：2.0 = 桌面编辑器 + 社区；我们 = 去品牌、带个人云端的商用 fork。
- 本表原列的缺口（桌面版式、图片编辑、图层/贴纸编辑、豆库采购）已在后续轮次逐项实现，最新状态见 `PAGES-ALIGNMENT.md`。
- **当前真实剩余缺口只有一项**：色板的「色相排序 / 色号排序」切换（对方 `"hue"===P?"色相排序":"色号排序"`，我们只有按色号前缀分组）；另有「形状盖章 160×160 独立预览小窗」属交互差异。**SVG 导出与"8 套色板"经复核均不成立，已从缺口清单删除。**
- 我们独有、2.0 没有的：**账号 + 个人云端保存 + 管理后台**（商业化地基）。
- ⚠️ 仍剩 1 个"送用户去对方"的残留：页脚 GitHub 链接指向 `Zippland/perler-beads`（C-12 未改，应改 `my-pec/perler-beads`）。「专业工作台」导流弹窗（C-14/C-15）已确认删除。

> ✅ 已解决：E-1 / E-2（不蒜子统计脚本 + 伪装流量基数）—— 2026-10-25 已删除，线上零第三方请求。

---

## 章节 L — 2.0 对齐：勘误与战略决策（2026-10-25）

### L-0 重要更正（推翻此前 K-5 的前提）
- **不存在 `perler-beads-new` 仓库**。Zippland 名下拼豆相关公开仓库仅为 `perler-beads`（移动端 v1，最新推送 2026-05-14）、`perler-beads-gallery`、`perlerbeads`。
- **我们的 fork 已与上游开源仓库 `Zippland/perler-beads` 完全持平**：`git rev-list master..upstream/master` = 0。即移动端 v1 的代码我们全有，**没有"落后 2.0 增量"可拉**。
- **`perlerbeads.zippland.com`（2.0 / "专业工作台"）是独立产品，源码不在本开源仓库**：上游 README 自带徽章明确区分——移动端（竖屏）= `perlerbeadsold.zippland.com`（本仓库构建），桌面端（横屏/"完整工作台"）= `perlerbeads.zippland.com`（独立产品）。本仓库 `page.tsx:2190-2205` 的「专业工作台已上线」弹窗正是给它导流。
- 结论：**"全量镜像 2.0"无法通过拉取源码实现**——2.0 桌面端源码对我们不可见（私库/小程序）。可行路径只有"从在线站反推功能 + 自行重实现"。

### L-1 战略决策（用户拍板）
| 决策点 | 结论 |
|---|---|
| 功能范围 | 先做 2.0 功能反推清单（已完成，见 K-6）→ 再决定移植哪些（桌面版式 / 图片编辑 / 图层贴纸 / 豆库采购 / 色板排序）。鉴于 L-0，2.0 桌面端需自行重实现，不可拉源码 |
| 后端取舍 | 保留我们已加的 Cloudflare Workers + D1 后端（商业化核心）；代价：必须改写隐私声明，不得照抄上游"无后台"话术（K-3） |
| 品牌红线 | 宽松：可保留"原项目：七卡瓦拼豆"等明显溯源；不加任何附加声明。但绝不出现上游捐赠/导流/支付/小红书/二维码等 CTA |

### L-2 待确认（基于 L-0 现实，需用户重新确认方向）
- 是否仍要"复刻 2.0 桌面工作台"（自行重实现，工作量大）？
- 还是改为：保持移动端现状 + 仅移除上游导流弹窗（C-14/C-15）+ 做我们的后端与去品牌化？

---

## 章节 M — 2.0 功能对齐实测差异清单（2026-10-25 live diff）

> 方法：抓取 `pindou.showai.online`（我们）与 `perlerbeads.zippland.com`（2.0）两个站点真实 JS 包，提取全部中文 UI 文案做集合差集。我们 384 条 / 2.0 有 483 条 UI 字符串；下方为**仅在 2.0 出现、我们缺失**的功能域，以及**我们独有**的能力。
> 目标：用户要求"尽可能完全一样"——定义为**功能与体验对齐**（自行重实现），**非品牌身份复制**（见 M-末 红线）。

### M-A. 2.0 有、我们缺失（按功能域，待逐条重实现对齐）
| 域 | 2.0 实测 UI 证据（节选） | 对齐动作 |
|---|---|---|
| 完整图稿编辑器 | 删除图层 / 添加空白图层 / 贴纸 / 画笔 / 橡皮 / 取色 / 填充 / 直线 / 矩形 / 选区 / 区域擦除（同色连通）/ 撤销 / 重做 | 新增 Canvas 编辑层 + 工具条 |
| 图片编辑 | 裁剪 / 编辑图片 / 旋转 / 垂直翻转 / 水平翻转 / 一键去除背景 / 拖动四角裁剪 | 接入图片预处理管线 |
| 形状与材质 | 圆形 / 菱形 / 矩形 / 角度 / 弧度 / 居中雕刻感 / 浮雕 / 镂空 / 斜向重复铺满 / 平铺 / 间隔 / 亮片 / 哑光 / 绒面 / 磨砂 / 木纹 / 条纹 / 材质 / 风格 | 扩展形状 + 材质渲染 |
| 色板视图与排序 | 色相排序 / 色号排序 / 网格与列表视图切换 | 补排序与视图切换（色板本身双方都是 5 套；「简白/手账/胶片」是打卡图版式名，不是色板） |
| 豆库与库存 | 豆库 / 库存 / 库存不足的颜色 / 库存预检 / 搜索色号 / 确认扣减库存并开始 | 新增豆库检索 + 库存模型 |
| 画廊与社区 | 发布到画廊 / 画廊详情页 / 分享码 / 社区与支持 / 留言 / 通知 / 任何人都能从画廊一键导入 | 社区模块（可接我们后端） |
| 拼豆打卡 | 拼豆打卡 / 打卡图已生成 / 关闭打卡图 | 打卡图生成器 |
| 水印系统 | 添加水印 / 水印文字 / 水印样式 / 自定义水印内容（如 @你的昵称） | 水印编辑 UI |
| 数据交换 | CSV 导入/导出 / 色板 JSON 导出/导入 | 补 CSV/JSON 交换 |
| 预览增强 | 烫豆预览图 / 预览图 / 显示投影 / 阴影 / 网格分割线 | 增强预览 |
| 工作台框架 | 欢迎体验新版拼豆工作台 / 引导 / 诊断页 / 关于 / 批量替换颜色 / 不透明度 / 锁定 / 收起 | 桌面工作台外壳 |
| 其它 UX | 参考图设置 / 背景 / 大小 / 形状 / 距离 / 显示 | 杂项对齐 |

### M-B. 我们独有、必须保留（商业化地基，2.0 没有）
- **账号 + 云端保存**（Workers + D1）：保存到云端 / 我的图纸 / 登录注册 / 会员权益
- **专心拼豆模式**（双指缩放 + 放大镜 + 小地图）
- **参考图**（本地会话、不上传）
- **PWA 安装**

### M-C. ⚠️ 红线：品牌身份不可复制（这些是对方身份，不是功能）
以下 2.0 文案**不得**搬入我们的站（冒充 + 商标风险 + 违背 L-1 品牌红线）：
- `七卡瓦`、`七卡瓦 拼豆底稿生成器 2.0` —— 对方品牌名
- `切换到开源版` / `开源版` / `开源版与本版数据不互通` —— 上游导流回 v1
- `小红书`、`微信扫描上方赞赏码，请作者喝奶茶` —— 对方社媒与收款
- `本工具没有任何后台服务器…` —— 对方"无后台"隐私话术（我们有后端，且 K-3 要求改写）
> **"完全一样"的正确含义 = 功能覆盖与交互体验对齐；品牌名/Logo/社媒/收款码用我们自己的。** 若需视觉 1:1，应重做等价 UI 但替换身份元素。

### M-D. 优先级建议（对齐顺序）
1. **P0 先止损**：C-14/C-15（删导流弹窗）—— 别再把用户送给对方。
2. **P1 核心体验对齐**：完整编辑器（M-A 第一行）+ 图片编辑 + 色板扩展 + 数据交换（CSV/JSON）。
3. **P2 增强**：豆库库存 / 画廊社区 / 打卡 / 水印 / 形状材质 / 预览增强。
4. **始终保留**：M-B 云端账号 + 专心模式 + PWA。

---

## 章节 N — 改名「豆格 → 豆阁」（2026-10-31）

### N-1. 为什么要改

同品类已存在一个「豆格」，且已公司化：站点 `idouge.com`，主体**信阳维视云科技有限公司**，
备案号 豫ICP备2026004446号-3，版权 2026，功能为图纸创作 / 像素还原 / 色号识别 / 仓库管理，
并已上架 App Store（"豆格 - 全能的拼豆助手"，id6760768025）与小程序。
公开检索到的「豆格」商标只有注册号 62721311（惠州市豆格宠物用品有限公司，2022，宠物用品类），
与软件不同类，**不构成障碍也不构成保护**；第 9 / 42 / 35 类的正式检索**至今没做**。

### N-2. 已否决的候选（都查过，附证据）

| 候选 | 结论 | 原因 |
|---|---|---|
| 豆格Pro | ✗ | Pro/Plus/官方 属通用修饰，不产生显著性，比对仍落在"豆格"；且暗示付费档，与赞赏文案「不解锁任何功能」自相矛盾 |
| 爱豆 | ✗ | 语义被"偶像/饭圈"占死（深圳市爱豆网络"爱豆"App 等），搜索归因到娱乐类，等于替对方导流 |
| 像素格子 | ✗ | 已有同品类站 `zwpyyds.com` 就叫这名（粤ICP备2025409997号-1）；且"像素""格子"是本品类通用描述词，商标法第十一条不给注册 |
| 像素豆坊 | ✗ | 撞三处：大众点评"像素豆坊·DIY拼豆"线下店、北海"像素豆坊工艺品店"工商登记、Trae 论坛公开项目"像素豆坊——AI一站式拼豆图纸创作平台"。另"豆坊"倒读是"豆腐" |
| 豆码 | ✗ | 竞品豆格 App 里一个小工具就叫"豆码"；另有上海豆码网络科技 |
| 格点 / 熔 | ✗ | 全行业通用动词（各家文案都在写"格点选色""熔融豆/热熔"），占不住 |
| 格物 / 点序 | ✗ | 被科技公司占用（格物世纪 XSmart、格物通智、阵列格物；点序科技 ASolid 芯片） |
| 格序 / 豆序 / 豆阵 | ✓ 可用 | 软件/在线工具类目均未见占用，读音与"豆格"不同 |

### N-3. 决定与残余风险（写清楚，别让以后的人以为没人提过）

采用**豆阁**。提出方已知并接受了这条风险：**"豆阁"与"豆格"完全同音（dòu-gé）**。
商标近似看音、形、义，换字不改读音，审查与争议中仍可能被认定近似；搜索与口碑传播也会被
归并到流量更大的那个"豆格"（对方有公司、备案、上架 App）。这一条在拍板前已书面提出。

### N-4. 能证明"不是攀附"的两条事实

1. 本项目当初参照的上游是**七卡瓦 / `perlerbeads.zippland.com`**（见本登记表 A-3、K、L 各节），
   与 idouge 无关；
2. 全仓 grep `idouge|beangrid|豆格工坊|zhifang|pixbean` **零命中**，git 历史可查改名前后差异。

### N-5. 改名落点（共 12 处，其中 2 处顺手改成读配置）

`src/config/brand.ts`（name / sourceNote / keywords / ogImageAlt / 注释）、
`public/manifest.json`（name / short_name，short_name 是手机桌面图标下的字）、
`src/app/admin/page.tsx`（回复邮件的 subject 与署名 —— **改成读 brand.name**，不再写死）、
`src/components/DonationModal.tsx`（下载文件名 —— **改成 `${brand.name}-赞赏码.png`**）、
`src/app/layout.tsx` 与 `src/app/privacy/page.tsx`（注释）、
`verify/seo-check.mjs`（Z7 标题断言 —— **改成从 brand.ts 读品牌名**，以后改名不用再来改脚本）、
`verify/home-mobile-contrast.mjs`（显示标签）。
分享图 `public/og-default.jpg` 由 `npm run og:image` 重出（图上有品牌字样）。

### N-6. 还没做的三件事

- ⬜ 第 9 / 42 / 35 类商标正式检索（中国商标网或代理出意见）—— 拍板前就该做，现在补。
- ⬜ 微信赞赏码的**昵称**仍是旧名，需在微信 App 内自行修改；码本身不用换（绑定的是账号不是名字）。
- ⬜ A-3 那条别忽略：`website_qrcode.png` 解码指向上游七卡瓦站点，`brand.qrImageSrc` 仍指向它。
  现在靠 `showQrInExport=false` 挡着；一旦有人打开开关，导出的图纸上就会印着对方的网址二维码。
