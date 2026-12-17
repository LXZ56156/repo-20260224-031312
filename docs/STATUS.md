# 当前状态（Single Source of Truth）

- **活跃分支**：`v7/taro4`（工作树 `D:\projects\badminton-miniapp\worktrees\v7-taro4`）
- **线上基线**：`main` 严格锁定 `702625a`（`6.1.2-702625a`，2026-09-14 发布），禁止触碰
- **当前阶段**：**Milestone 17 已完成（双端 UI 底层缺陷根治与 8 页精修全面封板），待用户复验与授权生成新真机预览码**
  - **M17（本轮）**：根治 `preflight: false` 导致全站 `.border / .border-t / .border-b` 缺失 `border-style: solid`（顶栏分割线、微信胶囊、输入框、未选中芯片、录分按钮、领奖台卡片全面恢复 1px 精致描边）以及微信小程序端缺失全局 `box-sizing: border-box` 导致的宽度溢出；修复 Weapp 原生 `<Button>` 默认 `184px` 宽/padding 污染、`SegmentTabs` 与 `ToggleSwitch` 在 Weapp 端 `px/rpx` 单位混用导致的滑块错位、Taro H5 `<Input>` 文本偏上；升级 `match` 轮次筛选与 `stats` 球友视角为原生 `<ScrollView scrollX>`；精修 `launch` 4/3 等分网格芯片、`match` 录分快捷行拆分与实时领奖台标题不截断、`aa-calc` 带 `¥` 前缀金融输入框与 4 等分快填条、`water` 4 列对称选人网格、`history-detail` 经典 2-1-3 错落领奖台。
  - **M16（`9b3258e`）**：根据用户反馈放弃 M14 的暗松绿/泛黄底配色，100% 回归并升华线上 `main` 的**轻专业赛事中控台 · 赛事玉绿**体系（`#18B368` 玉绿 + `#F3F6F8` 清爽冷浅灰 + 玉绿径向柔光 Hero）；修复 Taro H5 `<Button>` 样式覆盖导致 4 处次级/幽灵按钮变白不可见的问题（`名单大厅`、`调整名单`、`撤销`、`复制战报发群`）；修复首页 2×2 快捷卡片标题折行、个人战绩页姓名被截断（`林子轩` → `林...`）、现场录分轮次与战绩视角芯片孤行折行等全部排版缺陷；新增 GPU 合成微动效系统（阶梯入场 `.reveal`、录分弹性跳动 `.score-bump`、进行中呼吸灯 `.live-dot`、分段滑动胶囊 `.seg-indicator`、动画开关 `ToggleSwitch`、抽屉弹簧滑入 `.sheet-up`）。
  - **M15（Phase 3 · `1baee86` → `286ad67`）**：双端闭环与云契约补全（`cloud.ts`、H5 + Weapp 离屏 2D Canvas 战报、`useShareAppMessage` 分享卡片、`preview-ci.mjs`）。
  - **M14（Phase 2 · `cbd8edd`）**：`SafeNavBar` 真实胶囊坐标适配、8 个 UI 原语、8 个业务页面重构与 `<CustomWrapper>` 局部渲染隔离。
  - **M13（Phase 1 · `e56ef29`）**：文档体系瘦身归档（`1 + 4` 活文档）+ 三层自动化验收基建（`arch-check.mjs` / `visual-audit.mjs` / `verify.mjs` / 14 态 Review Board）。
- **最新自动化门禁结果（`pnpm verify` 全绿）**：
  - `arch:check`：50 个 TS/TSX 文件、8 个注册页面、17 条路由链接，**0 违规**
  - `typecheck`：`tsc --noEmit` **0 错误**
  - `test`：14 个测试文件、**45/45 通过**
  - `e2e:smoke`：**8/8 端到端链路通过，0 运行时错误**
  - `visual:audit`：**14/14 视口状态全部通过**（390×844 & 430×932，0px 横向溢出、0 胶囊重叠、0 小热区主按钮）+ 人工多模态复检 10 张核心截图 0 缺陷
  - 双端生产构建：`build:weapp`（6.64s）与 `build:h5`（21.31s）均 0 错误通过

## 历史里程碑摘要
- **M1–M5** (`214a838` → `bf4739c`)：Taro 4 + React 18 + TS + Vite 4 + Tailwind + `weapp-tailwindcss` 工程骨架、3 种赛制（多人轮转 / 固搭循环 / 红蓝小队）、11/15/21 分制、`SafeNavBar`、`tournamentStore`、乐观云同步、独立打水记账。
- **M6–M12** (`ddf0774` → `0bb9350`)：个人战绩页、历史详情页 + 离屏 Canvas 高清战报长图、球友名片云同步、现场换搭档/中途替补/加赛一轮/待录分筛选、排阵公平度体检、AA 场租快填、微信群邀请口令与口令入局、全仓深度审计与 24 人 4 场地压力不变量测试。

## 当前验收状态
1. **桌面一页式验收看板**：`D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app\.visual-qa\review-board.html`（含 6 项体检红绿灯 + 14 个页面状态新旧对比滑块与像素 Diff 视图）。
2. **真机体验码（M16 已过期 · 待重新授权生成 M17）**：`D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app\.visual-qa\preview-qr.jpg` 原先于 `2026-12-16 21:40` 针对 **M16** 通过 `node scripts/preview-ci.mjs --confirm-preview` 生成（约 387 KB，有效约 25 分钟，**现已过期**）。当前最新提交为 **M17（`11049e9`，2026-12-16 22:21）**，待重新授权生成 M17 真机预览码并进行微信扫码实测（未触碰 `main` 与线上云函数）。
