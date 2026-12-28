# 羽球轮转助手 v7 双端架构与云契约

## 1. 目录分层（`apps/taro-app/src/`）
```text
src/
├── core/           # 零 @tarojs/taro 纯逻辑核心（Vitest 零 mock 毫秒级测试）
│   ├── aaCalc.ts           # 分币守恒费用 AA 分摊、女生减免、按颗算球费与紧凑群账单合并
│   ├── rosterImport.ts     # 微信 #接龙 智能解析与性别识别
│   ├── rotation.ts         # 多人轮转 / 固搭圆桌 / 红蓝小队 3 种排阵引擎 + 轮空名单与满场评估
│   ├── scheduleFairness.ts # 场次极差 / 连打轮数 / 重复搭档公平度体检
│   ├── substitution.ts     # 换搭档与中途退赛替补（保护已完赛不可变）
│   ├── waterCalc.ts        # 独立打水零和记账、交叉 ID 去重与最小笔数贪心结清方案
│   ├── performanceStats.ts # 个人胜率 / 走势 / 连胜 / 黄金搭档 / 最难缠对手与险胜局聚合
│   ├── userProfile.ts      # 球友名片规范化与校验
│   ├── posterModel.ts      # 战报长图结构化数据模型
│   ├── shareInvite.ts      # 邀请口令生成与智能解析
│   ├── shareDefaults.ts    # 全站微信转发/朋友圈文案与空/本地 ID 安全兜底
│   ├── routeFallback.ts    # 旧版 15 页分享路径与小程序码 scene 零 404 映射
│   ├── tournamentList.ts   # 首页「我的赛事」状态计数、筛选与排序
│   └── cloudNormalizer.ts  # CloudBase 原始摘要/完整文档容错归一化（防 NaN、兼容单打与历史比分/时间戳格式）
├── store/          # 零 @tarojs/taro 双端响应式状态仓（useSyncExternalStore + wx/localStorage 守卫）
│   ├── tournamentStore.ts  # 当前/历史球局状态机、固搭互换、云端水合与防抖持久化（WeApp 零 Mock 泄漏）
│   ├── profileStore.ts     # 当前用户球友名片/openid/pendingSync 状态与旧 key 无损迁移
│   └── tabBarStore.ts      # 常驻保活 3-Tab 选中态与切换过渡同步
├── platform/       # 端能力适配层（唯一允许集中封装 Taro/Cloud/Canvas API 的层级）
│   ├── cloud.ts            # CloudBase 幂等桥接、错误脱敏、超时重试、login/头像换链与 waterSession 协作
│   ├── clipboard.ts        # 跨端复制 + 微信隐私 104 拒签引导
│   ├── windowMetrics.ts    # 统一安全窗口/胶囊尺寸获取（仅用 getWindowInfo，零 getSystemInfoSync）
│   └── posterCanvas.ts     # 双端离屏 750px Apple 瓷釉浅色战报长图渲染与相册 openSetting 闭环
├── components/     # 跨端共享组件
│   ├── ui/                 # 11 大 Design System 原语库（含纯 View AppButton、PillTag、ModalSheet、PlayerAvatar）
│   ├── FloatingTabBar.tsx  # 常驻保活 3-Tab iOS 26 液态玻璃悬浮药丸 Dock（含底边护裙）
│   ├── SafeNavBar.tsx      # 双端胶囊安全区导航栏（Weapp 动态读取系统胶囊，H5 1:1 模拟）
│   ├── GenderBadge.tsx     # 性别徽章（纯几何圆点 + 文字双编码）
│   └── SyncStatusBadge.tsx # 乐观云同步状态指示（正常态极简圆点，异常态展开重试胶囊）
├── app.css         # 瓷釉浅色表面类、液态玻璃 Dock、.ios-glass-subbar 与 .input-shell（零 @media/@supports 后置规则）
└── pages/          # 9 个业务页面（3-Tab 首页/发起/我的 + lobby / match / aa-calc / water / history-detail / share-entry）
```

