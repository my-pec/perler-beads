# 品牌素材登记表（BRAND-REGISTRY）

> 扫描对象：`D:\git\my-project\zippland-perler-beads`（上游：七卡瓦 / Zippland perler-beads，AGPL-3.0）
> 扫描时间：2026-10-24
> 扫描范围：全部受版本控制的文件 + 本次改造新增文件，排除 `node_modules/`、`.next/`、`out/`、`.git/`
> 扫描方式：`git ls-files` 全量枚举 + 关键词 grep（中文品牌名 / 作者名 / 域名 URL / 社交平台名 / 色号牌名 / 资源文件引用）

## 状态图例

| 标记 | 含义 |
|---|---|
| ✅ 已处理 | 已改成品牌配置项或已确认保留，无需再动 |
| ⬜ 待处理 | 需要你拍板或后续执行 |
| ⛔ 必须保留 | AGPL / 法律要求，不能删 |
| 🗑️ 建议删除 | 确认后可删文件 |
| ⚠️ 需注意 | 不删但要留意，或有个坑 |

---

## A. 图片与图标资源（文件级）

| ID | 资源 | 路径 | 判定 | 说明与处理动作 | 状态 |
|---|---|---|---|---|---|
| A-1 | 应用图标 192/256/384/512 | `public/icon-192x192.png` `icon-256x256.png` `icon-384x384.png` `icon-512x512.png` | ⬜ 可留/替换 | 马卡龙色珠子拼成的爱心，浅蓝底。作者自制，无「七卡瓦」字样。**留则整套不动；换则 4 张必须成套换** | ⬜ |
| A-2 | 浏览器标签图标 | `src/app/favicon.ico` | ⬜ 可留/替换 | 同一套爱心图标的 ico 版本。由 `layout.tsx` 的 `icons.icon` 间接引用 | ⬜ |
| A-3 | 站点二维码 | `public/website_qrcode.png` | 🗑️ 建议删除 | 作者站点的二维码。导出图纸里的引用已被 `brand.showQrInExport=false` 关闭（A-11 联动）。已加入 `next.config.ts` 的 `publicExcludes`（不进 precache），删掉它不会影响线上 SW | 🗑️ |
| A-4 | 赞赏码 | `public/donation-qr.jpg` | 🗑️ 建议删除 | 小红书收款码（带兔子吉祥物）。`DonationModal.tsx` 仍在引用它。已加入 `publicExcludes` | 🗑️ |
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
| C-5 | 页脚版权 | `src/app/page.tsx:2735` `{brand.name} {brand.product} © {年} · {licenseNotice}` | ✅ 已改 | `licenseNotice` = 「本项目基于 AGPL-3.0 开源协议发布」 | ✅ |
| C-6 | 导出图纸主标题 | `src/utils/imageDownloader.ts:402` `ctx.fillText(brand.name, ...)` | ✅ 已改 | 已走 brand.ts | ✅ |
| C-7 | 导出图纸副标题 | `src/utils/imageDownloader.ts:409` **硬编码**「拼豆图纸生成工具」 | ⚠️ 需注意 | **没走 brand.ts**。改产品名时这里不会跟着变 | ⚠️ |
| C-8 | 导出图纸水印（标题栏） | `src/utils/imageDownloader.ts:628,655` `brand.sourceNote` | ✅ 已改 | 当前「基于七卡瓦拼豆底稿生成器 (AGPL-3.0) 修改」——**AGPL 要求的「注明已修改」必须保留**，可在此句后再加你的店铺名 | ✅ |
| C-9 | 导出图纸水印（统计区） | `src/utils/imageDownloader.ts:754,786` `brand.sourceNote` | ✅ 已改 | 同 C-8 | ✅ |
| C-10 | 完成打卡卡片署名 | `src/components/CompletionCard.tsx:256,369,385` `${brand.name}${brand.product}` | ✅ 已改 | 已走 brand.ts | ✅ |
| C-11 | 完成打卡卡片网址 | `src/components/CompletionCard.tsx:259,372,388` `brand.siteUrl` | ⬜ 待填 | 当前占位 `https://example.com` | ⬜ |
| C-12 | 页底链接行 | `src/app/page.tsx:2177-2183` → `brand.sourceLinks` + `brand.extraLinks` | ⬜ 待填 | 当前只有一条「开源仓库（上游 AGPL-3.0）」指向 GitHub/Zippland。**自部署后必须补上你自己仓库的源码链接（AGPL §13 的硬性义务）** | ⬜ |
| C-13 | 页面来源提示 | `src/app/page.tsx:2185`「基于 AGPL-3.0 开源项目修改，导出图纸保留来源标识」 | ✅ 已改 | 保留 | ✅ |
| C-14 | 「专业工作台」弹窗整块 | `src/app/page.tsx:2132-2175`（含标题「专业工作台已上线」） | 🗑️ 建议删除 | 目前被 `brand.showProWorkbenchModal=false` 关着，但**整块 JSX 仍打进产物**。要彻底去掉「七卡瓦专业版」的痕迹，建议整块删掉 | 🗑️ |
| C-15 | 上游专业版链接 | `src/app/page.tsx:2161` `href="https://perlerbeads.zippland.com/"` | 🗑️ 建议删除 | 随 C-14 一并删除 | 🗑️ |
| C-16 | 捐赠按钮文案 | `src/app/page.tsx:2729`「请作者喝一杯奶茶」 | ⚠️ 需注意 | 被 `brand.showDonation=false` 关着，但文案仍在产物里，且「作者」指的是上游作者 | ⚠️ |
| C-17 | 捐赠弹窗全文 | `src/components/DonationModal.tsx:41,44,50,57` | 🗑️ 建议删除 | 整个组件（含 A-4 赞赏码）建议移除 | 🗑️ |
| C-18 | 浏览器标题 | `src/app/layout.tsx:18` `${brand.name} | Perler Beads Generator` | ⚠️ 需注意 | 后半段 `Perler Beads Generator` 是英文硬编码。中文站可改为「拼豆图纸生成器」或你的品牌名 | ⚠️ |
| C-19 | 页面描述 | `src/app/layout.tsx:19` | ✅ 可留 | 「上传图片，调整精细度，一键生成像素画图纸…」 | ✅ |
| C-20 | 强制跳转逻辑 | `src/app/page.tsx:1121-1126` | ✅ 已删 | 原本非 localhost 主机名会 `window.location.replace` 到 `perlerbeadsold.zippland.com`，已移除 | ✅ |
| C-21 | 专心模式按钮文案 | `src/app/page.tsx:2617`「进入专心拼豆模式（**AplhaTest**）」 | ⚠️ 需注意 | 拼写错误：`Aplha` → `Alpha`。这是上游开发者留下的内部测试标记，出现在用户可见按钮上，**上线前必须改掉**。可改成「进入专心拼豆模式」或「进入沉浸拼豆模式」 | ⚠️ |

