# 当前状态（Single Source of Truth）

- **活跃分支**：`v7/taro4`（工作树 `D:\projects\badminton-miniapp\worktrees\v7-taro4`）
- **线上基线**：`main` 严格锁定 `702625a`（`6.1.2-702625a`，2026-09-14 发布），禁止触碰
- **当前阶段**：**Milestone 13–15 已完成，待用户 1 次总验收**
  - **M13（Phase 1 · `e56ef29`）**：文档体系瘦身归档（139 份 v6 旧文档迁入 `docs/legacy-v6/`，新建 `1 + 4` 活文档）+ 三层自动化验收基建（`arch-check.mjs` / `visual-audit.mjs` / `verify.mjs` / 14 态视觉基线与一页式 Review Board）。
  - **M14（Phase 2 · `cbd8edd`）**：球馆运动美学（Court Editorial Sport）Design System、`SafeNavBar` 真实胶囊坐标适配、8 个 UI 原语（`src/components/ui/index.tsx`）、8 个业务页面全量视觉与交互重塑（含现场录分大热区对称布局、触感反馈、`<CustomWrapper>` 局部渲染隔离、H5 演示切换胶囊收纳）。
  - **M15（Phase 3 · 本次提交）**：双端闭环与云契约补全——`cloud.ts` 补齐 `finishTournament` / `removePlayer` / `setPlayerSquad` / `updateSettings` / `deleteTournament` 桥接并在 `lobby`/`match` 实装同步；`posterCanvas.ts` 重构为 H5 + Weapp 离屏 2D Canvas（`Taro.createOffscreenCanvas` + `saveImageToPhotosAlbum` 相册保存与权限引导）双端一致输出；`lobby`/`match`/`history-detail` 接入微信原生 `useShareAppMessage` 分享卡片与 `home` 分享参数直达入局。
- **最新自动化门禁结果（`pnpm verify` 全绿）**：
  - `arch:check`：50 个 TS/TSX 文件、8 个注册页面、17 条路由链接，**0 违规**
  - `typecheck`：`tsc --noEmit` **0 错误**
  - `test`：14 个测试文件、**45/45 通过**
  - `e2e:smoke`：**8/8 端到端链路通过，0 运行时错误**
  - `visual:audit`：**14/14 视口状态全部通过**（390×844 & 430×932，0px 横向溢出、0 胶囊重叠、0 小热区主按钮）
  - 双端生产构建：`build:weapp`（9.59s）与 `build:h5`（67s）均 0 错误通过

## 历史里程碑摘要
- **M1–M5** (`214a838` → `bf4739c`)：Taro 4 + React 18 + TS + Vite 4 + Tailwind + `weapp-tailwindcss` 工程骨架、3 种赛制（多人轮转 / 固搭循环 / 红蓝小队）、11/15/21 分制、`SafeNavBar`、`tournamentStore`、乐观云同步、独立打水记账。
- **M6–M12** (`ddf0774` → `0bb9350`)：个人战绩页、历史详情页 + 离屏 Canvas 高清战报长图、球友名片云同步、现场换搭档/中途替补/加赛一轮/待录分筛选、排阵公平度体检、AA 场租快填、微信群邀请口令与口令入局、全仓深度审计与 24 人 4 场地压力不变量测试。

## 待执行：用户 1 次总验收
1. 打开本地一页式验收看板：`D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app\.visual-qa\review-board.html`（含 6 项体检红绿灯 + 14 个页面状态新旧对比滑块与像素 Diff 视图）。
2. 确认视觉与交互达标后，显式授权执行真机体验码：`pnpm build:weapp && node scripts/preview-ci.mjs --confirm-preview`。
