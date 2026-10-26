# 对齐参考站实施计划（2026-10-26）

> 给后续实施 AI 的说明：本文档是**唯一任务来源**。每个工作项都含「现状证据 → 改动方案（文件+位置+代码）→ 验收标准」。
> 按第 6 节顺序实施，每项独立提交、独立验收。不要顺手做第 5 节「明确不做」的内容。
> 参考站：`https://perlerbeads.zippland.com`（只作功能/交互参照，**不复制其代码、样式、文案、素材**）。
> 差异证据：`verify/cmp/对比报告.html` + `verify/cmp/*.png`（两站同视口截图，2026-10-26 实拍）。

## 1. 目标与边界

- **只以手机端（390×844）为验收基准**，必要时抽查 320/360/430；桌面（≥1024）只要求功能正常、不报错、不破版，不追参考站样式。
- 品牌、配色、文案保持自有（豆格），不做视觉抄袭。
- 技术栈不变：Next.js 15 静态导出 + Cloudflare Pages。不引入新依赖。
- 构建/部署纪律（必须遵守，历史踩坑）：
  1. 构建前杀掉占用 `out/` 的 node 进程（残留静态服务/wrangler），否则 EPERM；
  2. `npm run export` 构建，部署用 `deploy:cf --skip-build`，部署前 `env -u NODE_OPTIONS`；
  3. 每个工作项完成后至少跑 `npx tsc --noEmit`。

## 2. 工作项总表

| ID | 优先级 | 内容 | 主要涉及文件 |
|---|---|---|---|
| W1 | 已拍板 | 下线 /focus「专心拼豆」（与工作台拼豆重复） | `src/app/focus/`、4 个 Focus* 组件、`page.tsx` |
| W2 | 高 | 拼豆施工条显示**色号**而非 hex | `page.tsx`、`BeadStatusPill.tsx`、`BeadPaletteStrip.tsx` |
| W3 | 高 | 预览模式移动端：底栏「材质/阴影/画面」三页签 + 悬浮缩放胶囊 | `MobileDock.tsx`、`PreviewSettingsCard.tsx`、`page.tsx` |
| W4 | 中 | 编辑模式：手机端去掉「推荐电脑操作」提示；小地图加悬浮开关 | `page.tsx`、`Minimap.tsx` |
| W5 | 中 | 修 ⋮ 菜单点外部 / Esc 关不掉的 bug | `page.tsx` |
| W6 | 低（可选） | 拼豆默认观感对齐：分割线默认开、非当前色灰阶压暗 | `page.tsx`、`beadRender.ts` / `PixelatedPreviewCanvas.tsx` |

建议实施顺序：**W5 → W2 → W1 → W4 → W3 → W6**（先小后大，W3 最大）。

---

## W1 · 下线 /focus 专心拼豆（已拍板，2026-10-26）

**依据**：功能逐项实测与工作台拼豆重复（引导三档、显示设置、施工条、色板条一致），仅多「导出/重置进度」；进度不互通（`beadPlaced` vs `focusState.completedCells`）；手机端入口按钮本就不可见。证据：`verify/cmp/focus-vs-beads.json`、报告第 10 节。**用户决定：直接下线，「导出/重置进度」不迁移。**

**改动清单**：
1. 删除 `src/app/focus/page.tsx`（整个 `focus/` 目录）。
2. 删除组件 `src/components/FocusCanvas.tsx`、`FocusPaletteStrip.tsx`、`FocusStatusBar.tsx`、`FocusModePreDownloadModal.tsx`。删前全局 grep 确认无其他引用（当前仅 `focus/page.tsx` 与 `page.tsx` 引用）。
3. `src/utils/floodFillUtils.ts` 当前仅被 `focus/page.tsx` 引用，一并删除（删前再 grep 一次确认）。
4. `src/app/page.tsx` 清理：
   - import（约 213 行 `FocusModePreDownloadModal`）；
   - state（约 492 行 `isFocusModePreDownloadModalOpen`）；
   - `handleEnterFocusMode` / `handleProceedToFocusMode`（约 1349–1363 行）；
   - 「进入专心拼豆模式」按钮（约 4423 行，`BeadProgressCard` 附近）；
   - `<FocusModePreDownloadModal …>`（约 4857–4862 行）；
   - 约 814 行及他处所有 `focusMode_*` localStorage 读写/清理。
