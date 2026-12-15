# v7 Taro 4 双端重构进度与交接文档

状态：现行（2026-12-14 阶段性收尾，等待用户后续视觉验收与续做指令）  
适用范围：`v7/taro4` 分支及 `apps/taro-app/` 工作区（复用仓库根目录既有 `cloudfunctions/`）。

## 1. 目标与授权边界

- **目标**：在不触碰线上生产版本的前提下，使用 **Taro 4 + React 18 + TypeScript + Vite 4 + Tailwind CSS (`weapp-tailwindcss`)** 构建羽球轮转助手 v7 双端架构（H5 浏览器高频视觉验收 + 微信小程序端一致编译），追求更高视觉审美、代码质量与脱离微信开发者工具的日常迭代效率。
- **严格分支隔离**：
  - `main`（`origin/main`）：严格锁定在线上版本 `702625a`（`6.1.2-702625a`，2026-09-14 发布），禁止直接改动。
  - `dev/v6.2-next`（`origin/dev/v6.2-next`）：原生小程序开发分支（最新 `91facb7`）。
  - `v7/taro4`（`origin/v7/taro4`，工作树 `D:\projects\badminton-miniapp\worktrees\v7-taro4`）：当前 Taro 4 重构主分支。
- **验收与发布红线**：所有新功能与 UI/GUI 必须由用户亲自验收后，才允许执行真机预览码上传、微信开发者工具发布、云函数部署或生产 CloudBase 写操作。

## 2. 已完成里程碑（`origin/v7/taro4`）

| 里程碑 | 提交 SHA | 核心交付内容 |
|---|---|---|
| Milestone 1 | `214a838` | 初始化 `apps/taro-app`（Taro 4.3.3 / React 18 / TS / Vite 4.5 / Tailwind 3.4 / `weapp-tailwindcss` / Vitest 1.6），完成 `SafeNavBar`（H5 端 1:1 87×32px 胶囊占位）、`aaCalc.ts` 精确分摊核心、`home` / `launch` / `aa-calc` 3 页面 |
| Milestone 2 | `a8df007` | 新增 `rosterImport.ts`（微信 `#接龙` 性别智能解析）、`rotation.ts`（双打轮转排阵与战绩榜）、`GenderBadge`、`pages/lobby`（性别可视化导入与一键切换）、`pages/match`（`<CustomWrapper>` 局部录分隔离），并落地 Playwright 视觉截图脚本 `scripts/visual-capture.mjs`；实图修复 3 处像素问题 |
| Milestone 3 | `e8b6666` | 新增零依赖 `tournamentStore.ts`（`useSyncExternalStore` + `wx.setStorageSync` / `localStorage` 持久化）串联全部页面，新增深色 `LIVE PODIUM` 战报领奖台与「复制战报发群」，完成 9 态视觉验收并修复 `aa-calc` 375px 标题换行 |
| Milestone 4 | `0e38338` | 升级 `src/platform/cloud.ts` 映射线上既有云函数（`createTournament` / `addPlayers` / `startTournament` / `submitScore` / `getMyTournaments`，带幂等 `clientRequestId` 与 H5 离线降级）；新增 `11 / 15 / 21` 分制与混双性别均衡排阵；新增轻量 1 步「独立打水记账」（`waterCalc.ts` + `pages/water`） |
| Milestone 5 | `bf4739c` | 全链路接入乐观云端同步与 `SyncStatusBadge` 状态胶囊；补齐 `fixed_pair_rr`（圆桌法固定搭档循环）与 `squad_doubles`（红蓝小队双打对抗）排阵、大厅编队 UI、赛程红蓝总比分及动态分制快捷完赛；新增带 `--confirm-preview` 安全锁的手动预览脚本 `scripts/preview-ci.mjs`；实图拦截并修复 375px 双列球友卡片姓名挤压问题 |
| Milestone 6 | *(本次提交)* | 新增纯逻辑 `performanceStats.ts`（个人胜率、近10场走势、当前/最高连胜、黄金搭档与分享文案）与 7 步 Playwright 全链路 E2E 冒烟脚本 `scripts/e2e-smoke.mjs`（`pnpm test:e2e`）；落地 `pages/stats`（个人战绩）与 `pages/history-detail`（历史球局详情 + 一键再来一局）；首页升级 2×2 均衡入口并打通完赛自动归档；补齐核心边界测试（21/21 通过）与 13 态 375px 实图自检 |

## 3. 验证状态（截至 Milestone 6）

### 已通过
- **类型检查**（`pnpm typecheck`）：0 错误。
- **单元测试**（`pnpm test`）：7 个测试文件、**21/21** 用例通过（`aaCalc`、`rosterImport`、`rotation`、`waterCalc`、`tournamentStore`、`performanceStats`、`edgeCases`）。
- **Playwright 全链路 E2E 冒烟**（`pnpm test:e2e`）：**7/7** 链路全部通过且 0 控制台/页面报错（首页多态 → 15分制发起 → 接龙导入改性别开赛 → 录分/实时战绩榜/复制战报 → AA 算账 → 打水记账 → 个人战绩/历史详情/一键再来一局）。
- **微信小程序编译**（`pnpm build:weapp`）：7.20s 通过，139 模块，8 个业务页面 + `custom-wrapper` 产物齐全（`app-origin.wxss` 16.03 kB）。
- **H5 视觉验收构建**（`pnpm build:h5`）：55.27s 通过。
- **Playwright 视觉自检**（`pnpm visual:capture`）：13 态截图全部生成且 0 报错（新增 `stats-375`、`history-detail-375`），`home-375` / `stats-375` / `history-detail-375` 均经多模态实图复核无挤压溢出。

### 未验证（按验收边界刻意保留）
- 未运行 `scripts/preview-ci.mjs --confirm-preview` 生成微信真机预览码。
- 未在微信开发者工具或真机扫码实测真实 CloudBase 云函数联调与 Weapp 真机字体/渲染一致性。

## 4. 下一步建议（Milestone 6）

1. **端到端交互冒烟测试（Playwright E2E）**：自动跑通「发起球局 → 接龙导入改性别 → 开赛录分 → 战绩榜复制战报 → 赛后 AA 算账」完整链路，防回归。
2. **个人战绩统计页 & 历史球局详情**：对接线上 `getMyPerformanceStats` 与 `getMyTournaments`，补齐首页点击历史球局进入对应态与个人胜率/连胜面板。
3. **用户视觉验收与真机首检**：待用户有空时，先看 H5 浏览器交互与 `.visual-qa/` 截图微调细节，再经用户当轮授权后执行 `pnpm build:weapp && node scripts/preview-ci.mjs --confirm-preview` 进行真机最终核验。
