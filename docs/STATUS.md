# 当前状态（Single Source of Truth）

- **活跃分支**：`v7/taro4`（工作树 `D:\projects\badminton-miniapp\worktrees\v7-taro4`）
- **线上基线**：`main` 严格锁定 `702625a`（`6.1.2-702625a`，2026-09-14 发布），禁止触碰
- **当前阶段**：**v7.3 路线 A 交互升级 + 真机 60/120fps 优化 + 赛程/录分拆页收口并已直推手机（`ea87cb2`，2027-01-02）—— 10 页 15 态全绿 + 原生 DevTools 自动滚动实测通过**
  - **v7.3 交互升级、流畅度根治与赛程/录分拆页（`2cfa813` → `ea87cb2`，2027-01-02）**：
    1. **路线 A 7 项拍板交互落地（`2cfa813`）**：
       - **A3** `RollingDigits`（`score` / `aa-calc`）；**B2** `matchMomentum.ts` + 双色势头波峰条与「连得 X 分」；**C1+C3** `ModalSheet` `variant='sheet' | 'fade'`（`history-detail` 战报抽屉用 C1 景深抽屉，`home`/`stats` 表单弹窗锁定 C3 纯透明度防光标错位）；**D1** `HoldConfirmButton`（`lobby`「长按取消」防误触）；**T1** `toastStore.ts` + `TopToastHost`（贴顶胶囊 + 一键撤回）；**E1** 负向战绩/连败/负净胜分收敛至石板灰与暖琥珀缓冲；**F1** `MiniCourtIndicator` 纯 CSS 双打半场发球线框（偶右奇左 + 轻点切发球）。
    2. **真机 60/120fps 合成层深度优化（`732cfaf`）**：根治 6 处掉帧瓶颈——`HoldConfirmButton` 移除 42Hz `setInterval setData` 与 `conic-gradient`（改 1 次 boolean + GPU `scaleX` + 双半圆 `rotate` 顺时针 0→360°）；`RollingDigits` 移除双层 `setData`/`setTimeout`/`mask-image`（改单节点交替 GPU keyframe `scoreRollUpA/B`）；移除 `.liquid-lens-body` 嵌套双重 `backdrop-filter` 与 `.ios-glass-pill` 批量模糊（`app-origin.wxss` `-webkit-backdrop-filter` 从 14→9 处）；`ModalSheet` 去除全屏 `backdrop-blur`、`top-toast-pill` 去除叠加模糊、`.page-depth-content` 去除 `filter: brightness`；`livePulse` 从 `box-shadow` 改为纯 GPU `transform + opacity`；`match` 比分盒 `transition-all` → `transition-transform`。
    3. **动态分制录分上限（`d17330b`）**：对齐云函数 `cloudfunctions/submitScore/lib/score.js`，在 `src/core/rotation.ts` 新增 `getScoreCapForPointsPerGame` / `getDynamicScoreCap`（`11分制`→11、`15分制`→15、`21分制`→对手 `<20` 时实时上限 21、进入 20 平后放宽至 30 封顶），`tournamentStore.updateMatchScore` 与极速录分输入同步钳位，达上限 `+1` 置灰并轻提示。
    4. **赛程/录分拆页与原生自动滚动修复（`7aeb3f0` → `ea87cb2`）**：对齐线上版架构，新建独立沉浸式录分终端页 `pages/score/index`（`48px` 大比分 + F1 线框 + B2 波峰 + `56px` 大按键 + `提交并录下一场` + 上/下一场切换）；`pages/match/index` 精简为按轮分组赛程列表（仅焦点场次/已有比分场次亮起高亮与 `live-dot`，其余克制为中性「待上场 · VS」）；修复 WeApp `<CustomWrapper>` 作用域导致 `pageScrollTo` 失效问题，将 `#current-round-focus` / `#current-match-focus` 外迁至页面级 `<View>` 并改用 `createSelectorQuery` 精确计算 `scrollTop = rect.top + scrollTop - navTop - 104` 避让吸顶头栏。
    5. **验证脚本与基线同步**：`scripts/e2e-smoke.mjs` 步骤 4 升级为赛程 → 独立录分页 → 返回全链路；`scripts/visual-audit.mjs` 新增 `score-detail-390` 并修正 `.taro_page.scrollTop` 自动滚动假阳性胶囊碰撞判定。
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
- **最新自动化门禁与实拍结果（全绿，对应 `ea87cb2`）**：
  - `arch:check`：76 个 TS/TSX 文件、**10 个注册页面**、43 条路由链接，**Rules A–L 0 违规，Rule M 0 警告**
  - `typecheck`：`tsc --noEmit` **0 错误**
  - `test`：Vitest 19 个测试文件，**115/115 通过**（含新增 `matchMomentum.test.ts` 与 `11/15/21` 分制上限回归用例）
  - 双端生产构建：`build:h5`（18.56s）与 `build:weapp`（6.64s）均 0 错误通过（`app-origin.wxss` `38.35 kB`、`-webkit-backdrop-filter` 9 处、零 `@media`/`@supports`/`taro-*-core`、`boxShadowInLivePulse=false`；包体拆分 `pages/match` `32.68 kB` + `pages/score` `33.01 kB`）
  - `e2e:smoke`：Playwright **10/10 端到端链路通过，0 运行时错误**
  - `visual:audit`：**15/15 常规视口全通过**（含 `score-detail-390`，0px 横向溢出、0 真实胶囊重叠，最大 `diff <= 0.02%`）
  - 微信开发者工具原生真渲染实测（`ea87cb2`）：`pages/match/index` 原生 `wx.createSelectorQuery()` 实测自动滚动 **`scrollTop: 0 → 433.2px`**（`#current-round-focus` 停在 `top=198.0px` 完整避让吸顶头栏）并留存实拍；`pages/score/index?matchId=r2_c1` 正常挂载，**`exceptions=0, consoleErrors=0`**（`miniprogram-automator` 对 `score` 页 `screenshot()` 有一次 WS 超时，已通过 H5 截图与原生挂载零报错核验）
  - 真机预览推送：已执行 `cli.bat close → cache --clean all → open → sleep 10s → auto-preview --auto-preview-type mobile` 成功直推手机微信（AppID `wxf6f4e0b09e293521`，`√ auto-preview`）
  - 根目录 `npm run check`（`0c5b118` 验证基线）：**3/3 全通过**（`water-v2-cloud-bootstrap` + `deprecated-wx-api` + `check-cloud-common` 234 文件 0 差异）
  - 生产云函数实测 `npm run check:cloud:live`：**26/26 Active（0 个 `Nodejs16`）、26/26 只读烟测通过、近 10m CLS 0 个 `443/433` 异常**；云函数单测 **81/81 通过**

