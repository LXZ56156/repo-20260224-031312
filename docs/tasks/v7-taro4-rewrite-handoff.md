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
| Milestone 6 | `ddf0774` | 新增纯逻辑 `performanceStats.ts`（个人胜率、近10场走势、当前/最高连胜、黄金搭档与分享文案）与 7 步 Playwright 全链路 E2E 冒烟脚本 `scripts/e2e-smoke.mjs`（`pnpm test:e2e`）；落地 `pages/stats`（个人战绩）与 `pages/history-detail`（历史球局详情 + 一键再来一局）；首页升级 2×2 均衡入口并打通完赛自动归档；补齐核心边界测试（21/21 通过）与 13 态 375px 实图自检 |
| Milestone 7 | `20087c1` | 375px 视觉微雕与高频实战功能增强：赛程页新增「全部 / 待录分 / 第N轮」极速筛选条、完赛归档直达横幅、现场「+ 加赛一轮」与「归档本场」；打水记账页接入按球局 ID 持久化与「清空」按钮并修复 375px 副标题孤行换行；大厅页修复导入提示单字孤行换行；新增 `tournamentStore` 状态机单测（22/22 通过）并扩展 E2E 覆盖待录分筛选与加赛流程 |
| Milestone 8 | `c7227a0` | 现场「中途换人 / 退赛替补」与「一键换搭档」：新增纯逻辑 `src/core/substitution.ts`（保护已完赛记录不可变、同场重复人员自动冲突跳过、场下替补候选计算）及 4 项单测（总计 26/26 通过）；`tournamentStore` 与 `pages/match` 接入未完赛卡片「换搭档」与可展开「替补」面板（支持「仅本场 / 全部未完赛」作用域切换）；375px 实图复核四按钮单行对齐零溢出，E2E 7/7 通过 |
| Milestone 9 | `9e43b59` | 排阵公平度实时体检与费用 AA 场租快填：新增纯逻辑 `src/core/scheduleFairness.ts`（计算场次极差 `loadGap`、最长连打轮数 `maxConsecutiveRounds`、重复搭档对数 `repeatedPartnerCount`、公平度评级与人均场次明细）及 3 项单测（总计 29/29 通过）；`pages/match` 战绩榜接入「排阵公平度体检」卡片；`pages/aa-calc` 新增 375px 单行对齐的「场租快填」（¥120 / ¥160 / ¥200 / ¥240）快捷芯片并实图验收通过 |
| Milestone 10 | `c2eb6be` | 球友名片云同步与高清战报长图 Canvas 导出：新增纯逻辑 `src/core/userProfile.ts`（昵称/性别/云头像规范化与安全校验，对齐既有 `saveUserProfile` 云函数）与 `src/core/posterModel.ts`（战报长图结构化数据模型）及 7 项单测（总计 36/36 通过）；新增零 `@tarojs/taro` 的 `src/store/profileStore.ts` 与 `cloudGetUserProfile` / `cloudSaveUserProfile` 桥接；`pages/stats` 接入首字头像、性别徽章与内联「我的球友名片」编辑抽屉并实图修复 375px 英文副标折行；`pages/history-detail` 接入离屏 HTML5 Canvas 高清战报长图预览与 PNG 一键下载（`src/platform/posterCanvas.ts`），E2E 7/7 覆盖名片编辑与战报图生成全链路 |
| Milestone 11 | `a528a58` | 球局邀请口令与口令快速入局闭环：新增纯逻辑 `src/core/shareInvite.ts`（生成微信群可复制口令文案 `【羽球局:#<id>】` 与智能口令解析，对齐 `generateShareCode` 32 字符正则）及 4 项单测（总计 40/40 通过）；`src/platform/cloud.ts` 接入 `cloudGenerateShareCode` 与 `cloudJoinTournament` 桥接；`pages/lobby` 新增「邀请口令」一键复制芯片，`pages/home` 新增 375px 单行「口令入局」轻量条，双屏实图复核零溢出且 E2E 7/7 全通过 |
| Milestone 12 | `e647231` | 全仓深度审计、边界加固与压力/交互测试扩容：完成架构红线与路由死链审计（0 `@tarojs/taro` 泄漏、0 `any`/TODO/`console.log`、17 处路由跳转 100% 命中注册页面）；修复 3 处隐性边界（`waterCalc.ts` 重复/交叉成员 ID 去重零和保护、`pages/match` 连续替补后 `selectedOutId` 失效自动回退、`pages/lobby` 性别栏 24 人大局 `flex-wrap` 防挤压）；新增 `profileStore.test.ts` 与 `stressInvariants.test.ts`（24 人 4 场地 6 轮零冲突压测 + 1~24 人分摊分币守恒校验，总计 14 文件 **45/45** 通过）；Playwright E2E 扩容至 **8/8**（新增 AA 场租快填实时总价联动与首页口令入局端到端流），并完成 13 态全量视觉巡检 |

## 3. 验证状态（截至 Milestone 12）

### 已通过
- **类型检查**（`pnpm typecheck`）：0 错误。
- **单元测试**（`pnpm test`）：14 个测试文件、**45/45** 用例通过（新增 `profileStore` 与 `stressInvariants` 24 人大规模轮转及分币守恒压测），`src/core/*` 与 `src/store/*` 零 `@tarojs/taro` 依赖。
- **Playwright 全链路 E2E 测试**（`pnpm test:e2e`）：**8/8** 链路全部通过且 0 控制台/页面报错（含 AA 场租快填 `¥240 -> ¥330.00` 联动与首页口令 `【羽球局:#mock_sat_01】` 入局实测）。
- **微信小程序编译**（`pnpm build:weapp`）：10.49s 通过，146 模块，8 个业务页面 + `custom-wrapper` 产物齐全。
- **H5 视觉验收构建**（`pnpm build:h5`）：1m 8s 通过，675 模块。
- **Playwright 视觉自检**（`pnpm visual:capture`）：13 态截图全部生成且 0 报错，多模态全量巡检（常规/24人大局/空态/发起/接龙/小队/录分/战绩榜/AA/打水/个人战绩/历史详情）对齐零溢出。

### 未验证（按验收边界刻意保留）
- 未运行 `scripts/preview-ci.mjs --confirm-preview` 生成微信真机预览码。
- 未在微信开发者工具或真机扫码实测真实 CloudBase 云函数联调与 Weapp 真机字体/渲染一致性。

## 4. 下一步建议（用户验收与真机首检）

1. **用户 H5 视觉与交互验收**：启动 `pnpm dev:h5` 或直接查阅 `.visual-qa/` 13 态 375px/390px 截图，重点核对首页「口令入局」、大厅「邀请口令」、赛程换搭档/替补与公平度体检、费用 AA 场租快填、个人战绩名片编辑与历史详情高清战报长图预览/下载。
2. **真机首检（需用户当轮明确授权）**：经用户确认后，执行 `pnpm build:weapp && node scripts/preview-ci.mjs --confirm-preview` 生成微信体验预览码，真机核验 CloudBase 云函数联调（含 `getUserProfile` / `saveUserProfile` / `generateShareCode` / `joinTournament`）、胶囊安全区与字体渲染一致性。
3. **可选后续增强**：小程序端 `Canvas 2D` 相册保存战报海报、多管理员协作（`manageCoManagers`）与云端历史分页加载。
