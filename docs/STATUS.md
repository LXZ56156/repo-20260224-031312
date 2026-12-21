# 当前状态（Single Source of Truth）

- **活跃分支**：`v7/taro4`（工作树 `D:\projects\badminton-miniapp\worktrees\v7-taro4`）
- **线上基线**：`main` 严格锁定 `702625a`（`6.1.2-702625a`，2026-09-14 发布），禁止触碰
- **当前阶段**：**Milestone 19 已完成（真机微信云契约全面修复、防 NaN 归一化层与全链路模拟优化）**
  - **M19（本轮）**：针对真机扫码暴露的微信云端字段失配与 Mock 泄漏问题进行全链路根治：
    1. **新增纯逻辑云端归一化层 `src/core/cloudNormalizer.ts`（+ 5 项单测）**：统一对齐 `getMyTournaments` 原始返回字段（`completedMatches`、`updatedAt` ISO 字符串、缺失的 `modeLabel`/`playerCount`/`courtCount`）与 CloudBase `tournaments` 完整文档（兼容 `players` 对象/ID、`rounds[].matches[]` 字符串 ID 队阵、多种 `score` 嵌套格式与 `singles_rr` 单打模式），内置 `computeProgressPercent` 与相对时间格式化，彻底消灭 `NaN%`、空胶囊、`· 人 ·`；
    2. **真实云端全量文档拉取与水合（`src/platform/cloud.ts` + `tournamentStore.ts`）**：`fetchMyTournaments` 批量查询 `tournaments` 集合补全真实人数/场地/赛程进度；新增 `fetchTournamentDetail(id)`，首页点进任何球局（含 Hero「名单大厅」按钮）先拉取真实云端文档并保留 `cloudId`；`fetchCompletedHistory` / `fetchCompletedTournamentById` 在真机端拉取并合并云端已完赛球局，修复「我的」页历史空白与历史详情打不开；
    3. **写操作云函数契约精准对齐**：`launch` 真机建局传入真实用户 `nickname`/`creatorGender`/`avatar` 并以真实创建者初始化（不再塞入 4 名假人）；`lobby` 真机不再预填假接龙示例，开赛前先同步 `updateSettings` 再调用 `startTournament` 并回拉真实云端排阵；`match` 仅在完赛且非平局时携带真实 `cloudRoundIndex`/`cloudMatchIndex` 调用 `submitScore`（不再每次 `+1`/`-1` 误报同步失败），并拦截平局误点完赛；
    4. **清理真机 Mock 泄漏与交互体验升级**：`profileStore` 真机不再默认硬编码「林子轩」；`water` 真机初始空账不塞假「首局热身」；`home` / `stats` 增加 `useDidShow` 自动静默刷新，`home` 开启原生下拉刷新。
  - **M18（`5e5f7e0`）**：在保持 Taro 4 + React 18 + TS + Vite + Tailwind 技术栈与亮色赛事玉绿视觉体系不变的前提下，彻底消除老用户路径断层：
    1. 恢复底部原生 3-Tab `tabBar`（`首页` / `发起` / `我的`，复用 `tab-*.png` 图标并同步 Weapp/H5 打包拷贝），`SafeNavBar` 与首页 Tab 跳转统一改为 `Taro.switchTab`；
    2. `pages/launch` 还原线上习惯顺序：**「快速打水」重回顶部第一张卡**，「费用 AA 计算」以轻量单行条紧随其后，「完整比赛」场地/分制改为紧凑快选条（球局名称与混双开关可按需展开），首屏同时直达快速打水与多人轮转；
    3. `pages/home` 卸掉冗余 2×2 重复占屏入口，在「我的赛事」补回线上习惯的**状态筛选（全部/进行中/待开赛/已完赛 + 计数）**与**排序（最近更新/按人数/按状态）**，并抽离零 Taro 纯逻辑模块 `src/core/tournamentList.ts` 及 4 项单测；
    4. `pages/stats` 正式承接「我的」Tab（去返回箭、移除与 TabBar 冲突的底部固定栏、清理英文装饰 Kicker）；清理残留 `e2e-failure.png` 并刷新 `.visual-qa/baseline/` 与 `review-board.html`。
  - **M17（`11049e9`）**：根治 `preflight: false` 导致全站 `.border / .border-t / .border-b` 缺失 `border-style: solid` 与微信小程序端缺失 `box-sizing: border-box`；修复 Weapp 原生 `<Button>`、`SegmentTabs`、`ToggleSwitch` 与 `<ScrollView scrollX>` 跨端一致性并精修 8 页。
  - **M16（`9b3258e`）**：100% 回归并升华线上 `main` 的**轻专业赛事中控台 · 赛事玉绿**体系（`#18B368` + `#F3F6F8`）与 GPU 合成微动效系统。
  - **M15（`1baee86` → `286ad67`）**：双端闭环与云契约补全（`cloud.ts`、H5 + Weapp 离屏 2D Canvas 战报、`useShareAppMessage`、`preview-ci.mjs`）。
  - **M14（`cbd8edd`）**：`SafeNavBar` 真实胶囊坐标适配、UI 原语库、8 页重构与 `<CustomWrapper>` 局部渲染隔离。
  - **M13（`e56ef29`）**：文档瘦身（`1 + 4` 活文档）+ 三层自动化验收基建（`arch-check.mjs` / `visual-audit.mjs` / `verify.mjs` / 14 态 Review Board）。
- **最新自动化门禁结果（全绿）**：
  - `arch:check`：54 个 TS/TSX 文件、8 个注册页面、16 条路由链接，**0 违规**
  - `typecheck`：`tsc --noEmit` **0 错误**
  - `test`：16 个测试文件、**54/54 通过**（含 M19 新增 5 项真实云端契约归一化与防 NaN 单测）
  - `e2e:smoke`：**8/8 端到端链路通过，0 运行时错误**
  - `visual:audit`：**14/14 视口状态全部通过**（390×844 & 430×932，0px 横向溢出、0 胶囊重叠、0 小热区主按钮）
  - 双端生产构建：`build:weapp`（6.76s）与 `build:h5`（24.23s）均 0 错误通过

## 历史里程碑摘要
- **M1–M5** (`214a838` → `bf4739c`)：Taro 4 + React 18 + TS + Vite 4 + Tailwind + `weapp-tailwindcss` 工程骨架、3 种赛制（多人轮转 / 固搭循环 / 红蓝小队）、11/15/21 分制、`SafeNavBar`、`tournamentStore`、乐观云同步、独立打水记账。
- **M6–M12** (`ddf0774` → `0bb9350`)：个人战绩页、历史详情页 + 离屏 Canvas 高清战报长图、球友名片云同步、现场换搭档/中途替补/加赛一轮/待录分筛选、排阵公平度体检、AA 场租快填、微信群邀请口令与口令入局、全仓深度审计与 24 人 4 场地压力不变量测试。

## 当前验收状态
1. **桌面一页式验收看板**：`D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app\.visual-qa\review-board.html`（已通过 M19 14 态验证）。
2. **真机体验码（待授权生成 M19 新码）**：确认后即可执行 `node scripts/preview-ci.mjs --confirm-preview` 生成 M19 真机体验码（不触碰 `main` 与线上云函数）。
