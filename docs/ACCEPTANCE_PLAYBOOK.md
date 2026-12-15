# 自动化验证与一页式验收手册（Zero-Repeat-QA Playbook）

目标：**机器拦死所有工程与几何低级缺陷，Agent 内部闭环审图修净，用户每大阶段只需打开 1 个网页、5 分钟一次性拍板。**

## 1. 一键全检命令（`apps/taro-app/`）
```powershell
pnpm verify          # 一键跑完：arch:check + typecheck + vitest + e2e + visual:audit
pnpm visual:audit    # DOM 几何体检 + 全态截图 + 基线 Diff + 生成 review-board.html
pnpm visual:baseline # 封板后将当前全态图锁定为下一阶段的对比基线
```

### 极速 UI 迭代模式（跳过 1 分钟 `build:h5`）
日常调整样式时，保持一个终端运行 `pnpm dev:h5`（端口 `10086`），在另一终端直接秒级验收：
```powershell
node scripts/visual-audit.mjs --url http://127.0.0.1:10086
node scripts/e2e-smoke.mjs --url http://127.0.0.1:10086
```
里程碑封板前必须运行完整 `pnpm build:h5 && pnpm build:weapp && pnpm verify`。

## 2. 三层硬门禁标准
1. **第 1 层 · 机器硬门禁（`pnpm verify` 必须 0 错误退出）**
   - `arch:check`：0 `@tarojs/taro` 泄漏、0 `any`、0 生产 `console.log`、0 死路由。
   - `typecheck` + `test`：TypeScript 0 报错 + Vitest 全量通过（含 24 人 4 场地压力与 1~24 人分币守恒）。
   - `test:e2e`：Playwright 8 步全链路交互 0 `pageerror` / `console.error`。
   - `visual:audit`（390×844 iPhone 16 Pro 基准 + 430×932 Pro Max 大屏）：
     - **零横向溢出**：`scrollWidth <= innerWidth + 1` 且无可见元素越过右边界；
     - **零胶囊遮挡**：顶部导航内容与右上角 `87×32px` 微信胶囊区域零交集；
     - **主 CTA 触达达标**：标记 `data-primary-cta` 或核心按钮实测高度 `>= 44px`；
     - **像素回归 Diff**：存在 `.visual-qa/baseline/` 时自动计算每页像素变化率并生成红色 Diff 图。
2. **第 2 层 · Agent 多模态闭环自审**
   - Agent 必须亲自打开本轮新图核查视觉层级、留白、对比度、换行与美观度；发现任何肉眼瑕疵直接就地修复并重跑 `pnpm verify`，绝不把半成品交给用户。
3. **第 3 层 · 面向用户的「一页式验收看板」**
   - `visual:audit` 自动输出单文件 HTML：**`apps/taro-app/.visual-qa/review-board.html`**。
   - 内含：顶部 6 项指标红绿灯、按用户旅程排列的 8 页高清画廊、**新旧滑动对比条（Before / After）**、像素 Diff 视图与点击放大镜。

## 3. 真机预览码（仅在用户验收看板通过并显式授权后执行）
```powershell
pnpm build:weapp
node scripts/preview-ci.mjs --confirm-preview
```
- 凭据与依赖自动查找顺序：worktree 根目录 `.env.local` → `apps/taro-app/.env.local` → 主仓 `main/.env.local`（兼容 `WX_APPID` / `MP_APPID` 与 `WX_PRIVATE_KEY_PATH` / `MP_PRIVATE_KEY_PATH`，`miniprogram-ci` 亦自动兜底从主仓加载）。
- 产物保存至 `.visual-qa/preview-qr.jpg`（约 25 分钟有效），绝不触碰线上生产版本与云函数。