---

## D. 第三方品牌名与数据（色号牌）

| ID | 对象 | 位置 | 判定 | 说明 | 状态 |
|---|---|---|---|---|---|
| D-1 | 5 套色号牌 | `src/utils/colorSystemUtils.ts:5,9-13`、`src/utils/pixelation.ts:10` | ⬜ 待定 | `MARD / COCO / 漫漫 / 盼盼 / 咪小窝` —— **全是别人家的品牌色卡**。色卡对照数据本身是行业通用数据，但**在商业产品里必须注明是"参考某某品牌色卡"**，否则会被理解成自有色卡 | ⬜ |
| D-2 | 色号对照数据 | `src/app/colorSystemMapping.json`（291 色 × 5 体系） | ✅ 保留 | 数据表，保留 | ✅ |
| D-3 | 色号对应表 | `色号对应表.csv`（仓库根目录） | ✅ 保留 | 同 D-2，建议在 README 注明出处 | ✅ |
| D-4 | 色彩距离算法 | `src/utils/pixelation.ts` | ⛔ 必须保留 | 版权代码，不动 | ⛔ |

---

## E. 第三方脚本与追踪（**上线前必看**）

| ID | 对象 | 位置 | 判定 | 说明 | 状态 |
|---|---|---|---|---|---|
| E-1 | **不蒜子统计脚本** | `src/app/page.tsx:1944-1985` `src="//busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js"` | 🗑️ 建议删除 | ① 把**每个访问者的 IP/UA 上报给 ibruce.info 第三方服务器**（自部署时你无权替用户同意）；② 回调里写死了作者站点的 PV 基数 **378536** / UV 基数 **257864**，等于**把上游的流量数字显示在你的站上** | 🗑️ |
| E-2 | 伪装流量基数 | `src/app/page.tsx:1949-1950` | 🗑️ 随 E-1 删除 | 同上 | 🗑️ |
| E-3 | Vercel Analytics 依赖 | `package.json:15` `@vercel/analytics` | 🗑️ 建议移除 | `layout.tsx` 里的 import 和 `<Analytics />` 已删，但**依赖还留在 package.json**，会拖慢构建、也是无用的第三方标记 | 🗑️ |
| E-4 | `public/vercel.svg` | — | 🗑️ 随 A-5 删除 | 同上 | 🗑️ |