## 2. 与既有 `cloudfunctions/` 契约映射
v7 前端直接复用根目录既有 CloudBase 云函数（环境 `cloud1-1ghmqjyt6428702b`），所有写操作携带幂等 `clientRequestId`：

| v7 前端接口 (`src/platform/cloud.ts`) | 线上云函数 | H5 降级策略 |
|---|---|---|
| `fetchMyTournaments` | `getMyTournaments` + `tournaments` 集合批量补全 | 返回内置场景数据（常规 / 24人大局 / 空态） |
| `fetchTournamentDetail` | `tournaments.doc(id).get()` + `cloudNormalizer` | 返回 `null`（H5 使用本地 store） |
| `fetchCompletedHistory` / `fetchCompletedTournamentById` | `getMyTournaments` 已完赛 + `tournaments` 集合水合 | 合并本地缓存与内置历史战绩 |
| `cloudLogin` | `login` | H5 返回本地预览 ID |
| `cloudCreateTournament` / `cloudCloneTournament` | `createTournament`（保留自定义 `courts`/`pointsPerGame`） / `cloneTournament` | 本地即时创建/克隆并持久化 `localStorage` |
| `cloudAddPlayers` | `addPlayers` | 本地写入并更新状态 |
| `cloudStartTournament` | `updateSettings` + `startTournament`（10s 超时）+ 回拉真实云端赛程 | 本地纯逻辑引擎生成排阵 |
| `cloudSubmitScore` / `cloudScoreLock` | `scoreLock`（失败自动 `release`）+ `submitScore`（云端拒收自动回滚本地比分） | 乐观更新本地比分 + 状态同步 |
| `cloudGetUserProfile` / `cloudSaveUserProfile` | `getUserProfile` / `saveUserProfile`（传空不覆盖旧头像） | 本地 `profileStore` 持久化 |
| `cloudUploadAvatar` / `cloudResolveAvatarUrls` | CloudBase Storage + `getTempFileURL`（30min 缓存） | H5 优雅降级首字圆标 |
| `cloudGenerateShareCode` / `cloudJoinTournament` | `generateShareCode`（落 `pages/share-entry/index`） / `joinTournament`（内联名片先云端成功再落盘） | 本地生成 `【羽球局:#<id>】` 并支持受邀确认页直达入局 |
| `cloudWaterSession` / `cloudFeedbackSubmit` | `waterSession`（V1/V2 多人云打水协作）/ `feedbackSubmit` | 离线或 H5 自动降级本地打水账本 |
| `cloudFinishTournament` / `cloudDeleteTournament` | `finishTournament` / `deleteTournament` | 本地归档快照 / 删除并持久化 |
| `cloudRemovePlayer` / `cloudSetPlayerSquad` / `cloudManagePairTeams` / `cloudUpdateSettings` | `removePlayer` / `setPlayerSquad`（4 并发差量分批）/ `managePairTeams`（固搭换位同步）/ `updateSettings` | 本地实时更新名单、分队、固搭与赛制 |

> **SWR 秒开缓存策略（非 H5 真机）**：`home`（`badminton_v7_home_cloud_cache_v1`）与 `stats`（`badminton_v7_stats_history_cache_v1`）按 `openid` 隔离持久化最近一次真实云端快照，冷启动 0ms 瞬出真实数据并后台静默刷新；清理本地缓存时一并清除。

## 3. 架构红线（由 `pnpm arch:check` Rules A-K 自动强制）
1. **Rule A–E**：`src/core/*` 与 `src/store/*` 严禁 `@tarojs/taro`；全仓禁 `: any` / `as any` 与生产 `console.log`；路由跳转 100% 命中 `src/app.config.ts`；`pages/match` 保留 `<CustomWrapper>`。
2. **Rule F–K**：`<Text>` 禁直接设高/行高/flex；`project.config.json` 必须 `es6: false, enhance: false`；`src/app.css` 与 `dist/weapp/app-origin.wxss` 严禁在 `@media (prefers-reduced-motion: reduce)` 后存在规则；禁 `space-y-*` / `space-x-*`；禁 `getSystemInfoSync`；全量注册页面必须开启 `enableShareAppMessage: true` 与 `enableShareTimeline: true`。
