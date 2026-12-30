# 当前状态（Single Source of Truth）

- **活跃分支**：`v7/taro4`（工作树 `D:\projects\badminton-miniapp\worktrees\v7-taro4`）
- **线上基线**：`main` 严格锁定 `702625a`（`6.1.2-702625a`，2026-09-14 发布），禁止触碰
- **当前阶段**：**Milestone 31 全量渲染审计 Backlog 闭环（P0/P1/P2 逻辑、跨端基建、窄屏审美与触控手感全面精修）**
  - **M31（全量 `RENDER_AUDIT_BACKLOG.md` 闭环，2026-12-30）**：
    1. **核心纯逻辑与存储层加固（111/111 Vitest 通过）**：修复 `cloudNormalizer` 旧版 `tp_0` 冲突、`cloudRoundIndex` 尊重与未完赛比分误判；`shareInvite` 放宽至 64 位支持 36 位 UUID；`routeFallback` 拦截无效 `scene` 查询串；`waterCalc` 按 `id` 归并防同名自转账与有效笔数统计；`performanceStats` 双向排除本人并优先按稳定 `id` 聚合；`aaCalc` 整数权重基消除 `0.03` 元尾差、垫付人唯一索引与排除免单人；`rosterImport` 过滤请假/手机号/群公告、括号感知切分与 Emoji 安全截断；`rotation` 补全小队失衡/固搭奇数轮空评估、8 人 2 场混双/超 7 轮寻优与续排自动偏移；`posterModel` 0 局不颁奖与并列名次；`scheduleFairness` 0 场返「待排阵」并纳入连打/固搭维度；`profileStore` `hydrateFromCloud` 切号重置；`tournamentStore` 幂等合并 v6 全部历史 key、100 条容量自适应裁剪、`flushPersist()` 刷盘与 `getLastStorageError()` 存储配额反馈。
    2. **跨端桥接与公共 UI 原语升级**：`ModalSheet` 遮罩 `catchMove` 与内容卡片分离解耦（解除 WeApp 吞滚动）+ H5 body 锁滚 + `position='top'` 软键盘避让；`FloatingTabBar` 3-Tab 保活各自保留并恢复滚动位置；`SafeNavBar` 320px 标题防截断 + 真机 H5 轻量顶栏 + `44px` 返回热区；`GenderBadge` 交互态透明外扩热区；`ErrorBoundary` 包裹根组件并提供「重试加载 / 返回首页」恢复操作；`posterCanvas` 新增 WeApp 隐藏 `<Canvas type="2d">` 兜底、iOS/微信 H5 长按保存提示、空 `rows` 占位与 1–2 人/并列领奖台；`clipboard` 改进 iOS Safari `setSelectionRange` 与非安全上下文降级；`cloud` 历史拉取扩至 10 页并导出分页接口；`app.css`/`index.html` 新增低端安卓实底兜底、消除 H5 `.taro_page` fixed 偏移并清零 `dist/weapp/app-origin.wxss` 中 H5 垃圾选择器。
    3. **9 页极端视口（320/360/393/430）审美与交互手感精修**：`home` SWR 失败轻提示、360px 筛选条零吞字、320px 双按钮防截断、列表时间独立不截断、Tab 0 切回刷新与 44px 删除热区；`launch` 360px 预设单行不遮挡主按钮、展开「更多设置」一屏露全、320px `SegmentTabs` 自适应与建局重置草稿；`share-entry` `cloud://` 头像换链、防冷启动骨架闪烁与跳转失败复位锁；`lobby` 路由直达骨架/防闪旧局、非 `draft` 全面锁定、删人/改性别/换队串行入队防“诈尸”、副标题单行无寡字；`match` 完赛/速结云端失败回滚、`finishingRef` 前置、`finished` 禁用加赛、「换搭档」预览确认+一键撤销、切局状态重置与防 `useDidShow` 覆写本地分；`water` 请求序号 `requestSeqRef` + `PendingWaterOp` 离线队列合并重试、防重锁、窄屏换行与 24 人定高内滚；`aa-calc` 320px 与 `99999.99` 大额零截断、名单行双层布局 + 44px 删除热区、`historyId` 骨架；`stats` 反馈贴顶避让键盘、全量缓存清理、独立路由刷新与 `useRef` 锁；`history-detail` 隐藏 Canvas 兜底、自适应战报弹窗高度、`<3` 人/并列/空榜单领奖台与全站单位文案统一。
  - **生产云函数事故根治、提速与防复发闭环（`7076420` → `f1ce4d5` → `f789f12`，2026-12-30）**：
    1. **全量 `Nodejs16.13` 443 崩溃根治**：通过 CLS 生产日志定位线上 `Nodejs16.13` 运行时框架在容器冷启动阶段报错（`writeRuntimeFile` `145 code exit unexpected` / `443`），将全部 21 个旧运行时云函数及 `getMyTournaments` 重建升级至 **`Nodejs20.19`**（生产 0 残留 `Nodejs16`），并在 `cloudbaserc.json` 全量锁定 `runtime: "Nodejs20.19"` 与 `5s/10s` 超时。
    2. **响应速度定向优化**：在 `scripts/cloud-common.template.js` 为 `ensureCollection` 增加 `WeakMap<db, Set>` 容器级缓存并同步全量 26 个云函数（消除每次请求空打 `db.createCollection` RPC）；`scoreLock` 新增 `status` 零事务 `Promise.all` 并行读快速路径（5 次串行 RPC → 1 次并行往返）及事务内并行读；核心 8 个高频函数（`login` / `getUserProfile` / `getMyTournaments` / `createTournament` / `startTournament` / `scoreLock` / `submitScore` / `addPlayers`）升配至 **`512MB`**（2 倍 vCPU）。
    3. **5 分钟级生产告警与部署后烟测硬门禁**：在腾讯云 CLS 创建并启用微信+邮件通知渠道（`notice-669f1ce4-b353-4df6-9e1d-5669cda398ec`）与 5 分钟级 `443/433` 告警策略（`alarm-670b6ff2-1633-4663-9c08-bb8170802568`）；新增跨平台 `scripts/check-cloud-live.mjs`（`npm run check:cloud:live`，25s 完成 26/26 运行时与状态核查 + 真实云端只读烟测 + 近 10m CLS 443/433 扫雷），并接入 `deploy-cloudfunctions.sh` 与 `AGENTS.md` 部署铁律。
  - **M30（`5a5ff16`，微信开发者工具 `miniprogram-automator` 两轮 14 态真渲染实拍 + WeApp 底层 WXSS/运行时审计 + 3 路零冲突深度排雷）**：
    1. **WXSS 与真机毛玻璃/弹窗排雷**：迁移 `@supports` 出 `app.css` 至 `index.html` 防微信 `wcsc` 截断后置变体，补充 `browserslist` 确保 `dist/weapp/app-origin.wxss` 完整保留 `-webkit-backdrop-filter`（iOS < 18 液态玻璃零降级）；`<ModalSheet>` 提升至 `z-[100]` + `catchMove` 彻底解决被 `FloatingTabBar` 遮挡与底层滚动穿透，改用纯透明度 `.modal-fade-in` 避免内部原生表单定位漂移；全站 `<Input>`/`<Textarea>` 统一 `placeholderStyle`、横向 `<ScrollView scrollX enableFlex>` 内层补 `flex-shrink-0 w-max`。
    2. **首页与战绩 SWR 本地秒开缓存 + `share-entry` 竞态根治**：`home` 与 `stats` 上线按 `openid` 隔离的本地 SWR 秒开缓存，非 H5 冷启动 0ms 瞬出真实云端球局与战绩并后台静默刷新；`share-entry` 用 `profileNickRef` + `joiningRef` 彻底根治内联名片保存与 `loadTournament` 重拉竞态，并按页面栈深度补齐 `SafeNavBar` 返回入口。
    3. **现场战场与云端闭环加固（`match` / `lobby`）**：`match` 记分卡第 2 行重构为 `换搭档 / 替补 / 速结 | 结束本场` 绝对单行零折行（彻底消除 393px 下 `替补` 孤立折行），强化 `+1` 触控对比度，并为赛中改分补齐云端拒收自动回滚；`lobby` 固搭换位/轮换搭档补齐云端真实 `pairTeams` 同步闭环，24 人小队模式改为每批 4 条差量并发提交（提速 4~5 倍且不撞 10 并发上限）。
    4. **算账与复盘真机精雕（`aa-calc` / `water` / `stats` / `history-detail`）**：`aa-calc` 分摊行重构为紧致单行布局（8 人一屏零留白空洞与零重复标签），无球局自动切按人数模式不亮红字，`historyId` 防异步覆盖编辑；`water` 16~24 人大局选人区显式定高内滚防撑屏 + 结清箭头防压扁；`stats` 补全 `chooseAvatar` `!important` 重置、反馈 `<Textarea>` 真机属性与本人首次水合自动回切；`history-detail` 战报长图 `<ScrollView scrollY>` 改为显式 `h-[52vh]` 修复真机内滚。
  - **M29（`3637666`，主控多路体检 + 2 波次零冲突并行施工 + 多模态像素级审图闭环）**：
    1. **设计原语与全站质感底座**：新增 `<PillTag>`（`<View>` 居中包裹 `<Text className="leading-none">`，彻底替代全站行内 `<Text>` 胶囊）、`<ModalSheet>` 统一弹窗原语、`.ios-glass-subbar`（消除 `SafeNavBar` 双层玻璃暗线）、`.input-shell:focus-within` 翡翠聚焦环与 `AppButton` `loading` 态；收敛 `SyncStatusBadge` 正常态、扩大 `SafeNavBar` 返回热区至 `40px`、清零 `home` 失效 Token 与黑底胶囊。
    2. **入口与 10 秒快建重构（`home` / `launch` / `share-entry`）**：`launch` 彻底翻转视觉主次——双列工具卡收紧为瓷釉快捷卡，主流程跃升首屏 `hero-dark` 焦点卡（外露 6/7/8 人转预设 + `SegmentTabs` 赛制 + 场地/分制/轮数 + 实时规模推算 + 本地配置记忆 + 唯一主 CTA `创建球局`）；`home` 支持筛选联动收起不匹配焦点卡与空态直达打水/AA；`share-entry` 对无昵称新球友内联极简名片补全，实现 0 跳转一步入局。
    3. **现场核心战场升级（`lobby` / `match`）**：`lobby` 名单重构为 iOS Inset Grouped 单列零截断行、支持逗号批量快录、固搭点击互换配对、草稿设置补齐轮数/混双开关与 `evaluateLobbyReadiness` 满场/轮空提示；`match` 记分卡单手防误触重构（`48px` 饱满 `+1` 主热区、`结束本场` 独立下沉且平局自动展开极速录分、中央比分柔和可点背板 + 微型编辑图标）、安全改分闭环（不提前破坏云端已完赛态）、多场地筛选与 `getRoundBenchPlayers` 本轮轮空提示。
    4. **算账与复盘闭环（`aa-calc` / `water` / `stats` / `history-detail`）**：`aa-calc` 去掉双层套娃与重复字段，新增 `historyId` 路由直连、羽球女生减免快捷栏（`-¥5` / 半价 / 重置）与按颗算球费、紧凑群账单合并；`water` 修复选人角标裁切、新增一键 `胜负互换` 与贪心最小笔数 `结清建议`；`stats` 补全「回到我」置顶、「近 10 场」点击展开对阵明细、宿敌与险胜局洞察及 Bento 图标微底托；`history-detail` 统一纯白高光瓷釉领奖台、新增按球友筛选赛程、常驻 `战报长图`（小程序端支持直发好友）与 `本局算 AA`。
  - **M28（`ed63f95`，上线前 7 路并发审计 + 3 波次无冲突修复 + 独立验收 Go + 全量云函数上线）**：
    1. **老用户零 404 与无损过渡**：新增 `src/core/routeFallback.ts` + 注册 `pages/share-entry/index` 落地确认页 + `app.tsx` 接入 `usePageNotFound`（旧版 15 页及小程序码 `scene` 零 404 分流）与 `cloudLogin()` 缓存 `openid`；`cloudNormalizer.ts` 兼容历史比分/时间戳/单打/缺 `players` 兜底重建；`profileStore` / `tournamentStore` 彻底清零 WeApp 真机 `mock_sat_01` 假人泄漏并支持旧本地 key 迁移与 `pendingSync` 保护。
    2. **云函数契约与功能零倒退闭环**：`stats` 补齐微信 `chooseAvatar` + `cloudUploadAvatar` + `cloudResolveAvatarUrls` 真实头像渲染与意见反馈/清缓存；`saveUserProfile` 保护传空不覆盖旧头像、`createTournament` 保留自定义 `courts`/`pointsPerGame`；`home` 补齐「口令入局」（`parseInviteCode`）、3-Tab 下拉刷新分流、网络错态区分与 `StatsTabView` 切 Tab 静默刷新；`water` 恢复对接 `waterSession` 云端协作账本 + 历史账本 + 8s 轮询（离线降级本地）；`lobby` 补齐草稿参数修改/取消球局/加人同步锁/禁止赛中删人；`match` 修复满场完赛 `FINISH_RUNNING_ONLY`、防重锁、失败重试与 `React.memo` 性能优化；`history-detail` 打通云端 `cloneTournament` 与相册 `openSetting`/隐私 104 拒签闭环；全站 9 页 100% 补齐 `enableShareAppMessage` + `enableShareTimeline` 与空 ID 安全兜底（`shareDefaults.ts`）。
    3. **Apple 瓷釉浅色统一与微信工程铁律清零**：重构 `posterCanvas.ts` 为 Apple 瓷釉浅色 2-1-3 阶梯战报长图；`FloatingTabBar` 补全宽 `.sticky-bottom-fade` 消除底边漏字；全站清零 32 处 `space-y-*`、3 处 `getSystemInfoSync`（抽离 `windowMetrics.ts`）、残留黑底胶囊/荧光绿开关/Emoji/说明书废话；`app.css` 补齐 Android 低端机 `@supports not (backdrop-filter)` 实底降级并将 `@media (prefers-reduced-motion: reduce)` 迁至 `index.html`（根治 Tailwind variants 排在 `@media` 之后风险）；清理 6 张废弃 PNG。
    4. **防假绿 7 步硬门禁升级**：`arch-check.mjs` 扩至 Rules A-K（新增 `es6:false`、`@media` 后零规则、禁 `space-y-*`、禁 `getSystemInfoSync`、全页分享配置 5 条铁律）；`verify.mjs` 串联 `build:h5` + `build:weapp` 与动态指标解析；`e2e-smoke.mjs` 扩至 10 步（含 3-Tab 保活切换与 `share-entry` 防 404）；根目录新增纯 Node `scripts/check-cloud-common.mjs`（234 文件秒级校验）并兼容无 `rg` 环境的 `check-deprecated-wx-api.sh`。
    5. **生产云函数全量部署与真机排雷**：已通过微信开发者工具 CLI 将全量 **26/26 云函数**部署至生产环境 `cloud1-1ghmqjyt6428702b`（全部 `Active`，含新建 `finishTournament`/`manageCoManagers`、`inc-deploy` 修复 `getMyTournaments`、`startTournament` 10s 超时）；排雷解决常驻 DevTools 窗口内存缓存旧 `pages/home/index.js` 与新 `vendors.js` 错配引发的 React #130 骨架屏卡死问题，经 `close + cache --clean all` 后 DevTools 自动化实测 **`errCount: 0`** 且 20 条真实云端球局秒出，并已直推 iOS 真机预览。
  - **M27（`a2df060` → `f3c307b`，消除按钮毛刺 + 常驻保活 3-Tab 零闪烁壳 + 根治 iOS 真机 TabBar 消失与无响应）**：纯 `<View>` `AppButton` 消除 iOS 3x 边角毛刺；常驻保活 3-Tab 壳 + `FloatingTabBar` 液态玻璃 Dock；移除外层 `pointer-events-none`、锁定 `es6: false, enhance: false` 根治 iOS 真机 TabBar 崩溃。
