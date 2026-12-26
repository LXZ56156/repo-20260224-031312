# 当前状态（Single Source of Truth）

- **活跃分支**：`v7/taro4`（工作树 `D:\projects\badminton-miniapp\worktrees\v7-taro4`）
- **线上基线**：`main` 严格锁定 `702625a`（`6.1.2-702625a`，2026-09-14 发布），禁止触碰
- **当前阶段**：**Milestone 26 已封板（全站回归纯净 Apple 瓷釉玉光浅色高定 × 6 轨原生 `@keyframes` 液态玻璃 TabBar 零丢帧滑行）**
  - **M26（本轮全面去除黑底卡片回归通透浅色高级感 + 根治 Tab 切换生硬）**：
    1. **彻底去除全站黑底卡片，回归纯净 Apple 瓷釉玉光浅色体系**：`.hero-obsidian-surface` 升级为纯净丝缎白 + 右上角极微晨雾翡翠光晕；首页 Hero、发起页 2 列 Bento 快捷卡、个人战绩仪表盘、AA 账单总览、打水汇总条、赛事大厅、战绩详情与现场「激战中」记分牌全部回归洁净通透的浅色高定卡片，同时完整保留 `lucide-react-taro` 全矢量图标与 iPhone 16 宽呼吸比例。
    2. **根治 Tab 切换生硬与震动**：`custom-tab-bar` 摒弃易被微信首帧合并吞帧的 `setTimeout + transition`，改为 6 轨确定性原生 GPU `@keyframes`（`glide-0-1` 等）配合 `key={transitionId}` 驱动晶莹高透 Crystal Clear 液态玻璃透镜丝滑游动 + 柔和果冻拉伸 + 焦散扫光；3 个 Tab 主页加入 `.tab-page-fade` 零位移纯淡入，彻底消除 `switchTab` 硬切与整页跳动。
  - **M25（`430d372` / `edda439` / `d1b0e77` / `9c6da76`）**：引入 `lucide-react-taro` 全矢量图标、升级 iPhone 16（`393×852` / `430×932`）验收基线、全仓清零 11 处微信小程序 `<Text>` 顶边不居中缺陷并新增 `arch-check` Rule F 静态拦截。
    1. **引入开源矢量图标库 `lucide-react-taro` v1.5.2**：全站淘汰旧 PNG Tab 图标、CSS 手画水滴、廉价圆点与纯文本箭头，统一升级为 `strokeWidth={1.75~2}` 锐利矢量图标；底部悬浮 Dock 升级为 **深曜石液态毛玻璃浮岛** + 赛场翡翠激活态。
    2. **高定运动美学明暗张力（Obsidian Carbon × Court Emerald）**：彻底告别“全屏白盒 + 塑料微信绿”表单味，引入 `.hero-obsidian-surface` 深曜石碳黑微光晕旗舰 Hero 卡覆盖首页焦点球局、个人战绩仪表盘、AA 黑金账单卡、打水汇总条、赛事大厅、历史详情与现场「激战中」实时记分牌；主交互按钮全面升级为高定曜石黑 `#111315`（浅底）与纯净高光白（深底），赛场翡翠 `#34D399` 精准用于能量焦点与核心数值。
    3. **Bento Grid 信息架构 & iPhone 16 宽屏基线**：发起页顶部重塑为 2 列高定 Bento 快捷卡（深曜石「快速打水」× 实白「费用 AA 计算」），「我的」页 4 格指标卡融入 Lucide 微图标；全站验收基线与 E2E 全面升级至 **iPhone 16（`393×852`, DPR 3）与 iPhone 16 Pro Max（`430×932`, DPR 3）**，Dynamic Island 安全区适配。
  - **M24（`3d15bfb`）**：基于微信开发者工具真实渲染的全站 Apple 原厂光影净化与 8 页细节精修：
    1. **全局卡片光影系统净化（`app.css`）**：告别发灰厚重阴影与竖向灰底渐变，全站卡片回归纯净 `#FFFFFF` 实白浮板 + 极轻冷灰环境影与 `0.5px` 细轮廓；收紧主按钮 `.app-btn-primary` 翡翠外发光；去除顶栏 `.ios-glass-bar` 生硬底线；提亮 `SegmentTabs` 分段器轨道至 `bg-black/[0.045]`；优化返回键 `‹` 几何居中。
    2. **悬浮毛玻璃 Dock 与底部操作浮岛升级**：`custom-tab-bar` 选中项升级为清晰通透的浅翡翠玻璃折射胶囊（`rgba(16, 185, 107, 0.11)`），解决与白色 Dock 融为一体的问题；`StickyActionBar` 底部新增画布渐隐护裙 `.sticky-bottom-fade`，彻底防止下方列表文字从浮岛底缝漏出半截。
    3. **真实渲染暴露的 6 页精准精修**：首页 `home` 精简列表日期格式（`MM-DD`）彻底消灭 `12-21 18...` 末尾截断；发起页 `launch` 三行赛制按钮精简为清爽的「去发起」并补齐「记一局」翡翠微边；「我的」页 `stats` 收紧 2×2 核心指标卡垂直节奏告别空荡拉长感，并将「近 10 场」胜/负方块柔化为低刺眼高辨识的浅翡翠/浅珊瑚微边徽章；打水 `water` / AA `aa-calc` / 赛程 `match` 补齐选手胶囊、金额输入槽与 `+1`/`-` 按键极细物理轮廓。
  - **M23（`821fddc`）**：Apple 瓷釉微立体浮板 × 高透悬浮毛玻璃 Dock + 全站 Flex Gap 大呼吸留白重构：
    1. **根治微信小程序 `space-y-*` 失效导致的 0px 贴死紧凑**：全站 8 页主容器与核心卡片统一改为 `flex flex-col gap-4/5`（微信 100% 原生支持），并将 Tab 页与次级页底部留白增至 `pb-32`，彻底消灭按钮/卡片撞进悬浮 Dock 的窒息感。
    2. **拉高悬浮 Dock 透明度 & 统一全站瓷釉质感**：`custom-tab-bar` 悬浮药丸 Dock 透明度提升至 `rgba(255,255,255,0.56)` + `blur(28px) saturate(210%)`；全站卡片升级为与悬浮 Dock 同源的「Apple 瓷釉微立体浮板」（顶高光 + 极细轮廓 + 多层弥散柔影），彻底告别扁平白块脱节感；顶栏 `.ios-glass-bar` 升级为自上而下渐隐毛玻璃防止滚动撞字。
    3. **信息层级与呼吸感升级**：首页「我的赛事」每行新增 36×36 语义状态微徽标与 `py-4` 舒展留白；「我的」页 4 格指标卡升级 `p-4` + `24px` 视觉重心、「黄金搭档」加宽行距与 6px 圆润进度条。
  - **M22（`032d745`）**：收敛至 Apple 原厂双层架构并根治真机符号错位、按钮边缘与 `custom-tab-bar`：
    1. **恢复极致干净的内容层**：画布严格回归纯净 `#F2F2F7`（零绿色铺底、零彩色渐变），全站内容卡片回归纯粹 `#FFFFFF` 实白 Apple Card 质感，翡翠绿 `#10B96B` 仅作精准焦点点缀。
    2. **根治微信真机 3 大渲染缺陷**：
       - 全站移除 Unicode `♂`/`♀`（iOS 微信下 Apple Symbols 字体基线下沉错位），改用纯几何蓝/红圆点 + 居中 `<View>` 容器（`GenderBadge.tsx`、`lobby`、`stats` 名片编辑器）；
       - 移除在微信 WebView 下破坏圆角边缘的 `::before { mask-composite: exclude }` 与 `SegmentTabs` 外框锯齿，改用双端抗锯齿内描边阴影；
       - 正式启用双端原生 `custom-tab-bar`（`src/custom-tab-bar/index.tsx` + `src/store/tabBarStore.ts`），让微信真机底部真正呈现 iOS 26 悬浮药丸毛玻璃 Dock，取代微信原生死白底栏。
  - **M21（`f8234b4`）**：完成骨架屏 `SkeletonCard`、弹簧分段器、领奖台错峰入场与全站防流失打磨：
    1. **Apple iOS 26 Liquid Glass 材质与光晕画布**：升级 `app.css` 与 `SafeNavBar` / `StickyActionBar` / H5 TabBar / 全部卡片与胶囊为饱和液态毛玻璃（`backdrop-filter: saturate(190%~200%) blur(20~28px)` + `1px` 白色高光折射描边 + 内顶光反射），搭配浅云翡翠/天蓝径向光晕画布，横向筛选条采用真正透明羽化 `mask-image` 消除色差接缝。
    2. **UI 原语与动效升级**：新增 `SkeletonCard` GPU 微光骨架屏原语替换 `home` / `stats` / `history-detail` 生硬「加载中...」；升级 `SegmentTabs` 支持 `sm`/`md` 尺寸并接入 `launch` 场地/分制实现 1:1 iOS 弹簧滑块；新增 `.tap-pill` 弹簧触控与领奖台 `.podium-rise-1/2/3` 错峰升起动效。
    3. **全站防用户流失体验补齐**：`match` 全部场次完赛后顶部自动弹出「全部场次已完赛 🎉」一键归档看榜引导，极速录分面板新增「清零」快捷回退；`lobby` 未满 4 人开赛按钮降饱和待就绪态、固搭模式奇数人温和提示「1人待配对」；`water` 新增一键「重选」清空勾选；`aa-calc` 设垫付人即时弹轻 Toast 并升级液态玻璃吸顶汇总条；`stats` 历史为空时提供「去发起」冷启动闭环入口。
  - **M20（`01679b4`）**：完成审美与真实体验盲审打磨循环（Round 1 → Round 2 → Round 3）：
  - **M20 Round 3（本轮完成视觉抽检 + 真人盲审复核 + 自主打磨收口）**：
    1. **跨端复制反馈零静默**：新增 `src/platform/clipboard.ts`（`copyTextWithToast`），在 H5 剪贴板权限受限时自动 `textarea + execCommand('copy')` 降级并必弹 Toast，统一接入 `aa-calc`、`water`、`lobby`、`match`、`stats`、`history-detail` 全部 6 处复制入口。
    2. **赛事大厅 `lobby` & 打水 `water`**：`lobby` 统一顶部「进行中」状态徽标为玉绿语义、重构 2 列名单卡片紧凑布局（`PlayerAvatar size='xs'` + `w-5 h-5` 删除按钮）根治 3~5 字姓名截断；`water` 新增 `.app-btn-muted` 修复未就绪「记一笔」按钮文字偏黑问题，并在互斥点选时同步弹出 Toast + 行内高亮提示。
    3. **赛程 `match` & 首页 `home` & 我的 `stats`**：`match` 切换「现场赛程 / 实时战绩榜」自动归零滚动消除顶部空白、扩大中央比分（含冒号）点击热区、`app.css` 补齐 `.weui-input { text-align: inherit }` 修复 H5 录分输入框左对齐、「改分」一步直开极速录分面板；`home` 优化 4 枚筛选胶囊间距移除遮挡末项的右侧遮罩、点「演示」自动滚顶；`stats` 横向球友条补齐右缘柔和渐隐。
    4. **验收基建**：`scripts/verify.mjs` 自动检测 `pnpm` 缺失时回退 `npm`，并同步刷新 `.visual-qa/baseline/` 与 `review-board.html`。
  - **M20 Round 2（本轮代码已过全部 5 门禁，待新会话做视觉抽检 + Round 3 盲审复核）**：基于第 2 轮真人盲审报告精修全站 P0/P1/P2（涉及 `app.css`、`posterCanvas.ts` 及全部 8 页）：
    1. **全局与战报**：`app.css` 隐藏 H5 `html/body` 桌面级粗滚动条消除左右留白不对称；`posterCanvas.ts` 副标题多余双空格修正为单空格。
    2. **首页 `home` / 发起 `launch` / 大厅 `lobby`**：`home` 切预览场景重置筛选并滚回顶部防止停留在下半屏空白、筛选条右缘加渐隐遮罩、`【`/`（` 开头标题光学左对齐；`launch` 统一左侧几何徽标（去 `💧` emoji）、展开「更多设置」提升对比度并加 `pb-28`；`lobby` 移除预览右上角重复导入胶囊并增至 `pb-40` 防贴底栏。
    3. **赛程 `match`**：统一 `现场赛程` / `实时战绩榜` 吸顶容器防副标题半腰裁切；平局时极速面板「确认并完赛」置灰降饱和但保留点击弹出 Toast `羽毛球不能平局完赛，请先分出胜负`；输入框居中放大 `tabular-nums`、预设冒号加微距、轮次条右缘渐隐遮罩。
    4. **打水 `water` / AA `aa-calc` / 我的 `stats` / 历史详情 `history-detail`**：`water` 改为 3 列网格 + 右上角浮标消除 3~4 字姓名截断、移除重复顶部净额横条、补齐互斥 Toast 与未就绪主按钮降饱和态；`aa-calc` 中性化 `×0` 免分摊标签、Hero 动态显示 `（Y人分摊）`、滚动后顶部吸顶紧凑汇总条；`stats` 低胜率（`<50%`）去除主卡绿光晕与搭档亮绿进度条、档案副标题改 Flex 标签组消灭孤儿点号；`history-detail` 长图预览加底部渐隐遮罩与下滑/长按轻提示。
  - **M20 Round 1（`6ddb978`）**：基于首轮代码审计 + 真人盲审完成全站重构与根因修复：
    1. **核心与原语**：`SafeNavBar` 改 `fixed` + 磨砂不透明底色与等高 spacer 根治滚动穿透撞字、移除状态栏旁漂浮 `v7`；`StickyActionBar` / `GenderBadge` 统一 Design Token 去魔法色值与多余边框；`cloud.ts` 对齐 `mock_sun_03`（8人6局）、`mock_wed_02`（8人）、`mock_club_24`（24人）口径；`rotation.ts` 引入 8 人 2 场地 $K_8$ 1-因子分解实现 4~7 轮 **0 重复搭档**（+ 单测）；`performanceStats.ts` 黄金搭档引入拉普拉斯平滑置信度排序（+ 单测）。
    2. **8 页体验升级**：`app.css` 修复 Taro H5 `<Textarea>` 高度溢出与拖拽柄、`index.html` 加内联 SVG favicon 消除 dev 404；`launch` 消除双绿竞争；`lobby` 去预填示例误导 + 新增单人快加入口；`match` 新增点击比分极速录分面板（直输/快选/互换左右）、显式「改分」入口、统一 2-1-3 阶梯领奖台；`water` 快记置顶、同人互斥置灰、提交自动清选+沿用上局及持久化 `extraPlayers`；`aa-calc` 两行重构根治金额截断、展示尾差规则与「标准份」、新增用球快填；`stats` 同步 30 天筛选与全员性别徽标；`history-detail` 双行竖排比分防 3 字人名截断、统一 Inset Grouped 列表、战报弹窗单一「完成」关闭按钮。
  - **M19（`5ab8ca9`）**：针对真机扫码暴露的微信云端字段失配与 Mock 泄漏问题进行全链路根治：
    1. **新增纯逻辑云端归一化层 `src/core/cloudNormalizer.ts`（+ 5 项单测）**：统一对齐 `getMyTournaments` 原始返回字段（`completedMatches`、`updatedAt` ISO 字符串、缺失的 `modeLabel`/`playerCount`/`courtCount`）与 CloudBase `tournaments` 完整文档（兼容 `players` 对象/ID、`rounds[].matches[]` 字符串 ID 队阵、多种 `score` 嵌套格式与 `singles_rr` 单打模式），内置 `computeProgressPercent` 与相对时间格式化，彻底消灭 `NaN%`、空胶囊、`· 人 ·`；
    2. **真实云端全量文档拉取与水合（`src/platform/cloud.ts` + `tournamentStore.ts`）**：`fetchMyTournaments` 批量查询 `tournaments` 集合补全真实人数/场地/赛程进度；新增 `fetchTournamentDetail(id)`，首页点进任何球局（含 Hero「名单大厅」按钮）先拉取真实云端文档并保留 `cloudId`；`fetchCompletedHistory` / `fetchCompletedTournamentById` 在真机端拉取并合并云端已完赛球局，修复「我的」页历史空白与历史详情打不开；
    3. **写操作云函数契约精准对齐**：`launch` 真机建局传入真实用户 `nickname`/`creatorGender`/`avatar` 并以真实创建者初始化（不再塞入 4 名假人）；`lobby` 真机不再预填假接龙示例，开赛前先同步 `updateSettings` 再调用 `startTournament` 并回拉真实云端排阵；`match` 仅在完赛且非平局时携带真实 `cloudRoundIndex`/`cloudMatchIndex` 调用 `submitScore`（不再每次 `+1`/`-1` 误报同步失败），并拦截平局误点完赛；
    4. **清理真机 Mock 泄漏与交互体验升级**：`profileStore` 真机不再默认硬编码「林子轩」；`water` 真机初始空账不塞假「首局热身」；`home` / `stats` 增加 `useDidShow` 自动静默刷新，`home` 开启原生下拉刷新。
  - **M18（`5e5f7e0`）**：在保持 Taro 4 + React 18 + TS + Vite + Tailwind 技术栈与亮色赛事玉绿视觉体系不变的前提下，彻底消除老用户路径断层：
    1. 恢复底部原生 3-Tab `tabBar`（`首页` / `发起` / `我的`，复用 `tab-*.png` 图标并同步 Weapp/H5 打包拷贝），`SafeNavBar` 与首页 Tab 跳转统一改为 `Taro.switchTab`；
    2. `pages/launch` 还原线上习惯顺序：**「快速打水」重回顶部第一张卡**，「费用 AA 计算」以轻量单行条紧随其后，「完整比赛」场地/分制改为紧凑快选条（球局名称与混双开关可按需展开），首屏同时直达快速打水与多人轮转；
    3. `pages/home` 卸掉冗余 2×2 重复占屏入口，在「我的赛事」补回线上习惯的**状态筛选（全部/进行中/待开赛/已完赛 + 计数）**与**排序（最近更新/按人数/按状态）**，并抽离零 Taro 纯逻辑模块 `src/core/tournamentList.ts` 及 4 项单测；
    4. `pages/stats` 正式承接「我的」Tab（去返回箭、移除与 TabBar 冲突的底部固定栏、清理英文装饰 Kicker）；清理残留 `e2e-failure.png` 并刷新 `.visual-qa/baseline/` 与 `review-board.html`。
  - **M17（`11049e9`）**：根治 `preflight: false` 导致全站 `.border / .border-t / .border-b` 缺失 `border-style: solid` 与微信小程序端缺失 `box-sizing: border-box`；修复 Weapp 原生 `<Button>`、`SegmentTabs`、`ToggleSwitch` 与 `<ScrollView scrollX>` 跨端一致性并精修 8 页。
  - **M16（`9b3258e`）**：100% 回归并升华线上 `main` 的**轻专业赛事中控台 · 赛事玉绿**体系（`#18B368` + `#F3F6F8`）与 GPU 合成微动效系统。
  - **M15（`1baee86` → `286ad67`）**：双端闭环与云契约补全（`cloud.ts`、H5 + Weapp 离屏 2D Canvas 战报、`useShareAppMessage`、`preview-ci.mjs`）。
  - **M14（`cbd8edd`）**：`SafeNavBar` 真实胶囊坐标适配、UI 原语库、8 页重构与 `<CustomWrapper>` 局部渲染隔离。
  - **M13（`e56ef29`）**：文档瘦身（`1 + 4` 活文档）+ 三层自动化验收基建（`arch-check.mjs` / `visual-audit.mjs` / `verify.mjs` / 14 态 Review Board）。
