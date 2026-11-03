# REWRITE-PLAN — 派生代码重写计划

> 建立日期：2026-11-03　｜　背景见 [`NOTICE`](NOTICE) 与 [`BRAND-SCAN-2026-11-03.md`](BRAND-SCAN-2026-11-03.md)
> 状态列的含义：⬜ 未开始 ｜ 🔶 重写中 ｜ ✅ 已完成清洁室重写并替换

## 0. 这份计划要解决什么

本项目部分代码派生自 AGPL-3.0 授权的上游仓库。要么履行 AGPL 义务（公开修改版源码），
要么取得单独授权，要么把派生部分**替换成自己独立实现的代码**，让最终发布的程序里不再含有
上游代码。本文件记录第三条路的范围、顺序和验收口径。

**必须说清楚的一点**：在本表全部变成 ✅ 之前，AGPL-3.0 的条件继续适用于整个程序；
在文件里写"以后会重写"本身不产生任何法律效果，它的作用只是把工作量、顺序和进度固定下来，
让这件事真的被做完。

## 1. 清洁室流程（重写一个文件的标准动作）

1. **只读规格，不读实现**：重写前先把该文件的行为写成一份规格说明（输入、输出、边界、算法思路），
   规格依据是**线上可观察行为**和自己的理解，不是上游源码文本。
2. **另起实现**：新文件在别处写完，写的时候不打开上游源码副本
   （本地 `D:/tmp/upstream-pb` 那份比对用的克隆，重写期间应删除或禁止打开）。
3. **行为对齐测试**：用同一批输入跑旧实现与新实现，逐项比对输出（图纸像素、色号序列、
   导出图、localStorage 结构）。差异必须能解释。
4. **替换并记录**：替换后在本表把状态改 ✅，并在那次 commit 里写明"重写 X 文件，行为对齐测试见 Y"。
5. **保留 git 历史**：不删不改历史。派生事实由 `NOTICE` 与本表记录，掩盖比承认更糟。

## 2. 优先级与顺序

### 第一批 · 核心算法（决定产品身份，先做）

| 文件 | 上游行数 → 当前 | 状态 | 说明 |
|---|---|---|---|
| `src/utils/pixelation.ts` | 272 → 925 | ⬜ | 主导色提取、颜色合并、背景移除。已大幅扩写，但仍含上游骨架 |
| `src/utils/pixelEditingUtils.ts` | 逐字节一致 | ⬜ | 手动编辑的核心操作 |
| `src/utils/canvasUtils.ts` | 逐字节一致 | ⬜ | 画布绘制与坐标换算 |
| `src/utils/colorSystemUtils.ts` | 176 → 186 | ⬜ | Oklab 距离与色号匹配 |
| `src/hooks/usePixelEditingOperations.ts` | 逐字节一致 | ⬜ | 编辑操作 hook |
| `src/hooks/useManualEditingState.ts` | 逐字节一致 | ⬜ | 编辑状态 hook |
| `src/utils/localStorageUtils.ts` | 逐字节一致 | ⬜ | 本地存储读写（顺手把键名收进配置） |

### 第二批 · 界面组件（逐个替换，可并行）

| 文件 | 上游行数 → 当前 | 状态 |
|---|---|---|
| `src/components/ColorPalette.tsx` | 逐字节一致 | ⬜ |
| `src/components/FloatingColorPalette.tsx` | 359 → 413 | ⬜ |
| `src/components/ColorPanel.tsx` | 168 → 168（差异极小） | ⬜ |
| `src/components/GridTooltip.tsx` | 逐字节一致 | ⬜ |
| `src/components/MagnifierTool.tsx` | 379 → 384 | ⬜ |
| `src/components/MagnifierSelectionOverlay.tsx` | 逐字节一致 | ⬜ |
| `src/components/SettingsPanel.tsx` | 223 → 227 | ⬜ |
| `src/components/ToolBar.tsx` | 67 → 86 | ⬜ |
| `src/components/ProgressBar.tsx` | 54 → 54（差异极小） | ⬜ |
| `src/components/ColorStatusBar.tsx` | 59 → 59（差异极小） | ⬜ |
| `src/components/CelebrationAnimation.tsx` | 184 → 187 | ⬜ |
| `src/components/CompletionCard.tsx` | 525 → 526 | ⬜ |
| `src/components/CustomPaletteEditor.tsx` | 313 → 314 | ⬜ |
| `src/components/DownloadSettingsModal.tsx` | 231 → 586 | ⬜ |
| `src/components/PixelatedPreviewCanvas.tsx` | 260 → 525 | ⬜ |
| `src/components/InstallPWA.tsx` | 66 → 96 | ⬜ |
| `src/components/DonationModal.tsx` | 66 → 104 | ✅ 已于 2026-11-03 整体重写（原上游"买奶茶"弹窗已替换为自有赞赏弹层，含微信赞赏码与合规文案） |

### 第三批 · 页面与入口（体量最大，放最后）

| 文件 | 上游行数 → 当前 | 状态 |
|---|---|---|
| `src/app/page.tsx` | 2826 → 5288 | ⬜ 主文件，账号/云端/画廊/统计都叠在上面，建议按模块先拆再换 |
| `src/app/layout.tsx` | 60 → 129 | ⬜ |
| `src/app/globals.css` | 27 → 38 | ⬜ |
| `src/app/pwa-debug/page.tsx` | 141 → 336 | ⬜ |
| `src/types/downloadTypes.ts` | 11 → 33 | ⬜ |

### 数据与素材（单独判断，别混进代码重写）

| 文件 | 状态 | 说明 |
|---|---|---|
| `src/app/colorSystemMapping.json` | ⬜ | 291 色 × 5 品牌色号映射。**事实性数据**与代码的版权边界不同，但要确认数据来源，最好自建一份并用实测数据替换 |
| `src/app/favicon.ico` | ⬜ | 素材，换成自己的图标 |
| `public/icon-*.png`、`public/og-default.jpg` | ✅ | 已为本项目自制（爱心像素伞 + ImageGen 底图 + SVG 排版） |
| `public/website_qrcode.png` | ⬜ | **解码指向上游站点**，仍被 `brand.qrImageSrc` 引用，靠 `showQrInExport=false` 挡着。应删除或换成自有站点码 |

### 已移除（无需重写）

`src/app/focus/page.tsx`、`src/components/FloatingToolbar.tsx`、`src/components/FocusCanvas.tsx`、
`src/components/FocusModePreDownloadModal.tsx`、`src/utils/floodFillUtils.ts`
—— 上游有、本项目已删除，不再带出。

## 3. 完成定义

- [ ] 上表所有 ⬜ 变 ✅；
- [ ] 重新跑一次逐文件比对，`src/` 中与上游逐字节一致的文件数为 **0**；
- [ ] 行为对齐测试记录归档（同一批输入，新旧实现的输出差异清单及解释）；
- [ ] `NOTICE` 改写为"本项目不再含有上游代码"，或保留致谢；
- [ ] 在此之前，站点要么履行 AGPL 源码提供义务，要么取得单独授权，要么不下线派生代码 ——
      三选一必须有一个成立，不能靠"计划重写"悬着。

## 4. 现实评估（别自欺）

第一批 7 个文件是产品的核心算法，第二批 17 个是几乎全部界面，第三批 5 个里 `page.tsx` 有 5288 行。
按本项目现在的节奏，这是一件以周计、而非以小时计的事，而且重写期间产品功能要冻结。
所以这个计划**不能**当作当下的合规依据，它只是终局方案之一；
短期合规仍需在「公开源码」与「单独授权」之间选一个。
