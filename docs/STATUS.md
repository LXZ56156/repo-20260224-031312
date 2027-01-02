# 当前状态（Single Source of Truth）

- **活跃分支**：`v7/taro4`（工作树 `D:\projects\badminton-miniapp\worktrees\v7-taro4`）
- **线上基线**：`main` 严格锁定 `702625a`（`6.1.2-702625a`，2026-09-14 发布），禁止触碰
- **当前阶段**：**v7.2 UI 规范化升级封板并已直推手机（`2650305`，2027-01-02）—— 9 段式权威规范 + Token 单源收敛 + 去 AI 味留白 + `arch-check` Rules A–M 全绿**
  - **v7.2 UI 规范化升级（`2650305`，2027-01-02）**：
    1. **权威规范与基础层**：[`docs/DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) 升级为 9 段式 v7.2 规范（YAML Token、4 层浅色表面阶梯、6 档字阶、4px 网格与 Anti-Divider、4 档动效物理曲线、主按钮翡翠双阶微渐变锁定、去 AI 味清单与 WeApp 红线）；新建零 `@tarojs/taro` 依赖单源 [`apps/taro-app/src/theme/tokens.ts`](../apps/taro-app/src/theme/tokens.ts)（`COLORS` / `PLACEHOLDER_STYLE`）；`tailwind.config.js` 对齐 v7.2、移除死 Token `accent.lime`、补齐 `court.secondary`/`court.placeholder`/`accent.roseSoft`；`app.css` 修正渐变主按钮注释、`.sticky-bottom-fade` 升级为 7 档非线性 Alpha 渐隐、`.app-btn-danger` 收敛至 `#FFF1F2`/`#E11D48`、动效统一 4 档时长/曲线。
    2. **9 页 + 公共组件 + 离屏战报全量收口**：5 路并行改造 `match`/`launch`/`water`/`share-entry`/`lobby`/`home`/`stats`/`aa-calc`/`history-detail`/`posterCanvas.ts`/公共组件（仅 `GenderBadge` 无需改动）；清零全站 `text-[9px]` 与杂色 `#DC2626`/`#FF3B30`/`#64748B`，`pages/**/*.tsx` 与 `components/**/*.tsx` 裸 Hex **0 残留**；`posterCanvas.ts` 收敛 31 处至 `COLORS` 并将 3 处专用色归类顶部 `POSTER_ACCENTS`；按 Anti-Divider 原则移除冗余装饰分割线（保留 Inset Grouped 结构行分隔与吸顶底缘）。
    3. **门禁升级与真机推送**：`scripts/arch-check.mjs` 新增 **Rule L（error）** 拦截 `text-[9px]` 与废弃杂色、**Rule M（warn）** 扫描 `src/pages/`（排除 `.config.ts`）裸 Hex；已执行 `cli.bat close → cache --clean all → open → auto-preview --auto-preview-type mobile` 成功直推手机微信（AppID `wxf6f4e0b09e293521`）。
  - **M31 复检尾单 14 项清零（`0c5b118`，2026-12-30）**：
    1. **WeApp 原生实拍闭环（3 项）**：`history-detail` 查无历史球局对齐 `share-entry` 的 `hero-dark` 居中错/空态卡片（图标 + 主副文案 +「重新加载 / 返回首页」）；`lobby` 状态胶囊与同步状态收敛至顶部眉栏、标题全宽排布，彻底消除 393px 单字孤行；清全量缓存后单独复测 `pages/launch/index`（`redirectTo` 3.32s）与 `pages/match/index`（`redirectTo` 3.31s），零阻塞、`exceptions=0, consoleErrors=0`。
    2. **H5 视觉与极端窄屏回归清零（3 项）**：`launch` 顶部双快捷卡重构为顶行图标+右上角 `↗`、底行标题副标题独占，收紧纵向间距后 `393×852` 展开「更多设置」主钮仍一屏完整露出，`320×568` 预设胶囊与「更多设置」零重叠；`home` 列表卡片重构为双行布局（次行全宽模式/人数/局数+右对齐精简时间），`360px` 与 WeApp 真渲染下零截断。
    3. **并发与逻辑回归清零（8 项）**：`water` 拆分 `roomEpochRef` 与 `fetchSeqRef` 避免 8s 轮询吞掉在途写回调，新增 `flushingPendingRef` 互斥锁、逐条推进 `pendingOps` 并全链路透传 `clientRequestId: opId`，`addPlayer` 仅在解析到非空 `syncedRealId` 后出队重写；`match` 回滚比分同步清理 `unsyncedScoreMatchIdsRef` 并改用稳定键 `` `${tournament.id}_${m.id}` ``；`FloatingTabBar` 切 Tab 取消旧 rAF/timer 并加 `switchSeqRef` 防快切串台；`history-detail` WeApp 兜底 2D `<Canvas>` 放宽至 `1700px` 覆盖 12 行战报最大高度 `1558px`；`tournamentStore` `loadCompletedHistory()` 配额裁剪落盘后返回实际持久化切片并补齐 Vitest 回归用例。
  - **M31（`0c028c0`，全量 `RENDER_AUDIT_BACKLOG.md` 审美/交互/逻辑/跨端闭环，2026-12-30）**：
    1. **核心纯逻辑与状态仓加固（111/111 Vitest 通过）**：修复 `cloudNormalizer` 旧版 `tp_0` 冲突、`cloudRoundIndex` 映射与未完赛比分误判；`shareInvite` 放宽至 64 位支持 36 位 UUID；`routeFallback` 拦截无效 `scene` 查询串；`waterCalc` 按 `id` 归并防同名自转账与有效笔数统计；`performanceStats` 优先按稳定 `id` 聚合并双向排除本人；`aaCalc` 整数权重基消除 `0.03` 元尾差、垫付人唯一守恒并排除免单人；`rosterImport` 过滤请假/手机号/日期/群公告、括号感知切分与 Emoji 安全截断；`rotation` 补全小队失衡/固搭奇数轮空评估、8 人 2 场混双/超 7 轮寻优与续排自动偏移；`posterModel` 0 局不颁奖与并列名次；`scheduleFairness` 0 场返「待排阵」并纳入连打/固搭维度；`profileStore` `hydrateFromCloud` 切号重置；`tournamentStore` 幂等合并 v6 全部历史 key、100 条容量自适应裁剪、`flushPersist()` 刷盘与 `getLastStorageError()` 配额反馈。
    2. **跨端桥接与公共 UI 原语升级**：`ModalSheet` 遮罩 `catchMove` 与内容卡片兄弟解耦（解除 WeApp 吞滚动）+ H5 body 引用计数锁滚 + `position='top'` 软键盘避让；`FloatingTabBar` 3-Tab 保活各自保存并恢复滚动位置；`SafeNavBar` 320px 标题自适应防截断 + 真机移动 H5 轻量顶栏 + `44px` 返回热区；`GenderBadge` 交互态透明外扩热区；根组件包裹 `ErrorBoundary` 并内置「重试加载 / 返回首页」；`posterCanvas` 新增 WeApp 隐藏 `<Canvas type="2d">` 兜底、iOS/微信 H5 长按保存提示、空 `rows` 占位与 1–2 人/并列领奖台；`clipboard` 升级 iOS Safari `setSelectionRange` 降级；`cloud` 历史拉取扩至 10 页并导出 `fetchMyTournamentsPaged`；`app.css`/`index.html` 新增低端安卓 `.no-glass-fallback` 实底兜底、消除 H5 `.taro_page` 过渡 `transform` 偏移并彻底清零 `dist/weapp/app-origin.wxss` 中的 H5 `taro-*-core` 选择器。
    3. **9 页极端视口（320/360/393/430）审美、触控手感与并发闭环**：`home` SWR 失败轻提示、360px 筛选条零吞字、320px 双按钮防截断、列表时间独立不截断、Tab 0 切回刷新与 44px 删除热区；`launch` 360px 预设单行、展开「更多设置」一屏完整露主钮、320px `SegmentTabs` 自适应与建局清空草稿；`share-entry` `cloud://` 头像换链、消除冷启动骨架闪烁与跳转失败复位锁；`lobby` 直达骨架防旧局闪现、非 `draft` 全面锁定、删人/改性别/换队串行入队防“诈尸”、全宽单行副标题无寡字；`match` 完赛/速结云端失败回滚、`finishingRef` 前置、`finished` 禁用加赛、「换搭档」卡片内预览确认+一键撤销、切局状态重置与 `useDidShow` 保护本地未同步比分；`water` 拆分 `requestSeqRef` + `PendingWaterOp` 离线队列合并重试、防重锁、窄屏换行与 24 人定高内滚；`aa-calc` 320px 与 `99999.99` 大额零截断、名单双层结构 + 44px 删除热区、`historyId` 骨架；`stats` 反馈贴顶避让软键盘、全量清理非核心缓存、独立路由 `useDidShow` 刷新与 `useRef` 锁；`history-detail` 隐藏 Canvas 兜底、自适应战报弹窗高度、`<3` 人/并列/空榜单领奖台与全站单位文案统一。
  - **生产云函数事故根治、提速与 5 分钟告警门禁（`7076420` → `f789f12`，2026-12-30）**：
    - 全量 **26/26 云函数**升级锁定 `Nodejs20.19`/`Nodejs18.15`（0 残留 `Nodejs16`，彻底根治 `443` 冷启动崩溃）；`ensureCollection` 容器级 `WeakMap` 缓存同步 26 函数；`scoreLock` 并行读快速路径 + 核心 8 函数升配 `512MB`；上线 CLS 5 分钟级 `443/433` 微信+邮件告警与 `npm run check:cloud:live` 部署后只读烟测硬门禁。
- **最新自动化门禁与实拍结果（全绿，对应 `2650305`）**：
  - `arch:check`：67 个 TS/TSX 文件、9 个注册页面、40 条路由链接，**Rules A–L 0 违规，Rule M 0 警告**
  - `typecheck`：`tsc --noEmit` **0 错误**
  - `test`：Vitest 18 个测试文件，**111/111 通过**（含 `tournamentStore` 迁移配额裁剪返回值回归单测）
  - 双端生产构建：`build:h5` 与 `build:weapp` 均 0 错误通过（`app-origin.wxss` 实测保留 12 处 `-webkit-backdrop-filter`、零 `@media`/`@supports`/`taro-*-core`，7 档 `.sticky-bottom-fade` 完整保留）
  - `e2e:smoke`：Playwright **10/10 端到端链路通过，0 运行时错误**
  - `visual:audit`：**14/14 常规视口全通过**（`393×852` & `430×932`，0px 横向溢出、0 胶囊重叠，`visual:baseline` 已同步锁定 `diff=0%`），叠加极端窄屏巡检（`launch-393-expanded` / `home-360` / 全 9 页 `320×568`，**11/11 PASS**，`overflowPx=0`，`launch-393-expanded` 主按钮 `bottom=748 <= dockTop=774`）多模态审图 0 瑕疵
  - 真机预览推送：已执行 `cli.bat close → cache --clean all → open → auto-preview --auto-preview-type mobile` 成功直推手机微信（AppID `wxf6f4e0b09e293521`）
  - 根目录 `npm run check`（`0c5b118` 验证基线）：**3/3 全通过**（`water-v2-cloud-bootstrap` + `deprecated-wx-api` + `check-cloud-common` 234 文件 0 差异）
  - 微信开发者工具原生真渲染实拍（`0c5b118` 验证基线）：M31 15 态 + 补测 5 态关键页 **全部通过，`exceptions=0, consoleErrors=0`**；本轮 `2650305` 已直推手机待人工点检
  - 生产云函数实测 `npm run check:cloud:live`：**26/26 Active（0 个 `Nodejs16`）、26/26 只读烟测通过、近 10m CLS 0 个 `443/433` 异常**；云函数单测 **81/81 通过**

## 历史里程碑摘要
- **M28–M30** (`ed63f95` → `5a5ff16`)：老用户零 404 分流与 `share-entry` 落地页、全站 9 页 Apple HIG 界面与高频球馆交互升级、首页/战绩 SWR 本地秒开缓存、WXSS `-webkit-backdrop-filter` 与 `@supports` 外迁排雷、`<ModalSheet>` 统一弹窗、7 步硬门禁（Rules A–K）与全量 26 云函数上线。
- **M27** (`a2df060` → `f3c307b`)：纯 `<View>` `AppButton` 消除 iOS 3x 边角毛刺、常驻保活 3-Tab 液态玻璃 Dock 壳、锁定 `es6: false, enhance: false` 根治真机 TabBar 崩溃。
- **M21–M26** (`f8234b4` → `0d43946`)：Apple 瓷釉玉光浅色体系 + iOS 26 Crystal Clear 液态玻璃、`lucide-react-taro@1.5.2` 全矢量图标、iPhone 16/Pro Max 基线、`SkeletonCard` 骨架屏、Rule F `<Text>` 居中静态门禁。
- **M13–M20** (`e56ef29` → `01679b4`)：文档瘦身与三层自动化验收基建、双端离屏 Canvas 战报、`cloudNormalizer` 归一化层、$K_8$ 0 重复搭档、拉普拉斯平滑黄金搭档。
- **M1–M12** (`214a838` → `0bb9350`)：Taro 4 + React 18 + TS + Vite 4 + Tailwind + `weapp-tailwindcss` 工程骨架、3 种赛制排阵、AA 分币守恒、打水记账、24 人 4 场地压力不变量测试。

## 当前验收状态与新会话交接（Next Steps）
1. **已交付就绪**：
   - **v7.2 UI 规范化升级**（[`docs/specs/ui-upgrade-plan.md`](specs/ui-upgrade-plan.md)）已全部落地并合入 `origin/v7/taro4`（`2650305`），7 步 `pnpm verify`（Rules A–L 0 违规 / Rule M 0 警告 / 111/111 单测 / 10/10 E2E / 14/14 基线 `diff=0%`）、11/11 极端窄屏校验全绿，并已清全量缓存直推手机微信预览。
   - **M31 全量渲染审计 Backlog + 复检 14 项尾单**（`0c5b118`）与 **26/26 CloudBase 生产云函数**（`Active`、`Nodejs20.19`/`Nodejs18.15`、0 残留 `Nodejs16`、CLS 5 分钟级告警 + `npm run check:cloud:live`）均维持就绪。
2. **上线提审前最后 2 项人工确认**：
   - ① 在刚推送的手机微信预览版（`2650305`）点检本轮视觉收口项：`launch` 展开更多设置、`home` Hero 与双行卡片、`lobby` 概览卡、`water` 快记/结算及 `胜/负` 圆标、`stats` 胜率与近 10 局及 `险胜` 角标、`history-detail` 战绩榜/赛程明细及 `并列` 角标、`aa-calc` 快填区、各页滚动至底部的 7 档渐隐护裙；
   - ② 登录微信公众平台 `mp.weixin.qq.com` 确认《用户隐私保护指引》包含「剪切板 / 相册（仅写入）/ 昵称头像性别」，即可上传体验版并提交微信审核（提审/发布须当轮显式授权）。
3. **关键微信工程红线（详阅 `DESIGN_SYSTEM.md` §7 与 `ACCEPTANCE_PLAYBOOK.md` §3–4）**：
   - `project.config.json` 保持 `"es6": false, "enhance": false`；
   - `app.css` 严禁包含 `@media (prefers-reduced-motion: reduce)`、`@supports` 块与 H5 `taro-*-core` 选择器（均统一置入 `src/index.html`），`package.json` 保持 `browserslist` 覆盖 `iOS >= 12` 保留 `-webkit-backdrop-filter`；
   - 严禁 `space-y-*` / `space-x-*`、`getSystemInfoSync`、`<Text>` 直接设高/行高/flex、新增 `text-[9px]` 或废弃杂色（由 `arch-check` Rules A–M 拦截）；
   - `<ModalSheet>` 保持遮罩 `catchMove` 与内容卡片兄弟解耦（防吞内部 `ScrollView`）+ `z-[100]` + 纯透明度入场；长列表/战报 `<ScrollView scrollY>` 设显式高度，横向 `<ScrollView scrollX enableFlex enhanced>` 内层加 `flex-shrink-0 w-max`；
   - 大改版 `build:weapp` 后推送或真渲染巡检前**必须**执行 `cli.bat close` → `cli.bat cache --clean all`，彻底清除常驻窗口内存旧 JS 缓存。
4. **真机预览推送（须当轮显式授权）**：
   - 直推 iOS 真机：`cli.bat close` + `cli.bat cache --clean all` + `cli.bat auto-preview --auto-preview-type mobile`；
   - 二维码预览：`node scripts/preview-ci.mjs --confirm-preview`（严禁触碰 `main`）。