## 历史里程碑摘要
- **M28–M30** (`ed63f95` → `5a5ff16`)：老用户零 404 分流与 `share-entry` 落地页、全站 9 页 Apple HIG 界面与高频球馆交互升级、首页/战绩 SWR 本地秒开缓存、WXSS `-webkit-backdrop-filter` 与 `@supports` 外迁排雷、`<ModalSheet>` 统一弹窗、7 步硬门禁（Rules A–K）与全量 26 云函数上线。
- **M27** (`a2df060` → `f3c307b`)：纯 `<View>` `AppButton` 消除 iOS 3x 边角毛刺、常驻保活 3-Tab 液态玻璃 Dock 壳、锁定 `es6: false, enhance: false` 根治真机 TabBar 崩溃。
- **M21–M26** (`f8234b4` → `0d43946`)：Apple 瓷釉玉光浅色体系 + iOS 26 Crystal Clear 液态玻璃、`lucide-react-taro@1.5.2` 全矢量图标、iPhone 16/Pro Max 基线、`SkeletonCard` 骨架屏、Rule F `<Text>` 居中静态门禁。
- **M13–M20** (`e56ef29` → `01679b4`)：文档瘦身与三层自动化验收基建、双端离屏 Canvas 战报、`cloudNormalizer` 归一化层、$K_8$ 0 重复搭档、拉普拉斯平滑黄金搭档。
- **M1–M12** (`214a838` → `0bb9350`)：Taro 4 + React 18 + TS + Vite 4 + Tailwind + `weapp-tailwindcss` 工程骨架、3 种赛制排阵、AA 分币守恒、打水记账、24 人 4 场地压力不变量测试。