5. 测试脚本同步：`scripts/mobile-audit.mjs` 的 /focus 场景删除；`verify/ui-compare-shots.mjs` 删除 focus 截图段；`verify/` 下历史 focus 脚本（focus-*.mjs、batch5-focus-*、focus-vs-beads.mjs）属历史证据可保留，但不得进入常规验收流程。

**验收**：
- 全局 grep `focusMode`、`/focus`、`FocusCanvas` 等，src 内 0 残留。
- `npm run export` 通过，`out/focus.html` 不再生成；线上 `/focus` 走 404 页。
- 390 视口：上传图片 → 拼豆模式，引导/显示/色板换色/点格标记/计时暂停全部正常；桌面拼豆右栏卡片无「进入专心拼豆模式」按钮且其余功能正常。

## W2 · 施工条显示色号

**现状**：`BeadStatusPill` 的 `colorKey` 直接拿 `beadCurrent.key`（hex），截图显示 `#324BCA`；参考站显示 `D15`。已有现成转换函数 `getColorKeyByHex(hex, colorSystem)`（`src/utils/colorSystemUtils.ts:116`，找不到返回 `'?'`），`page.tsx` 已 import（38 行）。

**方案**：
1. `page.tsx` 在 `beadCurrent` memo（约 3474 行）后新增显示用色号：
   ```ts
   const beadCurrentLabel = useMemo(() => {
     if (!beadCurrent) return '';
     const code = getColorKeyByHex(beadCurrent.color.toUpperCase(), selectedColorSystem);
     return code === '?' ? beadCurrent.key : code; // 无映射时回退原键，不显示 '?'
   }, [beadCurrent, selectedColorSystem]);
   ```
2. 施工条调用处（约 3963 行）改为 `colorKey={beadCurrentLabel}`。`BeadStatusPill` 组件本身不用改。
3. `BeadPaletteStrip` 的「换到 X」无障碍标签与桌面 `BeadProgressCard` 当前色显示同步用该色号（同一会话内 grep `换到` 定位），保持全站一致；`placedCells` 等逻辑键**仍用原 hex key，不要改数据键**。

**验收**：390 上传图片 → 拼豆，施工条第一行显示 MARD 色号（形如字母+数字），不是 `#` 开头；切换色板条颜色、切换色号系统（MARD→其他）时标签跟随变化；无映射颜色回退显示原 key 而非 `?`。

## W3 · 预览模式移动端重组

**现状**：`MobileDock.dockTabsFor('preview')` 返回「预览/色彩/图层/关于」（`MobileDock.tsx:58-65`）；材质/阴影/画面挤在一张 `PreviewSettingsCard` 里。参考站：底栏直接是「材质/阴影/画面/关于」，另有悬浮「− 适应 +」胶囊，画布为带底卡的成品展示。

**方案**：
1. **底栏三页签**（`MobileDock.tsx`）：
   - `DockTab` 增加 `'material' | 'shadow' | 'backdrop'`；`DOCK_TAB_LABELS` 增加 `material:'材质'`、`shadow:'阴影'`、`backdrop:'画面'`；`ICONS` 各配一个简洁线性图标。
   - `dockTabsFor('preview')` 改为 `[material, shadow, backdrop, about]`（不再出现与顶栏重名的「预览」tab；色彩/图层在预览模式本就不是参考站结构，移除前确认预览下这两张卡无独有功能——色彩排除、图层管理在优化/编辑模式仍保留）。
