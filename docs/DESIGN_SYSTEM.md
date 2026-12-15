# 羽球轮转助手 v7 视觉与交互设计系统（Court Editorial Sport）

## 1. 审美定位
以**「现代专业羽球馆 · 轻编辑运动美学」**取代通用后台模板风：高辨识度深松羽球绿作为品牌锚点，温润暖灰白画布提升球馆强光/出汗场景下的可读性，克制使用琥珀金作为冠军与焦点强调色，以明度对比 + 1px 极细描边 + 轻弥散阴影建立层次。

## 2. 核心设计 Token（`apps/taro-app/tailwind.config.js`）
- **品牌羽球绿（`brand` / Court Pine）**：
  - `brand-50`: `#E8F5F0`（浅底徽章/柔和高亮）
  - `brand-100`: `#C5E8DC`（柔和描边）
  - `brand-500`: `#149B7A`（亮态交互/图表）
  - `brand-600`: `#0E7C61`（主 CTA 按钮、高亮激活态）
  - `brand-700`: `#0B5D4B`（深松绿文字、按压态）
  - `brand-900`: `#073B30`（Dark Hero 深色球馆主卡片底色）
- **画布与文字（`court`）**：
  - `court-bg`: `#F5F6F3`（温润微暖球馆灰白画布）
  - `court-surface`: `#FFFFFF`（纯白主卡片表面）
  - `court-ink`: `#0E1726`（主标题/主数值深炭蓝黑）
  - `court-muted`: `#5A6577`（次要说明，确保 4.5:1 以上对比度）
  - `court-line`: `#E4E7E2`（1px 极细暖灰边框）
- **克制运动强调色（`accent`）**：
  - `accent-gold`: `#D97706` / `#F59E0B`（领奖台冠军、MVP、进行中亮点）
  - `accent-blue`: `#2563EB`（男选手 / 蓝队 / 冷静数据）
  - `accent-rose`: `#E11D48`（女选手 / 红队 / 警示与负净额）

## 3. 排版与数据规范
- **等宽数字（强制）**：所有比分、场次、胜率、金额、瓶数必须启用 `tabular-nums`，杜绝加减分抖动。
- **记分牌层级**：现场主比分 `30–34px font-extrabold tabular-nums`；页面主标题 `17px font-bold`；分区标题 `15px font-bold`；辅助元信息 `11–12px` 且对比度 ≥ 4.5:1。
- **防孤行与防截断**：短标签/芯片/金额必须 `whitespace-nowrap`；语义原子（人数、金额、分制）禁止被截断成半截。

## 4. UI 原语库（`src/components/ui/`）
所有页面优先复用以下 8 个原语，禁止裸写杂乱样式：
1. `AppButton`：统一圆角、按压缩放反馈（`active:scale-[0.98]`），主 CTA 高度强制 `>= 44px`。
2. `SurfaceCard`：`default` / `hero-dark` / `elevated` / `tinted` 四种表面层级。
3. `SectionHeader`：统一小标题 + 可选英文 kicker + 右侧操作槽。
4. `MetricTile`：大号 `tabular-nums` 数据格。
5. `SegmentTabs`：高触感分段切换条。
6. `EmptyState`：羽球视觉图标 + 明确主次文案 + 行动按钮。
7. `StickyActionBar`：底部毛玻璃安全区固定主操作栏（`env(safe-area-inset-bottom)`）。
8. `PlayerAvatar`：统一首字/头像徽章与性别色环。

## 5. 实战交互与安全区红线
- **单手盲操热区**：录分 `+1 / -1`、底部主 CTA、关闭按钮触控区实测 `>= 44px`；Weapp 端录分触发 `Taro.vibrateShort({ type: 'light' })`。
- **双端胶囊安全区**：`SafeNavBar` 在 Weapp 端动态读取 `Taro.getWindowInfo().statusBarHeight` 与 `Taro.getMenuButtonBoundingClientRect()`；H5 端保持 1:1 `87×32px` 胶囊占位且右侧安全留白。
- **纯净首屏**：H5 预览态切换器收进右上角紧凑悬浮开关，不污染真实用户首屏结构。
