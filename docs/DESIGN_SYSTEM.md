---
version: 7.3
name: Badminton-Porcelain-Emerald
description: Apple 瓷釉浅色高定 × iOS 26 Crystal Clear Liquid Glass 运动工具设计系统。中性浅灰画布、四层微对比白色表面阶梯、翡翠绿双阶微渐变主行动钮与零废话不言自明交互。

colors:
  brand-50: "#ECFDF5"
  brand-100: "#D1FAE5"
  brand-200: "#A7F3D0"
  brand-400: "#34D399"
  brand-500: "#10B96B"
  brand-600: "#059669"
  brand-700: "#047857"
  brand-800: "#065F46"
  brand-900: "#064E3B"
  btn-grad-top: "#13BC6D"
  btn-grad-bottom: "#0A9F59"
  btn-emerald-top: "#10B96B"
  btn-emerald-bottom: "#059669"
  surface-0-canvas: "#F3F4F6"
  surface-1-soft: "#F1F2F5"
  surface-2-card: "#FFFFFF"
  surface-3-hero-end: "#FAFDFB"
  ink-primary: "#111315"
  ink-body: "#374151"
  ink-secondary: "#4B5563"
  ink-muted: "#6B7280"
  ink-placeholder: "#9CA3AF"
  line-hairline: "#E5E7EB"
  accent-blue: "#2563EB"
  accent-blue-soft: "#EFF6FF"
  accent-rose: "#E11D48"
  accent-rose-soft: "#FFF1F2"
  accent-danger-modal: "#E11D48"
  accent-amber: "#F59E0B"
  accent-gold: "#D97706"
  system-island: "#0B0D10"

rounded:
  control: 14px
  card: 22px
  hero: 26px
  island: 28px
  pill: 9999px

spacing:
  base: 4px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  xxl: 24px
  section: 32px

motion:
  press-ms: 120ms
  control-ms: 220ms
  panel-ms: 300ms
  progress-ms: 420ms
  ease-decel: "cubic-bezier(0.22, 1, 0.36, 1)"
  ease-spring: "cubic-bezier(0.32, 1.25, 0.56, 1)"
  ease-dock: "cubic-bezier(0.26, 1.16, 0.36, 1)"
  ease-bump: "cubic-bezier(0.34, 1.56, 0.64, 1)"
---

### 1. Visual Theme & Atmosphere（视觉气质与不言自明原则）
- **定位**：明亮、克制、球馆强光可读的 Apple 瓷釉浅色高定运动工具。
- **双层架构**：
  - **内容层（Content Layer）**：纯净中性浅灰画布 + 实白瓷釉浮板，**严禁黑底/深灰卡片**。
  - **悬浮导航层（Navigation Layer）**：iOS 26 Crystal Clear Liquid Glass（`blur(24px) saturate(215%)` + 镜面高光环）专属用于 `SafeNavBar`、`FloatingTabBar`、`StickyActionBar`；低端安卓 WeApp 端通过运行时 `.no-glass-fallback` 降级为乳白实底，绝不透字或变白框。
- **不言自明（强制）**：严禁在顶栏副标题、卡片正文、角标中堆砌功能说明或营销口号；用层级、留白、图标色阶与即时反馈本身引导操作。

### 2. Color Palette & Surface Ladder（4 层表面微阶梯与色彩克制）
- **4 层浅色表面阶梯（靠微明度 + 0.5px 极细外轮廓分层，拒绝重黑边）**：
  - `Surface 0`（画布底）：`#F3F4F6`（`court-bg`）
  - `Surface 1`（内嵌输入 / 柔和次级块）：`#F1F2F5`（`court-soft`）
  - `Surface 2`（标准瓷釉卡片）：`#FFFFFF`（`court-surface`）+ `0 0 0 0.5px rgba(17,19,21,0.045)` 微环
  - `Surface 3`（焦点 Hero / 悬浮玻璃岛）：丝缎白渐变 `#FFFFFF → #FAFDFB` + 右上角极微翡翠光晕 `rgba(16,185,107,0.085)`
