# 羽球轮转助手 v7 视觉与交互设计系统（Apple 瓷釉浅色高定 × iOS 26 Crystal Clear Liquid Glass）

## 1. 核心设计宪法（不言自明原则）
- **不言自明，零废话**：所有功能必须不言自明，严禁在顶栏副标题、卡片正文、角标中堆砌功能说明书、自我介绍或营销口号。
- **用设计语言引导操作**：通过 Apple 瓷釉微立体浮板、空间留白、字号字重对比、iOS 26 Crystal Clear 液态玻璃折射、弹簧滑块 `SegmentTabs` 与全圆角 Pill 触控按钮直接传达可操作性与当前状态。
- **纯净浅色双层架构（严禁黑底卡片）**：
  - **内容层（Content Layer）**：画布保持纯净中性浅灰 `#F3F4F6`（`court-bg`），卡片统一采用纯净 `#FFFFFF` 实白瓷釉浮板 + 极轻环境影与微弱高光轮廓（`.hero-obsidian-surface` 为丝缎白 + 右上角极微晨雾翡翠光晕 `rgba(16,185,107,0.085)`），**严禁使用黑底/深灰卡片**，翡翠绿 `#10B96B` 精准用于主行动与核心状态；
  - **悬浮导航层（Navigation Layer）**：高透浅色 iOS 26 Crystal Clear Liquid Glass（`rgba(255,255,255,0.56→0.38)` + `blur(24px) saturate(215%)` + 镜面高光环）专属用于顶部悬浮栏 `SafeNavBar`、常驻底部悬浮药丸 `FloatingTabBar` 与底部悬浮操作岛 `StickyActionBar`。

## 2. 核心设计 Token（`apps/taro-app/tailwind.config.js`）
- **画布与层级**：
  - `court-bg`: `#F3F4F6`（中性浅灰画布）
  - `court-surface`: `#FFFFFF`（纯白瓷釉浮层卡片）
  - `court-soft`: `#F1F2F5`（次级控件/输入框柔和填充）
  - `court-mint`: `#ECFDF5`（极轻翡翠高亮底）
  - `court-ink`: `#111315`（主标题与主数值，高对比深炭墨）
  - `court-body`: `#374151`（正文）
  - `court-muted`: `#6B7280`（辅助元数据）
  - `court-line`: `#E5E7EB`（0.5px/1px 极细内部分隔线）
- **焦点主色（Court Emerald 翡翠绿）**：
  - `brand-50`: `#ECFDF5` / `brand-100`: `#D1FAE5` / `brand-200`: `#A7F3D0` / `brand-400`: `#34D399`
  - `brand-500`: `#10B96B`（主 CTA、选中态、呼吸状态点）
  - `brand-600`: `#059669`（高对比绿字与按压态）
  - `brand-700`: `#047857` / `brand-800`: `#065F46`
- **克制运动语义色**：
  - `accent-blue`: `#2563EB` / `accent-blueSoft`: `#EFF6FF`（男选手 / 蓝队 / 费用）
  - `accent-rose`: `#E11D48`（女选手 / 红队 / 警示与负净额）
  - `accent-amber`: `#F59E0B` / `accent-gold`: `#D97706`（领奖台与待开赛）

## 3. 排版、图标与几何规范
- **现代大屏基准**：全站设计与验收锁定 **iPhone 16（`393×852`, DPR 3）** 与 **iPhone 16 Pro Max（`430×932`, DPR 3）**，Dynamic Island 安全区由 `SafeNavBar` 动态对齐系统胶囊坐标。
- **SF Pro / PingFang SC 标尺**：大标题紧字距（`tracking-tight`），关键数值（胜率 `40px+`、比分 `34px`、总金额 `34px`）一律 `font-black tabular-nums`。
- **大圆角连续曲率**：Hero 卡 `26px`（`rounded-hero`）、标准分组卡 `22px`（`rounded-card`）、输入/子控件 `14px`（`rounded-control`）、按钮与悬浮 Dock 全圆角 Pill（`rounded-full`）。
- **全矢量图标标准**：统一使用 `lucide-react-taro@1.5.2`（`strokeWidth={1.75~2.15}`，采用 Lucide v1 导出名如 `House`、`CirclePlus`、`CircleCheck`），严禁混用旧 PNG、Unicode `♂`/`♀` 或手画 CSS 图标。
- **零溢出与防截断**：所有胶囊/标签必须 `whitespace-nowrap`；横向筛选条使用无滚动条单行容器（`overflow-x-auto no-scrollbar`）；主容器纵向间距统一使用 `flex flex-col gap-*`（禁用微信小程序失效的 `space-y-*`）。