- **最新自动化门禁结果（M31 全量 Backlog 闭环全绿）**：
  - `arch:check`：66 个 TS/TSX 文件、9 个注册页面、39 条路由链接、**Rules A-K 全部 11 条硬门禁 0 违规**
  - `typecheck`：`tsc --noEmit` **0 错误**
  - `test`：18 个测试文件、**111/111 通过**
  - 双端生产构建：`build:h5` 与 `build:weapp` 均 0 错误通过（`app-origin.wxss` 实测保留 `-webkit-backdrop-filter`、零 `@media`/`@supports`、零 `taro-*-core` H5 残留选择器）
  - `e2e:smoke`：**10/10 端到端链路通过，0 运行时错误**
  - `visual:audit`：**14/14 常规视口全通过**（`393×852` & `430×932`，0px 横向溢出、0 胶囊重叠），叠加 **13 态极端视口/深度交互专项实拍**（`320×568` / `360×800` / `393×852` 大额、展开设置、战报弹窗、换搭档确认）多模态审图 0 瑕疵
  - 根目录 `npm run check`：**3/3 全通过**（`water-v2-cloud-bootstrap` + `deprecated-wx-api` + `check-cloud-common` 234 文件 0 差异）
  - 微信开发者工具原生真渲染实拍：**15/15 态全页面 + 真实云端战报弹窗实拍通过，`exceptions=0, consoleErrors=0`**，多模态复审 0 瑕疵，并已清全量缓存直推 iOS 真机预览