- **主色克制原则**：翡翠绿（`brand-500/600`）仅用于主行动按钮、选中态、呼吸状态点、焦点外环与关键正向胜率。
- **主按钮渐变规范（已锁定）**：
  - `primary` / `light`：`linear-gradient(180deg, #13BC6D 0%, #0A9F59 100%)` + `0 4px 12px rgba(10,159,89,0.20)`
  - `emerald`：`linear-gradient(180deg, #10B96B 0%, #059669 100%)` + `0 4px 12px rgba(5,150,105,0.22)`
  - 按压态通过 `scale(0.97)` + `opacity: 0.86` 提供触感反馈，禁止夸张发光阴影。
- **语义色收敛**：统一警示/删除红为 `#E11D48`（底色 `#FFF1F2`，禁用 `#DC2626`、`#FF3B30`）；中性灰图标统一用 `#6B7280` 或 `#9CA3AF`（禁用 `#64748B`）。

### 3. Typography Rules（6 档字阶、行高字距与可读下限）
- **字体栈**：`-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'PingFang SC', 'Helvetica Neue', sans-serif`。
- **数字规范**：比分、胜率、场次、金额、倒计时、榜单排名统一开启 `tabular-nums`。
- **统一文案单位**：`X片场地` / `X分制` / `X轮` / 单场 `X局` / 整场 `X场` / 金额 `¥XX.XX` / `X 连胜`・`X 连败`。

| 层级 | 字号 / 字重 | 行高 | 字距 | 适用场景 |
| :--- | :--- | :--- | :--- | :--- |
| **Display** | `34px–40px` / `900` | `1.05` | `-0.03em` | 录分大比分、AA 总金额、个人核心胜率 |
| **Hero Title** | `20px–22px` / `700` | `1.18` | `-0.02em` | 首页主球局标题、空态标题、结算主标题 |
| **Nav / Modal Title** | `17px` / `700` | `1.24` | `-0.015em` | 顶栏标题、`ModalSheet` 标题、卡片一级标题 |
| **Body / Control** | `15px` / `500–600` | `1.45` | `-0.01em` | 主按钮、表单输入、主要列表行 |
| **Sub / Meta** | `13px` / `400–500` | `1.45` | `0` | 次级按钮、辅助说明、卡片次行元数据 |
| **Caption / Badge** | `12px` / `500–600` | `1.25` | `0.01em` | 时间戳、状态胶囊、筛选标签（**常规下限**） |

- **最小字号硬底线**：**禁止新增 `text-[9px]`**；常规业务文本下限 **`12px`**；仅底部 Dock 标签、领奖台角标等极窄徽章允许 `10px–11px` 且须配高对比色。
- **接近性原则（Proximity）**：标题距上方区块明显大于距下方正文（如 `mt-5` / `mb-2`），组内信息间距（`4–6px`）必须显著小于组间间距（`16–24px`）。

### 4. Layout Principles & Anti-Divider（4px 基准网格与留白分组）
- **基准视口**：常规验收 `393×852`（iPhone 16）与 `430×932`（Pro Max），向下兼容 `360×800` 与 `320×568`（零横向溢出、零按钮截断、零胶囊折行）。
- **4px 基准网格**：所有 `padding` / `gap` / `margin` 优先取 `4 / 8 / 12 / 16 / 20 / 24 / 32px`。
- **反分割线规则（Anti-AI-Slop）**：严禁习惯性给每行列表都塞 `border-b` 或 `h-px`；优先通过 `gap-*` 留白与 `Surface 1/2` 轻底差分组，仅在强表格对比或吸顶副栏底缘保留 `0.5px` 极细分割线。
- **间距实现**：容器纵向/横向间距统一使用 `flex flex-col gap-*` / `flex gap-*`，严禁使用微信小程序失效的 `space-y-*` / `space-x-*`。