- **最新自动化门禁结果（Round 3 全绿）**：
  - `arch:check`：55 个 TS/TSX 文件、8 个注册页面、15 条路由链接，**0 违规**
  - `typecheck`：`tsc --noEmit` **0 错误**
  - `test`：16 个测试文件、**61/61 通过**（含 8 人 2 场 0 重复搭档与黄金搭档平滑排序单测）
  - `e2e:smoke`：**8/8 端到端链路通过，0 运行时错误**
  - `visual:audit`：**14/14 视口状态全部通过**（390×844 & 430×932，0px 横向溢出、0 胶囊重叠、0 小热区主按钮）
  - 双端生产构建：`build:weapp` 与 `build:h5` 均 0 错误通过
  - `npm run verify`：已兼容无 `pnpm` 环境，一条命令跑通全部 5 门禁。

## 历史里程碑摘要
- **M1–M5** (`214a838` → `bf4739c`)：Taro 4 + React 18 + TS + Vite 4 + Tailwind + `weapp-tailwindcss` 工程骨架、3 种赛制（多人轮转 / 固搭循环 / 红蓝小队）、11/15/21 分制、`SafeNavBar`、`tournamentStore`、乐观云同步、独立打水记账。
- **M6–M12** (`ddf0774` → `0bb9350`)：个人战绩页、历史详情页 + 离屏 Canvas 高清战报长图、球友名片云同步、现场换搭档/中途替补/加赛一轮/待录分筛选、排阵公平度体检、AA 场租快填、微信群邀请口令与口令入局、全仓深度审计与 24 人 4 场地压力不变量测试。

## 当前验收状态与新会话交接（Next Steps）
1. **已完成项**：
   - M20 Round 1 / Round 2 / Round 3 审美与体验盲审打磨已全部闭环并通过 5 门禁 + 双端生产构建，`.visual-qa/baseline/` 与 `review-board.html` 已同步刷新。
2. **桌面一页式验收看板**：`D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app\.visual-qa\review-board.html`。
3. **真机体验码（待授权）**：如需真机扫码复验，请显式授权后执行 `node scripts/preview-ci.mjs --confirm-preview`（不触碰 `main` 与线上云函数）。