## 当前验收状态与新会话交接（Next Steps）
1. **已完成 v7.3 全链路深度体验审计（只读未改业务代码，2027-01-02）**：
   - 报告落盘 [`docs/UX_AUDIT_2027-01.md`](UX_AUDIT_2027-01.md)（共 **37 项**：**P0 6 / P1 14 / P2 13 / P3 4**），含 `390×844` H5 Playwright 弱网实测截图（14 张）与微信开发者工具原生模拟器实测（`393×852`, `pixelRatio: 3`, 10/10 页 `exceptions=0, consoleErrors=0`, 8 张原生截图），待按 Wave 1 → 3 排期修复（优先：`history-detail` 朋友圈 `tournamentId`、`lobby` 同名删人、接龙导入、`roundsCount`/`preferMixedDoubles` 云透传、前端角色门控、`stats` 真实头像白圈兜底）。
2. **已交付就绪**：
   - **v7.3 交互升级 + 真机流畅度根治 + 赛程/录分拆页**（`ea87cb2`，含路线 A 7 项拍板交互、`11/15/21` 分制上限、独立 `pages/score/index` 与 WeApp 自动滚动修复）已合入 `origin/v7/taro4`，7/7 `pnpm verify` 全绿（10 页 / 115 单测 / 10 E2E / 15 态视觉审计）并经微信开发者工具原生实测自动滚动通过，已直推手机微信预览。
   - **v7.2 UI 规范化升级**（[`docs/specs/ui-upgrade-plan.md`](specs/ui-upgrade-plan.md)，`2650305`）、**M31 全量渲染审计 Backlog + 复检 14 项尾单**（`0c5b118`）与 **26/26 CloudBase 生产云函数**均维持就绪。
3. **上线提审前最后 2 项人工确认**：
   - ① 在刚推送的手机微信预览版（`ea87cb2`）复测：赛程自动滚动定位、`pages/score/index` 大比分翻牌/发球线框/势头波峰条/分制上限、`lobby`「长按取消」流畅度、`history-detail` 战报抽屉滑入与 `stats` 温和色阶；
   - ② 登录微信公众平台 `mp.weixin.qq.com` 确认《用户隐私保护指引》包含「剪切板 / 相册（仅写入）/ 昵称头像性别」，即可上传体验版并提交微信审核（提审/发布须当轮显式授权）。
4. **关键微信工程红线（详阅 `DESIGN_SYSTEM.md` §7 与 `ACCEPTANCE_PLAYBOOK.md` §3–4）**：
   - `project.config.json` 保持 `"es6": false, "enhance": false`；
   - `app.css` 严禁包含 `@media (prefers-reduced-motion: reduce)`、`@supports` 块与 H5 `taro-*-core` 选择器（均统一置入 `src/index.html`），`package.json` 保持 `browserslist` 覆盖 `iOS >= 12` 保留 `-webkit-backdrop-filter`；
   - **WeApp 动画性能红线**：严禁嵌套双重 `backdrop-filter`、在列表胶囊批量使用 `backdrop-filter`、对全屏遮罩加 `backdrop-blur`、使用 `box-shadow` 做 `infinite` 呼吸动画、或在手势按住期间高频 `setInterval setState`（一律走纯 GPU `transform`/`opacity`）；
   - **WeApp `<CustomWrapper>` 作用域红线**：供 `wx.pageScrollTo` / `createSelectorQuery` 定位的 `id` 必须放在 `<CustomWrapper>` **外部**的页面级 `<View>` 上；
   - 严禁 `space-y-*` / `space-x-*`、`getSystemInfoSync`、`<Text>` 直接设高/行高/flex、新增 `text-[9px]` 或废弃杂色（由 `arch-check` Rules A–M 拦截）；
   - `<ModalSheet>` 保持遮罩 `catchMove` 与内容卡片兄弟解耦（防吞内部 `ScrollView`）+ `z-[100]`，含原生输入弹窗锁定 `variant='fade'`（C3）；无输入底部抽屉可用 `variant='sheet'`（C1）；
   - 大改版 `build:weapp` 后推送或真渲染巡检前**必须**执行 `cli.bat close` → `cli.bat cache --clean all` → `open`（等待 ~10s 让 `SummerCompiler` 就绪）后再 `auto-preview`。
5. **真机预览推送（须当轮显式授权）**：
   - 直推 iOS 真机：`cli.bat close` + `cli.bat cache --clean all` + `cli.bat open`（等待 10s）+ `cli.bat auto-preview --auto-preview-type mobile`；
   - 二维码预览：`node scripts/preview-ci.mjs --confirm-preview`（严禁触碰 `main`）。