### 5. Motion & Tactile Physics（4 档特调动效，拒绝统一 `ease-out`）
- **静止零开销（Free at rest）**：非交互/非加载状态下禁止常驻背景动画循环（仅直播进行中 `live-dot` 呼吸点与骨架扫光例外）。
- **4 档标准时长与物理曲线**：
  1. **按压微弹（Press）**：`120ms` `cubic-bezier(0.22, 1, 0.36, 1)` → `.app-btn` `scale(0.97)`、`.tap-card` `scale(0.985)`、`.tap-pill` `scale(0.94)`。
  2. **控件切换（Control）**：`220–260ms` `cubic-bezier(0.32, 1.25, 0.56, 1)` → `ToggleSwitch`、`SegmentTabs` 轻过冲弹簧位移；`score-bump` `220ms` 轻微弹性放大。
  3. **浮层与面板（Panel）**：`220–300ms` `cubic-bezier(0.22, 1, 0.36, 1)` → `sheet-up` / `tab-slide-*` / `podium-rise-*`；**特例**：含原生输入的 `<ModalSheet>` 强制纯透明度 `.modal-fade-in`（`180ms`），规避 WeApp `transform` 导致输入光标错位。
  4. **Dock 透镜与进度（Hero）**：`380–420ms` `cubic-bezier(0.26, 1.16, 0.36, 1)` → `liquid-lens-track` 与 `hero-progress-fill`。
- **7 档非线性滚动渐隐**：`.sticky-bottom-fade` 采用 7 档非线性 Alpha 阶梯（`0%→0 / 16%→0.08 / 32%→0.22 / 48%→0.44 / 64%→0.68 / 82%→0.88 / 100%→0.99`），消除高分屏切断感。
- **拖拽防误触**：若未来引入横向手势/拖拽排序，位移 `< 4px` 视为点击，超过再激活拖拽态。
- **无障碍降级**：`prefers-reduced-motion` 规则统一放在 `src/index.html`（禁止放入 `app.css`）。

### 6. Component Primitives（原语规格与触控热区）
- **触控热区标准**：主 CTA 高度 `>= 44px`；返回、关闭、删除、交互态 `GenderBadge` 视觉保持轻盈，但外层透明扩展热区须达 **`44×44px`**（Android 宽裕场景目标 `48px`）。
- 核心原语（复用 `src/components/ui/index.tsx` & `FloatingTabBar.tsx`）：
  - `AppButton`：纯 `<View>` + `<Text>`，Pill 圆角，`sm: 40px` / `md: 46px` / `lg: 52px`，内置 `loading` 与 `disabled` 态。
  - `SurfaceCard`：`default` / `hero` / `hero-dark`（丝缎白玉光，禁黑底）/ `elevated` / `tinted`。
  - `PillTag`：全站唯一交互胶囊（外层 `<View>` 居中包裹 `<Text className="leading-none whitespace-nowrap">`，`sm: 28px` / `md: 34px`）。
  - `ModalSheet`：遮罩 `catchMove` 与内容卡片兄弟解耦 + `z-[100]` + `position='center'|'top'` + `variant='fade'|'sheet'`（含原生输入默认 `'fade'` C3；无输入战报/筛选可用 `'sheet'` C1 底部抽屉，H5 叠加 `.page-depth-content` 景深微缩，WeApp 自动降级无全屏 blur）+ H5 引用计数锁滚。
  - `RollingDigits`（单节点交替 GPU keyframe 翻牌）/ `HoldConfirmButton`（纯 GPU `scaleX` + 双半圆 `rotate` 顺时针圆环，零 `setInterval`）/ `TopToastHost`（顶置灵动轻提示 + 一键撤回）/ `MiniCourtIndicator`（纯 CSS 双打半场偶右奇左发球线框）。
  - `SegmentTabs` / `ToggleSwitch` / `SyncStatusBadge` / `SkeletonCard` / `ErrorBoundary` / `SafeNavBar` / `StickyActionBar`。
- **全矢量图标**：统一 `lucide-react-taro@1.5.2`（`strokeWidth={1.75~2.15}`），禁用旧 PNG、Unicode `♂`/`♀` 与残留 Emoji。

### 7. Do's and Don'ts（去 AI 味 Anti-Slop 清单 + WeApp 红线）
**Do（推荐）**：
- 通过 `src/theme/tokens.ts` 引用图标 `color`、`placeholderStyle` 与 Canvas 色值。
- 优先使用 `gap` 与留白分组；用 `tabular-nums` 对齐所有数字列。
- 长列表/战报 `<ScrollView scrollY>` 设显式高度，横向 `<ScrollView scrollX enableFlex enhanced>` 内层加 `flex-shrink-0 w-max`。
- `<Input>` / `<Textarea>` 统一传入 `placeholderStyle`（引用 `PLACEHOLDER_STYLE`）。

