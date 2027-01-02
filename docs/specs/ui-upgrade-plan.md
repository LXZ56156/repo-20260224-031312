# 羽球轮转助手 v7 · UI 改造升级与规范制定完整方案

> **状态**：**已实施并封板（commit `2650305`，已清全量缓存直推手机微信 `wxf6f4e0b09e293521`）**  
> **基准 → 落地 SHA**：`v7/taro4` @ `c8fcdb6` → **`2650305`**  
> **日期**：2027-01-02  
> **已锁定决策**：
> 1. **主按钮保留微垂直渐变**（`.app-btn-primary` / `.app-btn-emerald` 维持翡翠双阶渐变，不压扁为纯平实色；同步清理旧注释矛盾）。
> 2. **稳健精致升级路线**：保留「Apple 瓷釉浅色 × iOS 26 Crystal Clear Liquid Glass」骨架与全部 WeApp 硬约束，聚焦 **规范契约化、Token 单源收敛、去 AI 味、排版字阶、留白分组、动效手感统一**。
> 3. **工程红线不变**：严格遵守 `arch-check.mjs` Rules A–K（Taro 4.3.3 + React 18 + Tailwind v3.4 + `weapp-tailwindcss` + 微信小程序 WXSS）。

---

## 1. 调研来源核验总表（@LZXhuihe 全部 311 条书签 + 一手开源资料）

2027-01-02 通过 Edge 登录态平滑滚完 `@LZXhuihe` 全部 **311 条** X 书签（最新 → `2026-08-20`），补齐了 `x-ui-bookmarks.md` 中缺失的 5 条链接、纠正了 7 处 handle/归类偏差，并精读了关键外部仓库与规范原文。

### 1.1 直接采纳（进入本项目规范与改造方案）

