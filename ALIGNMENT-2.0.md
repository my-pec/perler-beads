# 对齐七卡瓦 2.0：交付说明（2026-10-25）

> 目标：以 `https://perlerbeads.zippland.com` 的**功能**为基准做完整对齐，界面、文案、品牌与插画使用自有版本。
> 边界：2.0 本体闭源，未从其部署产物复制代码、样式或素材；现有底座仍是 AGPL-3.0 的 1.0 分支。

## 一、功能对照

| 参考站 2.0 能力 | 当前版本 | 实现位置 |
|---|---|---|
| 上传图片 → 像素化 | ✅ | `src/app/page.tsx`、`src/utils/pixelation.ts` |
| 空白画布 1:1 / 4:3 / 3:4 / 16:9（1:1 默认 29×29） | ✅ | `src/utils/canvasOps.ts`、首页「空白画布」 |
| 横轴切割数量、颜色合并程度、卡通/真实 | ✅ | `src/components/workbench/AdjustCard.tsx` |
| 一键去背景 / 回撤 | ✅ | `AdjustCard.tsx` |
| 画布尺寸扩缩 + 九宫格内容锚点 | ✅ | `CanvasSizeDialog.tsx`、`canvasOps.ts` |
| 图层：主体 + 参考图（可见/锁定/透明度/复制/删除） | ✅ | `LayersCard.tsx`、`referenceImage.ts` |
| 小地图（显示/隐藏、点击定位） | ✅ | `Minimap.tsx` |
| 优化 / 编辑 / 预览 / 拼豆 四视图 | ✅ | `page.tsx` 顶栏、`PixelatedPreviewCanvas.tsx` |
| 色彩面板：按色号排除、显示颗数、恢复 | ✅ | `ColorCard.tsx` |
| 下载设置：署名、网格线间隔/颜色、坐标、隐藏色号、色号统计、水平镜像、水印 | ✅ | `DownloadSettingsModal.tsx`、`imageDownloader.ts` |
| 导出源数据（CSV） | ✅ | `exportCsvData()` |
| 8 位分享码（公开/私密） | ✅ | `ShareModal.tsx`、Worker `POST /api/projects/:id/share` |
| 分享码导入（输入码或完整链接） | ✅ | `ShareImportModal.tsx`、`GET /api/share/:code` |
| 社区画廊：全部/仅公开/私密、加载更多、一键导入 | ✅ | `src/app/gallery/page.tsx`、`worker/src/routes/gallery.ts` |
| 留言板 | ✅（自有内容） | 首页右侧栏 |
| 移动端工具条：工具/色板/图层/更多/下载 | ✅ | `page.tsx` 底部导航 + 「更多」面板 |
| 账号 / 云端图纸 / PWA | ✅（自有增强） | `CloudProjectsModal.tsx`、`lib/api.ts`、`scripts/build-sw.cjs` |

### 有意保留的差异

- **首页是上传优先**：参考站首次打开可能是示例编辑器；当前版本先给上传/空白画布入口，进入后是「中间画布 + 右侧 336px 单栏」，结构对齐 2.0，配色与文案自有。
- **视觉与文案自有**：配色、Logo、插画、slogan、按钮文案均未照抄参考站。
- **无作者二维码/捐赠入口**：导出图只保留 AGPL 来源说明；`brand.ts` 可配置。
- **账号与云端是额外能力**：参考站 2.0 没有账号体系；当前版本保留，且后端不可用时不影响出图/导出。

## 二、开源项目与技术选型分析

### 直接采用的开源项目

| 项目 | 用途 | 选择理由 |
|---|---|---|
| Next.js 15.3.6 + React 19 | 前端框架 | 现有底座；静态导出可上 Cloudflare Pages |
| Tailwind CSS 4 | 样式 | 现有底座；无额外 UI 依赖 |
| 自研 `scripts/build-sw.cjs` | Service Worker / 安装 | 替代 `next-pwa`：后者 5.6 与 Next 15 `output:"export"` 冲突（`/_document` 报错），改为构建后扫描 `out/` 生成 SW，`/api/` 一律走网络 |
| Hono 4 | Worker 路由 | 轻量、与 Cloudflare Workers 兼容好 |
| Cloudflare D1 | 账号/项目/画廊存储 | 免费额度、与 Pages 同账号、无需自建数据库 |