**Don't（严禁）**：
- 严禁黑底/深灰卡片、黑底胶囊、荧光绿开关、无意义重阴影或重黑边框。
- 严禁“卡片套三层卡片”、“每行都画分割线”、“顶栏/卡片堆废话副标题”。
- 严禁新增 `text-[9px]` 或在 `pages/` 散写未登记的魔法 Hex。
- **WeApp 编译与运行时红线（`arch-check` Rules A–M 拦截）**：
  - `<Text>` 禁止直接设 `h-[..]` / `h-*` / `leading-[..]` / `leading-*` / `flex`（Rule F）。
  - `app.css` 严禁包含 `@media (prefers-reduced-motion: reduce)`、`@supports` 或 `taro-*-core` 选择器（Rule H，全迁入 `src/index.html`）。
  - 禁用 `space-y-*` / `space-x-*`（Rule I）。
  - 禁用 `getSystemInfoSync`（Rule J）。
  - `project.config.json` 保持 `"es6": false, "enhance": false`（Rule G）。
  - `package.json` 保持 `browserslist` 覆盖 `iOS >= 12` 保留 `-webkit-backdrop-filter`。
  - `pages/match/index.tsx` 与 `pages/score/index.tsx` 保持 `<CustomWrapper>` 性能隔离（Rule E）；供 `wx.pageScrollTo` / `createSelectorQuery` 定位的锚点 `id` 必须置于 `<CustomWrapper>` **外部**页面级 `<View>`。
  - **WeApp 合成性能红线**：严禁嵌套双重 `backdrop-filter`、对列表胶囊批量加 `backdrop-filter`、给全屏遮罩加 `backdrop-blur`、对 `infinite` 呼吸点动画 `box-shadow`、或在长按手势中用 `setInterval` 高频 `setState`；动效统一只走 GPU `transform`/`opacity`。
  - 禁用 `text-[9px]` 与废弃杂色 `#DC2626` / `#FF3B30` / `#64748B`（Rule L，error）；`src/pages/`（排除 `.config.ts`）裸 Hex 告警引导收敛至 `tokens.ts`（Rule M，warn）。

### 8. Responsive & Narrow-Screen Rules（极端窄屏契约）
- `320×568`：`SafeNavBar` 自动收紧标题字号；`launch` 预设胶囊与「更多设置」零重叠；`aa-calc` 大额 `¥99999.99` 动态降字号；双按钮行防截断。
- `360×800`：`home` 筛选条单行零吞字，列表卡片次行全宽+右对齐时间。
- `393×852` / `430×932`：`launch` 展开「更多设置」后主 CTA 仍一屏完整可见；底部留出悬浮 Dock / `StickyActionBar` 安全区避让。

### 9. Agent Prompt & 10-Second Visual Self-Check Guide
每次 AI 修改 UI 页面或组件前，先核对本文件；提交前逐项自检：
1. **无废话**：是否新增了可用图标/布局/留白替代的解释文字？
2. **表面干净**：是否只有 4 层浅色阶梯、无黑底卡片、无冗余分割线？
3. **Token 一致**：新增色值是否来自 `tailwind.config.js` / `src/theme/tokens.ts`？主按钮是否保留翡翠微渐变？
4. **字号合规**：是否无新增 `text-[9px]`、常规元数据 `>= 12px`、数字全开 `tabular-nums`？
5. **触控与窄屏**：小按钮可点区是否 `>= 44×44px`？`320/360/393/430` 是否 0 溢出？
6. **动效与静止开销**：是否复用 4 档曲线？`ModalSheet` 内含输入是否保持纯透明度入场？
7. **门禁验证**：日常迭代跑 `node scripts/visual-audit.mjs --url http://127.0.0.1:10086`；封板跑 `pnpm build:h5 && pnpm build:weapp && pnpm verify`。