## 历史里程碑摘要
- **M21–M26** (`f8234b4` → `0d43946`)：Apple 瓷釉玉光浅色体系 + iOS 26 Crystal Clear 液态玻璃、`lucide-react-taro@1.5.2` 全矢量图标、iPhone 16/Pro Max 基线、`SkeletonCard` 骨架屏、Rule F `<Text>` 居中静态门禁与全站 `flex flex-col gap-*` 呼吸留白。
- **M13–M20** (`e56ef29` → `01679b4`)：文档瘦身与三层自动化验收基建、双端离屏 Canvas 战报、`cloudNormalizer` 云端归一化层、$K_8$ 0 重复搭档、拉普拉斯平滑黄金搭档、3 轮盲审打磨与跨端剪贴板降级。
- **M1–M12** (`214a838` → `0bb9350`)：Taro 4 + React 18 + TS + Vite 4 + Tailwind + `weapp-tailwindcss` 工程骨架、3 种赛制排阵、AA 分币守恒、打水记账、24 人 4 场地压力不变量测试。

## 当前验收状态与新会话交接（Next Steps）
1. **已完成项**：
   - **M28–M30 全链路升级与真机排雷**已全部合入 `origin/v7/taro4`（最新 `5a5ff16`）：覆盖 9 页全量 Apple HIG 界面重构、球馆高频交互升级、首页/战绩 SWR 本地秒开缓存、WXSS `-webkit-backdrop-filter` 保留与 `@supports` 外迁、`<ModalSheet>` 防遮挡与防穿透、固搭/小队云端同步闭环。
   - **三层硬门禁 100% 全绿**：7 步 `npm run verify`（Rules A-K / TS / Vitest 88/88 / H5 & WeApp 双端构建 / E2E 10/10 / 14 态视觉审计）+ 微信开发者工具 14 态原生真渲染实拍（`exceptions=0, consoleErrors=0`）+ 根目录 `npm run check`（234 个云函数共享库文件 0 差异）。
   - **26/26 CloudBase 云函数**均已在生产环境 `cloud1-1ghmqjyt6428702b` 部署且为 `Active`（全部运行于 `Nodejs20.19`/`Nodejs18.15`，0 残留 `Nodejs16`，核心 8 函数 `512MB` + 事务类 `10s` 超时，已启用 5 分钟级 CLS `443/433` 微信+邮件告警）。