2. **拆分设置卡**（`PreviewSettingsCard.tsx`）：加可选 prop `section?: 'all' | 'material' | 'shadow' | 'backdrop'`，默认 `'all'` 保持桌面现状；按 section 只渲染对应分组（材质=BEAD_MATERIALS 按钮组；阴影=显示投影+角度+距离；画面=PREVIEW_BACKDROPS）。
   `page.tsx` 抽屉处（约 4199–4210 行）：手机按 `mobileDockTab` 传对应 section，桌面仍 `'all'`。
3. **悬浮缩放胶囊**（`page.tsx`，仅 `displayMode==='preview'` 且手机）：贴在底栏上方居中（`absolute bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-20 lg:hidden`），三钮 `− / 适应 / +`：
   - `−`/`+` 复用现有 `zoomOut`/`zoomIn`；
   - 「适应」= 恢复适应视口：参考现有 fit 逻辑（`page.tsx:1139` 的 `setCanvasFitWidth(Math.max(120, el.clientWidth - pad))`），提取为 `fitCanvasToWidth()` 复用，并把 `canvasZoom` 归 1；
   - 预览模式下手机端隐藏画布下方原缩放条，避免两套控件（桌面保留）。
4. **画框式展示（P2 子项，做完 1–3 再评估）**：对照 `verify/cmp/ref-mode-预览.png`，若 `PREVIEW_BACKDROPS`（`src/utils/beadRender.ts`）没有「卡纸/装裱」档，新增一档底卡背景（含底部细字署名，用 `brand.sourceNote`），设为预览默认 backdrop；只改预览渲染，不改导出图逻辑。

**验收**：390 预览模式：底栏为「材质/阴影/画面/关于/下载」；点各页签只出现对应设置且修改即时生效；悬浮胶囊 − / 适应 / + 均生效，「适应」后图纸完整落入可视区；320 宽胶囊不压底栏、不溢出；桌面预览右栏仍是完整「预览设置」卡。

## W4 · 编辑模式提示条与小地图

**现状**（`page.tsx`）：
- 提示条 3936–3944 行含「推荐电脑操作，上色更精准」，手机首屏可见（证据 `ours-mode-编辑.png`）。
- 小地图 `Minimap` 仅桌面渲染（4048–4055 行 `hidden lg:block`），切换按钮也仅桌面（4104–4110 行 `hidden … lg:inline`）；参考站在编辑模式画布左上有常驻「显示小地图」悬浮钮。

**方案**：
1. 提示条：手机端整条隐藏（容器加 `hidden lg:block`），桌面保留原文案。不再对手机用户输出「推荐电脑操作」。
2. 小地图：编辑模式（`isManualColoringMode`）下，在画布容器内加手机悬浮开关（参考位置 `absolute left-2 top-2 z-20 lg:hidden`，图标钮 + `aria-label="显示小地图"/"隐藏小地图"`），点击切换 `showMinimap`；`Minimap` 的 className 改为编辑模式下手机也可渲染（保持其他模式桌面行为不变），手机端尺寸适当缩小（如 w-24），不遮挡施工条。

**验收**：390 编辑模式无蓝色提示条；点悬浮钮小地图出现/消失，点小地图可定位滚动；优化/拼豆模式不出现该钮；桌面原有行为不变。

## W5 · ⋮ 菜单关闭 bug

**现状**：`page.tsx:3797-3803` 已有 `fixed inset-0 z-40` 点击遮罩，但实测（两轮 CDP，390 视口）点菜单外区域与 Esc 都关不掉，只能再点 ⋮。**可疑根因**：顶栏的 transform/backdrop-filter 形成 containing block，使 `fixed` 遮罩实际只覆盖顶栏区域。实施时先用 CDP `getBoundingClientRect()` 量遮罩实际高度验证。

**方案**（二选一，优先 A）：
- A. 状态 `isMoreMenuOpen` 为 true 时挂 document 级监听：
  ```ts
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) setIsMoreMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsMoreMenuOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [isMoreMenuOpen]);
  ```
  给菜单外层 `div.relative`（3777 行）加 `ref={moreMenuRef}`；原有遮罩可保留作视觉层或删除。
- B. 用 `createPortal` 把遮罩+菜单移到 `document.body`，彻底绕开 containing block。

