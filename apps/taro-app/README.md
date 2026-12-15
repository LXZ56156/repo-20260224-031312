# 羽球轮转助手 v7 (`apps/taro-app`)

基于 **Taro 4 + React 18 + TypeScript + Vite 4 + Tailwind CSS (`weapp-tailwindcss`)** 的双端（H5 + 微信小程序）工程，复用仓库根目录既有 `cloudfunctions/`。

## 技术栈与架构约束

- **框架与构建**：`@tarojs/*` `4.3.3` + `vite` `4.5.x` + `tailwindcss` `3.4.x` + `weapp-tailwindcss` `4.3.x` + `vitest` `1.6.x`。
- **纯逻辑层隔离**：`src/core/*` 与 `src/store/*` **禁止引入 `@tarojs/taro`**，确保 Vitest 零 mock 秒跑、逻辑与视图彻底解耦（存储层使用 `globalThis.wx` / `globalThis.localStorage` 双端守卫）。
- **性能隔离**：现场录分卡片（`src/pages/match/index.tsx`）使用 `<CustomWrapper>` 隔离，避免微信端点击 `+1 / -1` 触发整页 `setData`。
- **双端视觉一致性**：`src/components/SafeNavBar.tsx` 在 H5 端内置 1:1 微信小程序右上角胶囊占位（87×32px），支持在桌面浏览器直接完成绝大多数布局与视觉验收。

## 常用命令（在 `apps/taro-app/` 目录执行）

```bash
pnpm install           # 安装依赖（已通过 .npmrc 配置 shamefully-hoist）
pnpm typecheck         # TypeScript 严格类型检查
pnpm test              # Vitest 单元测试（14 文件 / 45 用例）
pnpm test:e2e          # Playwright 8 步全链路交互 E2E 测试（需先 build:h5）
pnpm dev:h5            # 启动 H5 实时预览（推荐日常视觉调试）
pnpm build:h5          # 构建 H5 生产产物（dist/h5）
pnpm build:weapp       # 构建微信小程序产物（dist/weapp）
pnpm visual:capture    # 构建后启动无头 Edge/Chrome 抓取 13 态 375px/390px 截图至 .visual-qa/
```

## 按需真机预览码（仅人工显式确认后使用）

需在仓库根目录 `.env.local` 配置 `MP_APPID` 与 `MP_PRIVATE_KEY_PATH`，先完成 `pnpm build:weapp`，再显式携带安全锁参数运行：

```bash
node scripts/preview-ci.mjs --confirm-preview
```

生成的二维码保存于 `.visual-qa/preview-qr.jpg`（已被 `.gitignore` 忽略）。此脚本绝不会发布线上版本或修改云函数。

## 页面与核心模块一览

### 页面（`src/pages/*`）
- `src/pages/home`：首页球局列表（2×2 快捷入口、单行「口令入局」条，含 H5 场景切换：常规 / 24人大局 / 空态）
- `src/pages/launch`：发起球局（场地数、11/15/21 分制、混双性别均衡、3 种赛制与轻量工具入口）
- `src/pages/lobby`：赛事大厅（微信 `#接龙` 性别可视化导入、固搭轮换、红蓝小队一键均衡、「邀请口令」一键复制）
- `src/pages/match`：现场赛程与录分（`<CustomWrapper>` 局部记分、轮次/待录分极速筛选、换搭档与中途替补、`+ 加赛一轮` / `归档本场`、深色 `LIVE PODIUM` 领奖台与「排阵公平度体检」）
- `src/pages/aa-calc`：费用 AA 计算（按分守恒、自定义权重、垫付净额与「场租快填」快捷芯片）
- `src/pages/water`：独立打水记账（1 步快记胜负瓶数、按球局 ID 持久化、重复/交叉 ID 去重零和校验、撤销/清空与复制结算）
- `src/pages/stats`：个人战绩统计（时间窗口切换、胜率走势条、连胜与黄金搭档、内联「我的球友名片」编辑与云同步）
- `src/pages/history-detail`：历史球局详情（`FINAL PODIUM` 领奖台、完整比分明细、一键再来一局与离屏 Canvas 高清战报长图预览/下载）

### 纯逻辑与双端适配层
- `src/core/*`：零 `@tarojs/taro` 纯逻辑核心（`aaCalc` / `rosterImport` / `rotation` / `waterCalc` / `performanceStats` / `substitution` / `scheduleFairness` / `userProfile` / `posterModel` / `shareInvite`）
- `src/store/*`：零依赖双端持久化状态仓（`tournamentStore` / `profileStore`，使用 `useSyncExternalStore` + `wx` / `localStorage` 守卫）
- `src/platform/cloud.ts`：双端 CloudBase 适配层（Weapp 幂等调用既有云函数，覆盖球局同步、球友名片与邀请口令，H5 自动降级本地）
- `src/platform/posterCanvas.ts`：H5 离屏 750px Canvas 高清战报长图渲染与 PNG 下载器

更多阶段进度与交接细节见 [`docs/tasks/v7-taro4-rewrite-handoff.md`](../../docs/tasks/v7-taro4-rewrite-handoff.md)。