2. **上线提审前最后 2 项人工确认**：
   - ① 授权推送最新 M30 预览版至 iOS 真机点检（首页 0ms SWR 秒开、`launch` 10 秒快建、`match` 单行记分卡与安全改分、`aa-calc` 单行分摊与女生减免、`stats` 近 10 场展开与战报长图内滚/发好友）；
   - ② 登录微信公众平台 `mp.weixin.qq.com` 确认《用户隐私保护指引》包含「剪切板 / 相册（仅写入）/ 昵称头像性别」，即可上传体验版并提交微信审核。
3. **关键微信工程红线（详阅 `DESIGN_SYSTEM.md` §5 与 `ACCEPTANCE_PLAYBOOK.md` §3）**：
   - `project.config.json` 必须保持 `"es6": false, "enhance": false`；
   - `app.css` 严禁包含 `@media (prefers-reduced-motion: reduce)` 与 `@supports` 降级块（均已迁至 `src/index.html`），避免 Tailwind variants 排在其后被 `wcsc` 丢弃；`package.json` 保持 `browserslist` 覆盖 `iOS >= 12` 以保留 `-webkit-backdrop-filter`；
   - 严禁 `space-y-*` / `space-x-*`、`getSystemInfoSync`、`pointer-events-none` 包裹点击区、`<Text>` 直接设高/行高/flex（全部已由 `arch-check` Rules A-K 自动拦截）；
   - `<ModalSheet>` 保持 `z-[100]` + `catchMove` + 纯透明度入场；长图/大列表 `<ScrollView scrollY>` 必须设显式高度，横向 `<ScrollView scrollX enableFlex>` 内层加 `flex-shrink-0 w-max`；
   - 大改版 `build:weapp` 后推送或真渲染巡检前必须执行 **`cli.bat close` → `cli.bat cache --clean all`**，彻底清除常驻窗口内存中的旧页面 JS 缓存，杜绝新旧 chunk 错配引发 React #130。
4. **真机预览推送（需当轮显式授权）**：
   - 直推 iOS 真机：`cli.bat close` + `cli.bat cache --clean all` + `cli.bat auto-preview --auto-preview-type mobile`；
   - 二维码预览：`node scripts/preview-ci.mjs --confirm-preview`（严禁触碰 `main`）。