**验收**：390 与 1280 两种视口：开菜单后 ① 点页面空白关闭；② Esc 关闭；③ 点 ⋮ 自身可切换且不会"刚开就被关"（pointerdown 监听要排除 ref 内部）；④ 菜单各项功能不受影响。

## W6 · 拼豆默认观感（可选，最后做）

- `beadSectionLines` 默认值改 `true`（`page.tsx:297`），与参考站默认显示每 10 格分割线一致；用户手动关闭的偏好不受影响（如有持久化，只改初始值）。
- 非当前色灰阶压暗：`guideColorKey` 已传入（`page.tsx:3998`），在 `beadRender.ts`/`PixelatedPreviewCanvas.tsx` 的引导渲染分支里，把非当前色往灰阶+低饱和处理、当前色保持原色高亮，参照 `verify/cmp/ref-mode-拼豆.png` 的对比度，**不要照抄具体色值**。
- 验收：进入拼豆默认有分割线、当前色突出；「显示」浮卡关闭分割线立即消失；已摆/未摆状态仍可区分。

---

## 3. 统一验收方案（每项完成后都要过）

**环境**：手机 390×844、deviceScaleFactor 2、浅色；桌面回归 1280×900。
**工具**：复用 `verify/ui-compare-shots.mjs` 的 CDP 模式（headless Chrome + 390 视口 + 等 `data-app-hydrated` 再操作）。注意其既有坑：
- 点按钮要过滤 `getBoundingClientRect().height>0`，防止点到桌面隐藏副本；
- React 受控 input 用原生 setter 再 dispatch input；
- `BASE` 末尾不带 `/`；
- 本地起静态服务前先杀占用 `out/` 的 node 进程。

**建议新增 `verify/alignment-acceptance.mjs`**（参数 `BASE`，默认本地 `http://127.0.0.1:3000`，也可打线上），断言清单：

| 编号 | 对应 | 自动断言 |
|---|---|---|
| A1 | W5 | 开 ⋮ 菜单 → 空白处点击/Esc → DOM 中菜单项不可见 |
| A2 | W2 | 拼豆模式施工条首行文本匹配 `/^[A-Z]+\d+$/`（MARD 色号），不含 `#` |
| A3 | W1 | 页面无「专心拼豆」字样；`/focus` 返回 404 页 |
| A4 | W4 | 编辑模式无「推荐电脑操作」文本；小地图悬浮钮可切换 |
| A5 | W3 | 预览模式底栏文本=材质/阴影/画面/关于/下载；「适应」按钮存在且点击后 zoom 归适应 |
| A6 | 回归 | 上传→四模式切换→下载 PNG/CSV 流程无异常，console 0 error |
| A7 | 回归 | 首页、画廊、404 截图与 `verify/cmp/ours-*.png` 目检无破版 |
| A8 | 桌面 | 1280 下四模式 + 右栏卡片功能正常、无新增报错 |

**通过门槛**：`npx tsc --noEmit` 通过 + A1–A8 全绿 + 关键页面新截图归档到 `verify/cmp/`（命名 `after-*`）。

## 4. 明确不做（有意差异，别"顺手对齐"）

- 顶栏常驻「登录 / 注册」、菜单里的「分享码导入」「我的图纸」、账号与云端能力——自有增强，保留。
- 参考站的「开源版」菜单项、作者二维码/捐赠——不做。
- 品牌化 404、页脚与「更多信息」卡——我们领先，保留。
- 参考站「安装应用」压住自己底栏是它的事故，不是要对齐的效果。
- 画廊作品数量差异属运营内容，不在本计划。
- 桌面端任何纯视觉对齐。

## 5. 交付物清单（全部工作项完成后）

1. 各工作项代码改动 + 独立提交信息（建议 `align: W2 bead color code` 等格式）。
2. `verify/alignment-acceptance.mjs` + 运行结果（A1–A8）。
3. `verify/cmp/after-*.png` 手机端新截图。
4. 更新 `verify/cmp/对比报告.html` 对应条目状态为「已完成」。