## 4. UI 原语库（`src/components/ui/index.tsx`、`src/components/FloatingTabBar.tsx` & `src/app.css`）
1. `AppButton`：纯 `<View>` + `<Text>` 实现的 Apple Pill 全圆角按钮（弃用微信原生 `<Button>`，彻底消除 iOS 3x 边角毛刺），主 CTA 高度强制 `>= 44px`，内置 `loading` 旋转态与 `tabular-nums`。
2. `SurfaceCard`：`default`（纯净实白瓷釉浮板）/ `hero-dark`（丝缎白 + 微晨雾翡翠光晕 Hero 卡）/ `elevated`（微高亮焦点卡）/ `tinted`（浅薄荷 `bg-brand-50/75` 功能区）。
3. `PillTag`：全站唯一交互胶囊原语（外层 `<View>` 居中包裹内层 `<Text className="leading-none whitespace-nowrap">`，`sm: 28px` / `md: 34px`），彻底取代行内 `<Text>` 胶囊，消除跨端基线错位与黑底胶囊。
4. `ModalSheet`：统一弹窗原语（遮罩 `z-[100]` + `catchMove` + `backdrop-blur-[8px]`，卡片 `rounded-hero shadow-elevated` + 纯透明度 `.modal-fade-in`），压过 `FloatingTabBar` 且不引起原生表单定位漂移。
5. `FloatingTabBar`：常驻保活 3-Tab 壳（`pages/home/index.tsx` 通过 `display: block/none` 切换首页 / `LaunchTabView` / `StatsTabView`）内的高透 iOS 26 Crystal Clear 液态玻璃悬浮药丸 Dock，点击零重载、零闪烁、零震动。
6. `SkeletonCard`：GPU 合成微光扫过骨架屏原语，搭配首页/战绩 SWR 本地缓存消灭二次进入等待感。
7. `SectionHeader`：极简 iOS 分组头（`px-4` 对齐卡片左缘，无装饰竖杠），左侧清晰标题 + 右侧轻量操作。
8. `SegmentTabs` & `ToggleSwitch`：1:1 iOS 玻璃态分段控制器（`sm`/`md`）与开关（50×30px），平滑弹簧位移。
9. `SafeNavBar`、`StickyActionBar` & `.ios-glass-subbar` / `.input-shell`：顶底饱和液态毛玻璃悬浮栏（返回热区 `40px`、底部 `.sticky-bottom-fade` 护裙防漏字）；吸顶副栏用 `.ios-glass-subbar` 消除双层玻璃接缝；输入框统一 `.input-shell` 翡翠聚焦微光与 `placeholderStyle`。
10. `SyncStatusBadge`：`synced` / `local` 正常态收敛为无边框「6px 圆点 + 11px 轻灰文案」，仅在 `syncing` / `error` 时展开边框胶囊。

## 5. 微信小程序 / Taro 4 渲染与样式铁律
1. **`<Text>` 禁止直接设高/行高/flex**：微信小程序原生 `<text>` 为行内节点，写 `h-[..]` / `leading-[..]` / `flex` 会导致文字贴顶不居中；必须由外层 `<View className="... flex items-center justify-center">` 居中包裹 `<Text className="leading-none">`（`arch-check` Rule F 拦截）。
2. **`app.css` 严禁包含 `@media (prefers-reduced-motion: reduce)` 与 `@supports` 降级块**：Tailwind v3 会将 `active:*` / `last:*` / `after:*` 等伪类 variant 输出到文件末尾，若 `app.css` 存在 `@media` / `@supports`，微信 WXSS 编译器 `wcsc` 可能丢弃其后规则；上述规则均已统一迁至 `src/index.html`（H5 生效），`arch-check` Rule H 同步校验源码与 `dist/weapp/app-origin.wxss`。
3. **保留 `-webkit-backdrop-filter` 前缀**：`apps/taro-app/package.json` 必须维护 `browserslist` 覆盖 `iOS >= 12`，防止 `autoprefixer` 裁掉 `-webkit-backdrop-filter` 导致 iOS < 18 微信 WKWebView 毛玻璃失效。
4. **禁用 `space-y-*` / `space-x-*`**：含 `<Input>` / `<Textarea>` 子节点的容器在微信端相邻选择器失效，全站统一 `flex flex-col gap-*`（`arch-check` Rule I 拦截）。
5. **弹窗与原生滚动/输入约束**：`<ModalSheet>` 必须 `z-[100]` + `catchMove` + 无持久 `transform`；`<ScrollView scrollY>` 必须设显式高度（如 `h-[52vh]`、`h-[156px]`）；横向 `<ScrollView scrollX enableFlex>` 内层容器需追加 `flex-shrink-0 w-max`；全站 `<Input>` / `<Textarea>` 统一传入 `placeholderStyle='color:#9CA3AF;font-weight:400;'`；可点击容器外层严禁使用 `pointer-events-none`。
6. **战报长图与浅色统一**：`posterCanvas.ts` 同样遵守 Apple 瓷釉浅色高定（`#F3F4F6` 画布 + `#FFFFFF` 丝缎白 Hero + 2-1-3 阶梯领奖台），全站严禁黑底卡片、黑底胶囊、荧光绿开关与残留 Emoji。