| 来源（已核实真实 Handle / 仓库） | 核心价值 | 采纳方式 |
| :--- | :--- | :--- |
| **飞翔的企鹅x `@BystAnd3rs`**<br>[原帖](https://x.com/BystAnd3rs/status/2110404747605709153) · [Caho1/open-claude-ui](https://github.com/Caho1/open-claude-ui) | Claude Desktop 逆向手册：4 层微对比表面阶梯、0.5px 发丝细边、**7 档非线性透明阶梯滚动渐隐**、4 套特调弹簧参数（拒统一 `ease-out`）、150ms 滚动让权、4px 拖拽死区 | 升级 `.sticky-bottom-fade` 为 7 档非线性渐隐；定义 4 档动效时长/曲线；固化 4 层浅色表面阶梯 |
| **Cuvii `@thecuvii`**<br>[原帖](https://x.com/thecuvii/status/2136203006785822774) · [Typography Notes](https://cuvii.dev/notes/typography/) | 结构优先于样式；**组内间距 < 组间间距**，用留白取代满屏分割线（2026 最常见 AI slop）；标题距下方近、距上方远；大字紧行高/负字距、正文 `1.45~1.5`、小标签宽字距 | 建立 6 档字阶表与行高/字距规则；清理无意义细分割线；治理 `pages/` 中 83 处 `9–11px` 小字号 |
| **Nathan `@nxtxan`**<br>[原帖](https://x.com/nxtxan/status/2128790162385895889) | Google 官方 11 项设计技能/规范（`DESIGN.md`、`Atmospheric Glass`、`gemini-frontend-design`、`extract-design-md`、`a11y-debugging` 48×48 热区与对比度） | 采用 `DESIGN.md` YAML + 人读规则格式；固化热区与对比度硬门禁 |
| **Shubham Saboo `@Saboo_Shubham_`**<br>[原帖](https://x.com/Saboo_Shubham_/status/2128933361783918864) · [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md) | Vercel CEO 实证 `design.md` 可消除前端漂移；9 段式标准结构（Apple / Linear / Stripe 参考） | 将现有 56 行 `docs/DESIGN_SYSTEM.md` 升级为 9 段式权威规范 |
| **jackluos `@jackluos3lpo`**<br>[原帖](https://x.com/jackluos3lpo/status/2135264321584128336) | 汇总 6 家官方免费指南：Apple HIG、Material 3、Fluent 2（4px 间距体系）、IBM Carbon（2–64px）、Atlassian Spacing、Ant Design | 锁定 **4px 基准网格**（`4/8/12/16/20/24/32`） |
| **观默 `@guanmo_ai`**<br>[原帖](https://x.com/guanmo_ai/status/2137353085395886301) · [ui-moments](https://github.com/guanmo-ai/ui-moments) | 去 AI 味布局对比；MIT 开源 144+ 微交互（`Odometer Stepper`、`Hold to Confirm`、`Copy Button` 等） | 提炼「去 AI 味 Do's/Don'ts」；录分数字跳变、复制账单/名单参考交互思路 |
| **良竹 `@liangzhu_AI`**<br>[原帖](https://x.com/liangzhu_AI/status/2113520294870630775) | 宝玉 `@dotey` 逆向 Claude Design Skill：靠默认挂载严谨的 Design System Skill 维持审美稳定 | 在规范第 9 段提供 Agent 每次改 UI 必查的 10 秒清单 |
| **Lonely `@Lonely__MH`**<br>[原帖](https://x.com/Lonely__MH/status/2096146061597241503) | （纠偏：书签内无“9月13日 AI 改 UI”，实为 9月5日 *Rethinking skills and prompts for GPT-6 Astra*）核心提醒：**精简规范、删除冗余与过时指令** | 保证升级后的 `DESIGN_SYSTEM.md` 高密度精炼、无自相矛盾注释 |

### 1.2 仅借鉴理念，严禁直接引入源码

| 来源 | 借鉴点 | 禁用原因（Taro 4 / WXSS 限制） |
| :--- | :--- | :--- |
| **不叫韦恩 `@VaneAILab`** · [dinggao-ui](https://github.com/VaneAi888/dinggao-ui) | “苹果风难的不是玻璃，是状态过渡无硬切”；可查询其免费 MCP（130 条 UI/UX 工艺规范） | 组件本体是 WebGL2 / Canvas 2D，小程序业务页常驻耗电且干扰 `<CustomWrapper>` 隔离 |
| **秦潇胤 `@Litx4i`** · [liquidglass.onemorethink.dev/docs](https://liquidglass.onemorethink.dev/docs) | **Free at rest**（静止零开销）+ 降级态绝不变白框 | 纯 WebGL2 React 组件，不兼容微信小程序 WXSS（本项目保留 CSS `backdrop-filter` + `.no-glass-fallback`） |
| **Ray Wang `@raywang`** · `coss ui` | Primitives → Particles → Atoms 分层、清爽表单比例 | 基于 Base UI + Tailwind v4 + React DOM/ARIA，不兼容 Taro + Tailwind v3 |
| **Swami `@SwamiMalode`** · `rareui.com` | 少数亮点微交互灵感（空态、计数、按钮反馈） | 依赖 Motion (Framer Motion)，小程序运行时不可用 |
| **Ruofeng Yang `@WShuiyin`** · 大看板理论 | 强化信息主次与可读性 | 仅参考 `stats` / `history-detail` / 战报长图与内部 `review-board.html`，不搬桌面大屏布局 |
| **冷酷小猫 `@icycat`** · [status/2136353602826592262](https://x.com/icycat/status/2136353602826592262) | 列表摘要：“把开关放到文字里面”的直觉交互（未抓全正文） | 仅作设置/筛选备选灵感，高频录分主流程维持高对比清晰控件 |
| **索螺丝 `@fiapp_pro`** · [status/2108026564588028136](https://x.com/fiapp_pro/status/2108026564588028136) | 列表摘要：参考 Telegram iOS 源码优化性能与手感（未抓全正文） | 原生源码思路，不直接复用代码 |

### 1.3 不适用本项目 UI 改造（归档忽略）

- **XiaoQing `@daydayup_xq`**（[status/2134538776517157111](https://x.com/daydayup_xq/status/2134538776517157111)）：`cns-paper-figures` 科研论文图表色卡库。
- **小互 `@xiaohu`**（[status/2135025914178420970](https://x.com/xiaohu/status/2135025914178420970)）：OpenAI ChatGPT Intelligent UI（Markdown+JSX 编译器架构）。
- **泊舟 `@bozhou_ai`**（[status/2096106852786618708](https://x.com/bozhou_ai/status/2096106852786618708)）：Codex Product Designs 画布插件推荐。
- **zero `@twoclipping`**（[status/2103273003555402193](https://x.com/twoclipping/status/2103273003555402193)）：列表摘要为 Opus 5.5 纯代码生成动效视频（非 App 交互组件）。
- **花叔 `@AlchainHust`**（[status/2107471080499921011](https://x.com/AlchainHust/status/2107471080499921011)）：`huashu-art` 短视频起号 Skill。

---

## 2. 项目现状基线审计（实测数据，对应 `c8fcdb6`）

### 2.1 各页面扫描统计

| 页面 (`apps/taro-app/src/pages/*/index.tsx`) | 行数 | 硬编码 Hex | 超小字号 (`9–11px`) | 细分割线 (`border-t/b` / `h-px` / `h-[0.5\|1px]`) | 优先级 |
| :--- | ---: | ---: | ---: | ---: | :---: |
| `match` | 1960 | 9 | **18** | 3 | **P0** |
| `home` | 862 | 10 | 4 | 2 | **P0** |
| `launch` | 437 | 6 | 5 | **4** | **P0** |
| `water` | 1948 | 13 | **12** | 3 | **P1** |
| `aa-calc` | 964 | 10 | **13** | 2 | **P1** |
| `lobby` | 1707 | 7 | 8 | 3 | **P1** |
| `stats` | 1318 | **20** | 8 | **5** | **P2** |
| `history-detail` | 975 | 4 | **12** | 2 | **P2** |
| `share-entry` | 545 | 5 | 3 | 0 | **P2** |
| **合计（Pages）** | — | **84** | **83** | **24** | — |

- **公共组件 (`src/components/`)**：`ErrorBoundary.tsx`(1 hex)、`FloatingTabBar.tsx`(2 hex)、`GenderBadge.tsx`(2 micro)、`SafeNavBar.tsx`(3 hex, 2 micro)、`SyncStatusBadge.tsx`(2 micro)、`ui/index.tsx`(2 hex, 2 micro) → **共 8 hex / 8 micro**。
- **离屏战报 (`src/platform/posterCanvas.ts`)**：**34 hex**（最适合通过 `src/theme/tokens.ts` 统一引用）。
- **超小字号细分（Pages 83 处）**：`text-[9px]`: **3**、`text-[10px]`: **8**、`text-[11px]`: **72**。
- **已定位的漂移与杂色（需优先收口）**：
  1. `text-[9px]`（3 处，低于可读底线）：
     - `src/pages/history-detail/index.tsx:713`
     - `src/pages/stats/index.tsx:906`
     - `src/pages/water/index.tsx:1440`
  2. 散落的体系外色值（红/灰分裂）：
     - `#DC2626` → `src/pages/home/index.tsx:312`（`confirmColor`）
     - `#FF3B30` → `src/pages/lobby/index.tsx:478`、`src/pages/water/index.tsx:1366`（`confirmColor`）
     - `#64748B` → `src/pages/water/index.tsx:1521`（图标色，建议收敛至 `#6B7280` `court.muted`）
     - `#0B0D10` → `src/components/SafeNavBar.tsx:82`（模拟灵动岛胶囊，可保留为专属 `system.island` 或注记）
  3. **高频 Hex Top 6**（Pages + Components，绝大部分来自 `lucide-react-taro` `color` 与 `placeholderStyle`）：
     `#9CA3AF`(26) · `#059669`(18) · `#6B7280`(16) · `#D97706`(6) · `#2563EB`(5) · `#FFFFFF`(5) · `#E11D48`(4)
  4. **死 Token 与注释矛盾**：
     - `tailwind.config.js` 注释写 `v8`，而 `DESIGN_SYSTEM.md` 写 `v7`；
     - `accent.lime: '#C8F135'` 在 `pages/` **0 处引用**（确认无用后可移除）；
     - `app.css` 注释写「实色纯粹高对比，告别油腻渐变」，但 `.app-btn-primary` / `.app-btn-emerald` 实际为双阶翡翠渐变（用户已确认**保留渐变**，改为准确描述规范）。

---

## 3. 新版 `docs/DESIGN_SYSTEM.md` 完整 9 段式草案

> 以下为可直接替换现有 56 行 `docs/DESIGN_SYSTEM.md` 的权威规范蓝本（遵循 Google `DESIGN.md` + `VoltAgent/awesome-design-md` 9 段结构，已保留本项目全部 WeApp 铁律）。

```markdown
---
version: 7.2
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
- **语义色收敛**：统一警示/删除红为 `#E11D48`（逐步替换散落的 `#DC2626`、`#FF3B30`）；中性灰图标统一用 `#6B7280` 或 `#9CA3AF`（禁用 `#64748B`）。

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
  2. **控件切换（Control）**：`220–260ms` `cubic-bezier(0.32, 1.25, 0.56, 1)` → `ToggleSwitch`、`SegmentTabs` 轻过冲弹簧位移；`score-bump` `200ms` 轻微弹性放大。
  3. **浮层与面板（Panel）**：`220–350ms` `cubic-bezier(0.22, 1, 0.36, 1)` → `sheet-up` / `tab-slide-*` / `podium-rise-*`；**特例**：含原生输入的 `<ModalSheet>` 强制纯透明度 `.modal-fade-in`（`180ms`），规避 WeApp `transform` 导致输入光标错位。
  4. **Dock 透镜与进度（Hero）**：`380–460ms` `cubic-bezier(0.26, 1.16, 0.36, 1)` → `liquid-lens-track` 与 `hero-progress-fill`。
- **7 档非线性滚动渐隐**：`.sticky-bottom-fade` 由 4 段升级为 7 档非线性 Alpha 阶梯（`0%→0 / 16%→0.08 / 32%→0.22 / 48%→0.44 / 64%→0.68 / 82%→0.88 / 100%→0.99`），消除高分屏切断感。
- **拖拽防误触**：若未来引入横向手势/拖拽排序，位移 `< 4px` 视为点击，超过再激活拖拽态。
- **无障碍降级**：`prefers-reduced-motion` 规则统一放在 `src/index.html`（禁止放入 `app.css`）。

### 6. Component Primitives（原语规格与触控热区）
- **触控热区标准**：主 CTA 高度 `>= 44px`；返回、关闭、删除、交互态 `GenderBadge` 视觉保持轻盈，但外层透明扩展热区须达 **`44×44px`**（Android 宽裕场景目标 `48px`）。
- 核心原语（复用 `src/components/ui/index.tsx` & `FloatingTabBar.tsx`）：
  - `AppButton`：纯 `<View>` + `<Text>`，Pill 圆角，`sm: 40px` / `md: 46px` / `lg: 52px`，内置 `loading` 与 `disabled` 态。
  - `SurfaceCard`：`default` / `hero` / `hero-dark`（丝缎白玉光，禁黑底）/ `elevated` / `tinted`。
  - `PillTag`：全站唯一交互胶囊（外层 `<View>` 居中包裹 `<Text className="leading-none whitespace-nowrap">`，`sm: 28px` / `md: 34px`）。
  - `ModalSheet`：遮罩 `catchMove` 与内容卡片兄弟解耦 + `z-[100]` + `position='center'|'top'` + H5 引用计数锁滚。
  - `SegmentTabs` / `ToggleSwitch` / `SyncStatusBadge` / `SkeletonCard` / `ErrorBoundary` / `SafeNavBar` / `StickyActionBar`。
- **全矢量图标**：统一 `lucide-react-taro@1.5.2`（`strokeWidth={1.75~2.15}`），禁用旧 PNG、Unicode `♂`/`♀` 与残留 Emoji。

### 7. Do's and Don'ts（去 AI 味 Anti-Slop 清单 + WeApp 红线）
**Do（推荐）**：
- 通过 `src/theme/tokens.ts` 引用图标 `color`、`placeholderStyle` 与 Canvas 色值。
- 优先使用 `gap` 与留白分组；用 `tabular-nums` 对齐所有数字列。
- 长列表/战报 `<ScrollView scrollY>` 设显式高度，横向 `<ScrollView scrollX enableFlex enhanced>` 内层加 `flex-shrink-0 w-max`。
- `<Input>` / `<Textarea>` 统一传入 `placeholderStyle`（引用 `TOKENS.placeholderStyle`）。

**Don't（严禁）**：
- 严禁黑底/深灰卡片、黑底胶囊、荧光绿开关、无意义重阴影或重黑边框。
- 严禁“卡片套三层卡片”、“每行都画分割线”、“顶栏/卡片堆废话副标题”。
- 严禁新增 `text-[9px]` 或在 `pages/` 散写未登记的魔法 Hex。
- **WeApp 编译与运行时红线（`arch-check` Rules A–K 拦截）**：
  - `<Text>` 禁止直接设 `h-[..]` / `h-*` / `leading-[..]` / `leading-*` / `flex`（Rule F）。
  - `app.css` 严禁包含 `@media (prefers-reduced-motion: reduce)`、`@supports` 或 `taro-*-core` 选择器（Rule H，全迁入 `src/index.html`）。
  - 禁用 `space-y-*` / `space-x-*`（Rule I）。
  - 禁用 `getSystemInfoSync`（Rule J）。
  - `project.config.json` 保持 `"es6": false, "enhance": false`（Rule G）。
  - `package.json` 保持 `browserslist` 覆盖 `iOS >= 12` 保留 `-webkit-backdrop-filter`。
  - `pages/match/index.tsx` 录分卡片保持 `<CustomWrapper>` 性能隔离（Rule E）。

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
```

---

## 4. 基础层改造蓝图（阶段 2 待实施，当前未改代码）

### 4.1 新建 `apps/taro-app/src/theme/tokens.ts`
零 `@tarojs/taro` 依赖（纯 TS 常量），供 `lucide-react-taro` `color`、`Taro.showModal({ confirmColor })`、`placeholderStyle`、`posterCanvas.ts` 共用：

```ts
export const COLORS = {
  brand: {
    50: '#ECFDF5',
    100: '#D1FAE5',
    200: '#A7F3D0',
    400: '#34D399',
    500: '#10B96B',
    600: '#059669',
    700: '#047857',
    800: '#065F46',
    900: '#064E3B'
  },
  court: {
    bg: '#F3F4F6',
    soft: '#F1F2F5',
    surface: '#FFFFFF',
    mint: '#ECFDF5',
    heroEnd: '#FAFDFB',
    ink: '#111315',
    body: '#374151',
    secondary: '#4B5563',
    muted: '#6B7280',
    placeholder: '#9CA3AF',
    line: '#E5E7EB'
  },
  accent: {
    blue: '#2563EB',
    blueSoft: '#EFF6FF',
    rose: '#E11D48',
    roseSoft: '#FFF1F2',
    amber: '#F59E0B',
    gold: '#D97706'
  },
  system: {
    island: '#0B0D10'
  }
} as const;

export const PLACEHOLDER_STYLE = 'color:#9CA3AF;font-weight:400;';
```

### 4.2 调整 `apps/taro-app/tailwind.config.js`
- 将注释 `// v8 Apple Porcelain Light` 统一对齐为 `// v7.2 Apple Porcelain Light`。
- 移除 0 引用的死 Token `accent.lime: '#C8F135'`（改前先确认全仓无引用）。
- 补齐 `court.secondary: '#4B5563'`、`court.placeholder: '#9CA3AF'`、`accent.roseSoft: '#FFF1F2'`，与 `tokens.ts` 一一对应。

### 4.3 升级 `apps/taro-app/src/app.css`（保持无 `@media`/`@supports`/`taro-*-core`）
1. **修正渐变按钮注释**（保留现有翡翠渐变）：改为 `/* Apple Pill 跨端按钮系统（翡翠双阶微渐变主行动 + 纯净中性辅钮） */`。
2. **`.sticky-bottom-fade` 升级为 7 档非线性 Alpha 渐隐**（参考 `open-claude-ui`）：
   ```css
   .sticky-bottom-fade {
     background: linear-gradient(
       180deg,
       rgba(243, 244, 246, 0) 0%,
       rgba(243, 244, 246, 0.08) 16%,
       rgba(243, 244, 246, 0.22) 32%,
       rgba(243, 244, 246, 0.44) 48%,
       rgba(243, 244, 246, 0.68) 64%,
       rgba(243, 244, 246, 0.88) 82%,
       rgba(243, 244, 246, 0.99) 100%
     );
   }
   ```
3. **统一 4 档动效时长/曲线**（按现有 `.app-btn` / `.tap-card` / `.tap-pill` / `.seg-indicator` / `.sheet-up` / `.liquid-lens-track` / `.hero-progress-fill` 逐项校齐至规范表，避免零散写 `130ms`/`140ms`/`160ms`/`200ms`/`260ms`/`280ms`）。

### 4.4 可选：`scripts/arch-check.mjs` 增补轻量门禁（阶段 3 后开启）
- **Rule L（warn → error）**：拦截新增 `text-[9px]` 与散落红/灰杂色（`#DC2626`、`#FF3B30`、`#64748B`）。
- **Rule M（warn）**：提示 `pages/` 中新增裸 Hex 字面量，引导引用 `COLORS` / `PLACEHOLDER_STYLE`。

---

## 5. 九页分批改造清单（阶段 3 待实施）

| 批次 | 页面 / 文件 | 具体改造点（基于实测扫描） |
| :---: | :--- | :--- |
| **P0** | `pages/match/index.tsx` | 收敛 **18 处** `10–11px` 小字号（区分录分关键态与辅信息，提升球馆强光可读性）；替换 **9 处** Hex 至 `COLORS`；审视 **3 处**分割线改为留白分组；保持 `<CustomWrapper>` 隔离，评估数字 `+1/-1` 跳变阻尼微调 |
| **P0** | `pages/home/index.tsx` | 替换 **10 处** Hex（含 `confirmColor: '#DC2626'` → `COLORS.accent.rose`）；收口 **4 处** micro 字号与 **2 处**分割线；检查主球局 Hero 与历史双行卡留白比例（标题距上远、距下近） |
| **P0** | `pages/launch/index.tsx` | 替换 **6 处** Hex；精简 **4 处**分割线（优先用 `gap` 分组）；校准 **5 处** micro 字号，确认展开「更多设置」在 `393×852` 一屏完整露出主钮 |
| **P1** | `pages/water/index.tsx` | 修复 `1440` 行 **`text-[9px]`**；替换 **13 处** Hex（含 `#FF3B30` → `COLORS.accent.rose`、`#64748B` → `COLORS.court.muted`）；治理 **12 处** micro 字号与 **3 处**分割线 |
| **P1** | `pages/aa-calc/index.tsx` | 替换 **10 处** Hex；治理 **13 处** micro 字号与 **2 处**分割线；保持大额 `¥99999.99` 动态降字号与 `44px` 删除热区 |
| **P1** | `pages/lobby/index.tsx` | 替换 **7 处** Hex（含 `#FF3B30` → `COLORS.accent.rose`）；治理 **8 处** micro 字号与 **3 处**分割线；检查全宽标题与队员列表分组节奏 |
| **P2** | `pages/stats/index.tsx` | 修复 `906` 行 **`text-[9px]`**；收敛最多 **20 处** Hex；精简最多 **5 处**分割线（按 `Cuvii` 留白分组原则重整战绩看板）；治理 **8 处** micro 字号 |
| **P2** | `pages/history-detail/index.tsx` | 修复 `713` 行 **`text-[9px]`**；收敛 **12 处** micro 字号与 **4 处** Hex、**2 处**分割线；强化领奖台与对阵战报的信息主次（`WShuiyin` 看板层次） |
| **P2** | `pages/share-entry/index.tsx` | 替换 **5 处** Hex；治理 **3 处** micro 字号（已无分割线） |
| **同步** | `platform/posterCanvas.ts` + `components/*.tsx` | 替换 `posterCanvas.ts` **34 处**与公共组件 **8 处** Hex（`SafeNavBar.tsx:82` 用 `COLORS.system.island`）；核查组件内 **8 处** micro 字号 |

---

## 6. 执行与验收流程

1. **实施顺序**：
   - Step A：将第 3 节草案正式落入 `docs/DESIGN_SYSTEM.md`，并落地 `src/theme/tokens.ts` + `tailwind.config.js` + `app.css`。
   - Step B：按 **P0 → P1 → P2** 分批改造页面，每批完成立即对 `pnpm dev:h5` 执行 `node scripts/visual-audit.mjs --url http://127.0.0.1:10086` + 多模态审图。
   - Step C：全量完成后执行 `pnpm build:h5 && pnpm build:weapp && pnpm verify`（含 `arch:check`、`typecheck`、`vitest`、`e2e:smoke`、`visual:audit`），更新基线（如需）并在微信开发者工具清全量缓存后抽检真渲染实拍。
2. **实施与验收结论（2027-01-02，`2650305`）**：
   - **已完成**：Step A（`docs/DESIGN_SYSTEM.md` 9 段式、`src/theme/tokens.ts`、`tailwind.config.js` 移除 `accent.lime`、`app.css` 7 档 `.sticky-bottom-fade` 与 4 档动效）、Step B（5 路并行完成 9 页 + `posterCanvas.ts` + 公共组件改造，全站 `text-[9px]` 与废弃杂色清零，`pages/**/*.tsx` & `components/**/*.tsx` 裸 Hex 0 残留）、Step C（`arch-check.mjs` 新增 Rule L/M，`pnpm verify` 7/7 全绿、11/11 极端窄屏 `overflowPx=0`、`visual:baseline` 锁定 `diff=0%`，已直推手机微信预览）。
   - **待人工点检**：在手机微信预览版完成真机点检（去分割线留白、7 档渐隐护裙、极窄角标与 `aa-calc` 快填区）及微信公众平台隐私指引确认。