---

## F. 文档与元数据

| ID | 对象 | 位置 | 判定 | 说明 | 状态 |
|---|---|---|---|---|---|
| F-1 | `LICENSE` | 仓库根目录 | ⛔ 必须保留 | AGPL-3.0 全文 + 作者的「开源共创声明」。**不能删、不能改、不能换协议** | ⛔ |
| F-2 | README 移动端/桌面端徽章 | `README.md:7-8` 指向 `perlerbeadsold.zippland.com` / `perlerbeads.zippland.com` | 🗑️ 建议删除或替换 | 自部署后应改成你的地址 | 🗑️ |
| F-3 | README PR 徽章 | `README.md:10` 指向 `github.com/Zippland/perler-beads/pulls` | ⬜ 待定 | 指向自己的仓库，或删 | ⬜ |
| F-4 | README clone 地址 | `README.md:34` | 🗑️ 建议删除或替换 | 同上 | 🗑️ |
| F-5 | README 部署章节 | `README.md:49` 「部署 \| Vercel」 | ⬜ 待定 | 改成你的实际部署方式 | ⬜ |
| F-6 | README 共创声明 | `README.md:93` | 🗑️ 建议删除 | 「由维护者无偿运营 perlerbeadsold.zippland.com」——**这句在自部署版本里是错的** | 🗑️ |
| F-7 | README 版权行 | `README.md:101` `[AGPL-3.0](./LICENSE) &copy; [Zippland](...)` | ⛔ 部分保留 | AGPL 署名要保留；可追加「Modified by 你」 | ⛔ |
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
| `src/config/brand.ts` | **唯一入口**。name / product / edition / tagline / sourceNote / showQrInExport / qrImageSrc / siteUrl / sourceLinks / extraLinks / showProWorkbenchModal / showDonation / licenseNotice |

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

---

## 待办汇总（按优先级）

**P0（上线前必做）**
1. E-1 / E-2：删掉不蒜子统计脚本和伪装流量基数
2. C-14 / C-15：删掉「专业工作台」弹窗整块及其上游链接
3. C-12：填上你自己仓库的源码链接（AGPL §13 硬性义务）
4. A-3 / A-4 / C-17：删掉作者二维码、赞赏码、捐赠弹窗
5. C-1 / C-2 / C-11 / C-13(F-13)：填品牌名、产品名、站点地址、manifest 名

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
14. C-21：修掉「AplhaTest」拼写错误（用户可见，建议提到 P1）