### 评估过但未引入的项目

| 项目 | 为什么没有引入 |
|---|---|
| `next-pwa` | 与 Next 15 静态导出不兼容，构建阶段直接失败；已用约 80 行的自研 SW 替代，能力覆盖安装/离线/静态资源缓存 |
| `react-konva` | 画布已有原生 Canvas 的缩放、拖拽、取色、小地图逻辑；引入会重写交互层，收益低于风险 |
| `zustand` | 当前状态集中在 `page.tsx`，已有 `useAccount`/`useCallback` 分层；再引入状态库会造成双状态源 |
| `lz-string` / 客户端压缩分享码 | 分享码改为服务端 8 位短码，链接短、可撤销、可统计，且避免把整张图纸塞进 URL |
| `dnd-kit` | 图层目前只做可见/锁定/透明度，不需要拖拽排序；等真做多图层排序再引入 |

### 新增后端

- 迁移：`worker/migrations/0003_gallery.sql`（`is_public`、`share_code`、`published_at` + 索引）。
- 接口：
  - `POST /api/projects/:id/share`：发布/改公开私密，首次生成 8 位码，重复调用不换码。
  - `DELETE /api/projects/:id/share`：取消公开，保留分享码。
  - `GET /api/gallery?filter=all|public|private&limit=&cursor=`：公开无需登录；私密需登录。
  - `GET /api/share/:code`：凭码取完整网格，公开/私密都可导入。
- 设计取舍：画廊列表只传缩略图，点导入时再按码取整张网格，避免一次拉几十张 30KB+ 的图纸。

## 三、验证记录

| 检查 | 结果 |
|---|---|
| `npx tsc --noEmit`（前端） | 通过 |
| `npm run build`（Next） | 通过，`/` 与 `/gallery` 均静态生成 |
| `npm run typecheck`（Worker） | 通过 |
| `scripts/canvas-ops-selftest.cjs` | 14 通过 / 0 失败 |
| `scripts/preview-selftest.mjs` | 26 通过 / 0 失败 |
| `worker/scripts/gallery-test.mjs`（本地） | 13 通过 / 0 失败 |
| `worker/scripts/smoke-test.mjs http://127.0.0.1:8787` | 60 通过；2 项因未配置 webhook/admin 密钥跳过 |
| `worker/scripts/edge-cases.mjs http://127.0.0.1:8787` | 26 通过 / 0 失败；2 项已知风险（登出 token 不吊销、登录无限流） |
| 浏览器 E2E（静态导出产物） | 35/35：空白 29×29 → 扩到 39×39 → 参考图 → 小地图 → 四视图 → 下载 PNG/CSV → 390×844 移动端堆叠；控制台 0 异常 |
| 分享 / 画廊 E2E（本地 Worker） | 空白 29×29 → 公开分享取得 8 位码 → 画廊可见 → 分享码链接导入成功；控制台 0 异常 |
| 静态导出 | `npm run export` 通过，`/gallery` 正常生成；SW 53 条 precache 全部本地 200 |

截图与快照在 `verify/`：`wb2-blank.png`、`wb2-size-dialog.png`、`wb2-reference.png`、`wb2-preview.png`、`wb2-beads.png`、`wb2-edit.png`、`wb2-download.png`、`wb2-mobile.png`、`wb2-export.png`、`share-result.png`、`share-gallery.png`、`share-import.png`。

## 四、尚未完成 / 需要拍板

1. **AGPL §13**：公网运营必须向用户提供本版完整源码；当前页脚仍链上游，尚未公开自有仓库。收费前必须处理。
2. **登录限流 / 找回密码**：收费前必须补；当前只有基础 JWT 登录。
3. **画廊审核 / 举报**：公开画廊目前直接发布，没有审核队列与举报入口。
4. **支付**：按用户 2026-10-25 的决定先不做，`/api/webhook` 与 `/api/billing/grant` 保持休眠。
5. **品牌名 / 站点地址 / 图标**：仍是待拍板项；`src/config/brand.ts` 已集中管理。
