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
pnpm verify            # 一键 5 道硬门禁：arch:check + typecheck + test + test:e2e + visual:audit
pnpm arch:check        # 架构红线静态守卫（0 @tarojs/taro 泄漏 / 0 any / 0 死路由）
pnpm typecheck         # TypeScript 严格类型检查
pnpm test              # Vitest 单元测试与压力不变量（16 文件 / 54 用例）
pnpm test:e2e          # Playwright 8 步全链路交互 E2E 测试（需先 build:h5 或传 --url）
pnpm visual:audit      # 14 态 DOM 几何体检 + 像素 Diff + 生成 .visual-qa/review-board.html
pnpm visual:baseline   # 将当前全态截图锁定为下一阶段基线
pnpm dev:h5            # 启动 H5 实时预览（配合 visual-audit --url http://127.0.0.1:10086 秒级迭代）
pnpm build:h5          # 构建 H5 生产产物（dist/h5）
pnpm build:weapp       # 构建微信小程序产物（dist/weapp）
```

## 按需真机预览码（仅人工显式确认后使用）

脚本会自动依次从 worktree 根目录、`apps/taro-app/` 及主仓 `main/.env.local` 读取 `WX_APPID`/`MP_APPID` 与 `WX_PRIVATE_KEY_PATH`/`MP_PRIVATE_KEY_PATH`（`miniprogram-ci` 亦自动兜底从主仓加载）。先完成 `pnpm build:weapp`，再显式携带安全锁参数运行：

```bash
node scripts/preview-ci.mjs --confirm-preview
```

生成的二维码保存于 `.visual-qa/preview-qr.jpg`（已被 `.gitignore` 忽略）。此脚本绝不会发布线上版本或修改云函数。

## 页面与核心模块一览

### 页面（`src/pages/*`）
- `src/pages/home`（Tab 首页）：焦点球局 Hero 卡、单行「口令入局」条、「我的赛事」状态筛选/排序与原生下拉刷新（含 H5 演示态切换）
- `src/pages/launch`（Tab 发起）：「快速打水」置顶主卡、「费用 AA 计算」轻量条、「完整比赛」紧凑场地/分制快选与 3 种赛制入口
- `src/pages/stats`（Tab 我的）：个人战绩统计、时间窗口切换、胜率走势条、连胜与黄金搭档、内联「我的球友名片」编辑与云端历史水合
- `src/pages/lobby`：赛事大厅（微信 `#接龙` 性别可视化导入、固搭轮换、红蓝小队一键均衡、「邀请口令」一键复制与云端开赛同步）
- `src/pages/match`：现场赛程与录分（`<CustomWrapper>` 局部记分、轮次/待录分筛选、换搭档与中途替补、`+ 加赛一轮` / `归档本场`、轻专业玉绿实时领奖台与「排阵公平度体检」）
- `src/pages/aa-calc`：费用 AA 计算（按分守恒、自定义权重、垫付净额与「场租快填」快捷芯片）
- `src/pages/water`：独立打水记账（1 步快记胜负瓶数、按球局 ID 持久化、重复/交叉 ID 去重零和校验、撤销/清空与复制结算）
- `src/pages/history-detail`：历史球局详情（轻专业玉绿完赛领奖台、完整比分明细、一键再来一局与离屏 Canvas 高清战报长图预览/下载）

### 纯逻辑与双端适配层
- `src/core/*`：零 `@tarojs/taro` 纯逻辑核心（`aaCalc` / `rosterImport` / `rotation` / `waterCalc` / `performanceStats` / `substitution` / `scheduleFairness` / `userProfile` / `posterModel` / `shareInvite` / `tournamentList` / `cloudNormalizer`）
- `src/store/*`：零依赖双端持久化状态仓（`tournamentStore` / `profileStore`，使用 `useSyncExternalStore` + `wx` / `localStorage` 守卫）
- `src/platform/cloud.ts`：双端 CloudBase 适配层（Weapp 幂等调用既有云函数 + `tournaments` 集合水合，H5 自动降级本地）
- `src/platform/posterCanvas.ts`：双端离屏 750px Canvas 高清战报长图渲染器（H5 导出 PNG 下载 / Weapp 离屏 2D Canvas 导出并保存相册）

更多权威协作规则、架构契约与阶段进度见 [`docs/README.md`](../../docs/README.md) 与 [`docs/STATUS.md`](../../docs/STATUS.md)。
