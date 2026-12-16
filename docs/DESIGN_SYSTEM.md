# 羽球轮转助手 v7 视觉与交互设计系统（轻专业赛事中控台 · 赛事玉绿）

## 1. 审美定位
严格承袭线上 `main` 分支（`6.1.2-702625a`）深受认可的**「轻专业赛事中控台 · 赛事玉绿」**清爽亮色视觉体系，并在其之上全面升级排版均衡度、组件触感与微动效：
- **亮色通透质感**：纯白浮层卡片 + `#F3F6F8` 清爽冷浅灰画布 + 赛事玉绿径向柔光 Hero（`.hero-jade-surface`），彻底摒弃沉闷暗绿与泛黄底色，保证室内球馆强光与运动出汗场景下的极高可读性。
- **克制高效信息层级**：去除无意义英文装饰 Kicker，以玉绿竖条、轻柔描边与层次阴影组织信息，核心数据一律等宽数字对齐。

## 2. 核心设计 Token（`apps/taro-app/tailwind.config.js`）
- **品牌赛事玉绿（`brand` · 100% 对齐 `main`）**：
  - `brand-50`: `#F1FCF5`（浅玉绿徽章/柔和高亮）
  - `brand-100`: `#DDF7E8`（柔和边框/浅底强调）
  - `brand-200`: `#B5EED0`（玉绿卡片描边）
  - `brand-500`: `#18B368`（品牌主色、选中芯片、呼吸状态点）
  - `brand-600`: `#0E8F55`（主 CTA 渐变深端、高对比绿字）
  - `brand-700`: `#0A6F43`（按压态、深玉绿标题）
- **画布与文字（`court` · 100% 对齐 `main`）**：
  - `court-bg`: `#F3F6F8`（清爽冷浅灰画布）
  - `court-soft`: `#F7FAFC`（输入框/柔和浅底）
  - `court-mint`: `#F7FBF8`（浅薄荷玉绿表面）
  - `court-surface`: `#FFFFFF`（纯白主卡片表面）
  - `court-ink`: `#0F172A`（主标题/主数值深石板墨色）
  - `court-body`: `#334155`（正文与标签）
  - `court-muted`: `#64748B`（次要说明，确保 4.5:1 以上对比度）
  - `court-line`: `#E2E8F0`（1px 极细冷灰边框）
- **克制运动强调色（`accent`）**：
  - `accent-gold`: `#F59E0B` / `#D97706`（领奖台冠军、MVP、待开赛）
  - `accent-blue`: `#4F7BFF` / `#EAF0FF`（男选手 / 蓝队 / 费用徽章）
  - `accent-rose`: `#E11D48`（女选手 / 红队 / 警示与负净额）
  - `accent-lime`: `#B7F36B`（进度条亮绿高光）

## 3. 排版与数据规范
- **等宽数字（强制）**：所有比分、场次、胜率、金额、瓶数必须启用 `tabular-nums`，杜绝加减分抖动。
- **防换行与防截断**：短标签、芯片、快捷卡片标题必须 `whitespace-nowrap`；横向筛选条（轮次筛选、球友视角切换）使用单行横向滚动容器（`overflow-x-auto no-scrollbar`）杜绝孤立尾行换行。

## 4. UI 原语库（`src/components/ui/index.tsx` & `src/app.css`）
1. `AppButton`：通过 `app.css` 显式跨端按钮类（`.app-btn-*`）规避 Taro H5 默认 `<Button>` 样式覆盖，保证 `primary` / `secondary` / `ghost` / `danger` 在双端均高对比清晰可见；主 CTA 高度强制 `>= 44px`。
2. `SurfaceCard`：`default` / `hero`（玉绿径向渐变柔光）/ `elevated` / `tinted` 四种表面层级，可点击卡片自动带 `.tap-card` 弹性按压反馈。
3. `SectionHeader`：左侧 3px 玉绿强调竖条 + 中文主标题 + 右侧操作槽。
4. `SegmentTabs`：带弹簧缓动滑动白色胶囊指示器（`.seg-indicator`）的分段切换条。
5. `ToggleSwitch`：带平滑轨道位移与触感缩放的开关组件。
6. `MetricTile` / `EmptyState` / `StickyActionBar` / `PlayerAvatar`：统一圆角、毛玻璃安全区与性别色环。

## 5. 动效与微交互系统（`src/app.css`）
所有动效仅驱动 GPU 合成属性（`transform` / `opacity`），且内置 `@media (prefers-reduced-motion: reduce)` 无障碍降级：
- **入场阶梯动效（`.reveal` + `.reveal-1..5`）**：页面区块轻柔上浮淡入（`riseIn`），增强层次节奏。
- **比分跳动反馈（`.score-bump`）**：现场录分 `+1 / -1` 瞬间触发比分弹性缩放 + Weapp 轻震动（`Taro.vibrateShort`）。
- **实时呼吸指示灯（`.live-dot`）**：首页焦点进行中球局、现场「激战中」徽章与云同步徽章带轻柔脉动。
- **底部抽屉/弹窗滑入（`.sheet-up`）**：接龙导入、中途替补、名片编辑、战报预览弹窗使用弹簧滑入动效。
- **双端胶囊安全区**：`SafeNavBar` 使用半透明纯白毛玻璃顶栏（对齐 `main`），Weapp 端动态适配胶囊坐标，H5 端 1:1 胶囊留白。
