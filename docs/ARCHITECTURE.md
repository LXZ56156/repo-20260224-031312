# 羽球轮转助手 v7 双端架构与云契约

## 1. 目录分层（`apps/taro-app/src/`）
```text
src/
├── core/           # 零 @tarojs/taro 纯逻辑核心（Vitest 零 mock 毫秒级测试）
│   ├── aaCalc.ts           # 分币守恒费用 AA 分摊
│   ├── rosterImport.ts     # 微信 #接龙 智能解析与性别识别
│   ├── rotation.ts         # 多人轮转 / 固搭圆桌 / 红蓝小队 3 种排阵引擎
│   ├── scheduleFairness.ts # 场次极差 / 连打轮数 / 重复搭档公平度体检
│   ├── substitution.ts     # 换搭档与中途退赛替补（保护已完赛不可变）
│   ├── waterCalc.ts        # 独立打水零和记账与交叉 ID 去重保护
│   ├── performanceStats.ts # 个人胜率 / 走势 / 连胜 / 黄金搭档聚合
│   ├── userProfile.ts      # 球友名片规范化与校验
│   ├── posterModel.ts      # 战报长图结构化数据模型
│   ├── shareInvite.ts      # 邀请口令生成与智能解析
│   ├── tournamentList.ts   # 首页「我的赛事」状态计数、筛选与排序
│   └── cloudNormalizer.ts  # CloudBase 原始摘要/完整文档容错归一化（防 NaN、兼容单打与历史比分格式）
├── store/          # 零 @tarojs/taro 双端响应式状态仓（useSyncExternalStore + wx/localStorage 守卫）
│   ├── tournamentStore.ts  # 当前/历史球局状态机、云端文档水合与持久化
│   └── profileStore.ts     # 当前用户球友名片状态与持久化（Weapp 默认空名片并云端水合）
├── platform/       # 端能力适配层（唯一允许集中封装 Taro/Cloud/Canvas API 的层级）
│   ├── cloud.ts            # CloudBase 幂等桥接 + tournaments 集合批量/单文档水合（H5 自动降级本地 mock）
│   └── posterCanvas.ts     # 双端离屏 750px 高清战报长图渲染（H5 PNG 下载 / Weapp 离屏 2D Canvas 保存相册）
├── components/     # 跨端共享组件
│   ├── ui/                 # 9 大 Design System 原语库（含 ToggleSwitch 与滑动 SegmentTabs）
│   ├── SafeNavBar.tsx      # 双端胶囊安全区导航栏（Weapp 动态读取系统胶囊，H5 1:1 模拟）
│   ├── GenderBadge.tsx     # 性别徽章（颜色 + 符号双编码）
│   └── SyncStatusBadge.tsx # 乐观云同步状态胶囊（含呼吸灯）
├── app.css         # 主分支玉绿表面类、跨端 .app-btn-* 按钮样式与 GPU 合成微动效系统
└── pages/          # 8 个业务页面（3-Tab 首页/发起/我的 + lobby / match / aa-calc / water / history-detail）
```

## 2. 与既有 `cloudfunctions/` 契约映射
v7 前端直接复用根目录既有 CloudBase 云函数（环境 `cloud1-1ghmqjyt6428702b`），所有写操作携带幂等 `clientRequestId`：

| v7 前端接口 (`src/platform/cloud.ts`) | 线上云函数 | H5 降级策略 |
|---|---|---|
| `fetchMyTournaments` | `getMyTournaments` + `tournaments` 集合批量补全 | 返回内置场景数据（常规 / 24人大局 / 空态） |
| `fetchTournamentDetail` | `tournaments.doc(id).get()` + `cloudNormalizer` | 返回 `null`（H5 使用本地 store） |
| `fetchCompletedHistory` / `fetchCompletedTournamentById` | `getMyTournaments` 已完赛 + `tournaments` 集合水合 | 合并本地缓存与内置历史战绩 |
| `cloudCreateTournament` | `createTournament`（含 `nickname` / `creatorGender` / `avatar`） | 本地即时创建并持久化 `localStorage` |
| `cloudAddPlayers` | `addPlayers` | 本地写入并更新状态 |
| `cloudStartTournament` | `updateSettings` + `startTournament` + 回拉真实云端赛程 | 本地纯逻辑引擎生成排阵 |
| `cloudSubmitScore` | `submitScore`（仅完赛非平局时携带精确 `cloudRoundIndex` / `cloudMatchIndex`） | 乐观更新本地比分 + 状态同步 |
| `cloudGetUserProfile` / `cloudSaveUserProfile` | `getUserProfile` / `saveUserProfile` | 本地 `profileStore` 持久化 |
| `cloudGenerateShareCode` / `cloudJoinTournament` | `generateShareCode` / `joinTournament` | 本地生成 `【羽球局:#<id>】` 并支持口令/分享参数直达入局 |
| `cloudFinishTournament` / `cloudDeleteTournament` | `finishTournament` / `deleteTournament` | 本地归档快照 / 删除并持久化 |
| `cloudRemovePlayer` / `cloudSetPlayerSquad` / `cloudUpdateSettings` | `removePlayer` / `setPlayerSquad` / `updateSettings` | 本地实时更新名单、分队与赛制 |

## 3. 架构红线（由 `pnpm arch:check` 自动强制）
1. `src/core/*` 与 `src/store/*` **严禁**出现 `@tarojs/taro`。
2. `src/` 下禁止 `: any` / `as any` 与生产代码 `console.log`。
3. 所有页面内 `Taro.navigateTo / redirectTo / reLaunch` 路径必须 100% 命中 `src/app.config.ts` 注册路由。
4. `pages/match` 录分卡片必须保留 `<CustomWrapper>` 局部渲染隔离。
