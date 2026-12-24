# 羽球轮转助手 v7 视觉与交互设计系统（Apple HIG · 极简赛事级）

## 1. 核心设计宪法（不言自明原则）
- **不言自明，零废话**：所有功能必须不言自明，严禁在顶栏副标题、卡片正文、角标中堆砌功能说明书、自我介绍或营销口号（如“93% 球局首选”、“独立记账”、“零和守恒 · 极速 1 步记一局”）。
- **用设计语言引导操作**：通过 Apple HIG 的空间留白、字号字重对比、无边框层次阴影、色阶状态点、iOS Segmented Control 与 Pill 触控按钮直接传达可操作性与当前状态。
- **克制、纯净、高对比**：彻底摒弃“绿盒套白盒”与泛滥的 `1px` 边框噪音；画布统一采用 iOS System Grouped Background `#F2F2F7`，卡片采用纯白 `#FFFFFF` + 柔光环境影，仅以纯粹翡翠绿 `#10B96B` 作为焦点主色。

## 2. 核心设计 Token（`apps/taro-app/tailwind.config.js`）
- **画布与层级（iOS 18 System Grouped）**：
  - `court-bg`: `#F2F2F7`（系统分组浅灰画布）
  - `court-surface`: `#FFFFFF`（纯白浮层卡片，默认无边框）
  - `court-soft`: `#F2F2F7`（次级控件/输入框柔和填充）
  - `court-mint`: `#F2FBF6`（极轻浅绿高亮底）
  - `court-ink`: `#1C1C1E`（Apple Primary Label，主标题与主数值）
  - `court-body`: `#3A3A3C`（正文）
  - `court-muted`: `#8E8E93`（Apple Secondary Label，辅助元数据）
  - `court-line`: `#E5E5EA`（Apple System Gray 5，0.5px/1px 极细内部分隔线）
- **焦点主色（Apple Sports 翡翠绿）**：
  - `brand-50`: `#ECFDF3` / `brand-100`: `#D1FAE5` / `brand-200`: `#A7F3D0`
  - `brand-500`: `#10B96B`（主 CTA、选中态、呼吸状态点）
  - `brand-600`: `#059656`（高对比绿字与按压态）
  - `brand-700`: `#047844`（深翡翠强调）
- **克制运动语义色**：
  - `accent-blue`: `#007AFF` / `accent-blueSoft`: `#EBF5FF`（男选手 / 蓝队 / 费用）
  - `accent-rose`: `#FF3B30`（女选手 / 红队 / 警示与负净额）
  - `accent-amber`: `#FF9500` / `accent-gold`: `#D97706`（领奖台与待开赛）

## 3. 排版与几何规范
- **SF Pro / PingFang SC 标尺**：大标题紧字距（`tracking-tight`），关键数值（胜率 `40px+`、比分 `34px`、总金额 `34px`）一律 `font-black tabular-nums`。
- **大圆角连续曲率**：Hero 卡 `24px`（`rounded-hero`）、标准分组卡 `18px`（`rounded-card`）、按钮全圆角 Pill（`rounded-full`）、输入/子控件 `12px`（`rounded-control`）。
- **零溢出与防截断**：所有胶囊/标签必须 `whitespace-nowrap`；横向筛选条使用无滚动条单行容器（`overflow-x-auto no-scrollbar`）。

## 4. UI 原语库（`src/components/ui/index.tsx` & `src/app.css`）
1. `AppButton`：Apple Pill 全圆角按钮，实色纯粹高对比，主 CTA 高度强制 `>= 44px`。
2. `SurfaceCard`：`default`（纯白无边框柔影）/ `hero`（纯白大圆角 + 极微翡翠顶光）/ `elevated`（微高亮焦点卡）/ `tinted`（浅薄荷功能区）。
3. `SectionHeader`：极简 iOS 分组头（无装饰竖杠），左侧清晰标题 + 右侧轻量操作。
4. `SegmentTabs`：1:1 iOS `UISegmentedControl`（34px 紧凑无边框浅灰轨道 + 纯白微影滑块）。
5. `ToggleSwitch`：1:1 iOS 18 开关（50×30px，平滑弹簧位移）。
6. `SafeNavBar`：与画布自然融合的半透明毛玻璃顶栏，仅呈现清晰页面标题，不写冗余副标题。
