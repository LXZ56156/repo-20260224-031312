# 羽球轮转助手 v7 视觉与交互设计系统（Apple iOS 26 Liquid Glass · 极简赛事级）

## 1. 核心设计宪法（不言自明原则）
- **不言自明，零废话**：所有功能必须不言自明，严禁在顶栏副标题、卡片正文、角标中堆砌功能说明书、自我介绍或营销口号（如“93% 球局首选”、“独立记账”、“零和守恒 · 极速 1 步记一局”）。
- **用设计语言引导操作**：通过 Apple iOS 26 Liquid Glass 液态毛玻璃层次、空间留白、字号字重对比、高光折射描边、色阶状态点、弹簧滑块 `SegmentTabs` 与 Pill 触控按钮直接传达可操作性与当前状态。
- **克制、纯净、严格双层架构（Apple iOS 26 HIG 原厂规范）**：
  - **内容层（Content Layer）**：画布永远保持纯净中性的 `#F2F2F7`，卡片采用纯粹 `#FFFFFF` 实白浮层 + 柔和环境影，严禁在页面背景铺大面积绿色/彩色渐变，仅以纯粹翡翠绿 `#10B96B` 作为焦点主色；
  - **悬浮导航层（Navigation Layer）**：原生 iOS 26 Liquid Glass（SVG 物理折射 + 45° 镜面高光环 + 饱和毛玻璃）专属用于顶部悬浮栏、悬浮药丸 TabBar Dock、悬浮操作浮岛与独立玻璃胶囊，内容从下方滑过时自然折射透色。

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
1. `AppButton`：Apple Pill 全圆角按钮（主按钮带顶部玻璃高光，次级/幽灵按钮采用液态毛玻璃），主 CTA 高度强制 `>= 44px`。
2. `SurfaceCard`：`default`（液态毛玻璃浮层卡）/ `hero`（高透翡翠光晕液态玻璃 Hero 卡）/ `elevated`（微高亮焦点卡）/ `tinted`（浅薄荷功能区）。
3. `SkeletonCard`：GPU 合成微光扫过骨架屏原语，消灭冷启动/加载白屏文字感。
4. `SectionHeader`：极简 iOS 分组头（无装饰竖杠），左侧清晰标题 + 右侧轻量操作。
5. `SegmentTabs`：1:1 iOS 26 玻璃态 `UISegmentedControl`（支持 `sm`/`md` 尺寸，平滑弹簧滑块）。
6. `ToggleSwitch`：1:1 iOS 开关（50×30px，平滑弹簧位移）。
7. `SafeNavBar` & `StickyActionBar`：`.ios-glass-bar` / `.ios-glass-bottom` 饱和液态毛玻璃悬浮顶底栏，Weapp 端动态读取系统胶囊坐标。
