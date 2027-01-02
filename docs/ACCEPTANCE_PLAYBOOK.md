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
1. **第 1 层 · 机器硬门禁（`npm run verify` 7 步全量校验必须 0 错误退出）**
   - `arch:check`（Rules A–M）：0 `@tarojs/taro` 泄漏、0 `any`、0 生产 `console.log`、0 死路由、0 Rule F `<Text>` 违规、`es6:false/enhance:false`、0 `@media` 后置规则、0 `space-y-*`、0 `getSystemInfoSync`、全量注册页 100% 分享配置、0 `text-[9px]` 与废弃杂色（Rule L，error），并检查 `src/pages/` 裸 Hex 收敛至 `tokens.ts`（Rule M，warn）。
   - `typecheck` + `test`：TypeScript 0 报错 + Vitest 全量通过（19 文件 **115/115** 用例，含旧路由兜底、分享安全兜底、历史云文档归一化、轮空/满场/小队失衡/固搭奇数评估、8 人 2 场混双与超 7 轮寻优、整数权重分币守恒与免单排除、打水同名区分与有效笔数、宿敌/险胜/本人排除统计、接龙噪声过滤与括号感知切分、并列/空局战报模型、固搭互换、势头波峰与动态分制上限、24 人 4 场地压力与 v6 历史全量迁移测试）。
   - `build:h5` + `build:weapp`：双端生产构建串联执行，彻底杜绝拿过期产物跑出假绿（支持 `--skip-build` 跳过）。
   - `test:e2e`：Playwright **10 步**全链路交互（iPhone 16 `393×852`, DPR 3，含 3-Tab 保活切换与 `share-entry` 防 404），0 `pageerror` / `console.error`。
   - `visual:audit`（**iPhone 16 `393×852` DPR 3 基准 + iPhone 16 Pro Max `430×932` DPR 3 大屏**）：15 态 0px 横向溢出、0 胶囊遮挡、主 CTA `>= 44px` 并生成 `review-board.html`。
   - 根目录 `npm run check`：`water-v2-cloud-bootstrap` + `deprecated-wx-api`（含 `apps/taro-app/src`）+ 纯 Node `check-cloud-common.mjs`（234 个云函数共享库文件秒级字节校验）。
2. **第 2 层 · Agent 多模态闭环自审**
   - Agent 必须亲自打开本轮新图核查视觉层级、留白、对比度、换行与美观度；发现任何肉眼瑕疵直接就地修复并重跑 `pnpm verify`，绝不把半成品交给用户。
3. **第 3 层 · 面向用户的「一页式验收看板」**
   - `visual:audit` 自动输出单文件 HTML：**`apps/taro-app/.visual-qa/review-board.html`**。
   - 内含：顶部 6 项指标红绿灯、按用户旅程排列的 10 页高清画廊、**新旧滑动对比条（Before / After）**、像素 Diff 视图与点击放大镜。

## 3. 真机预览推送与微信开发者工具 CLI（仅在当轮显式授权后执行）
### 方式 A：微信开发者工具 CLI 直推 iOS 真机（推荐，无需扫码）
```powershell
npm run build:weapp
& "D:\Soft\微信web开发者工具\cli.bat" close --project "D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app"
& "D:\Soft\微信web开发者工具\cli.bat" cache --clean all --project "D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app"
& "D:\Soft\微信web开发者工具\cli.bat" auto-preview --project "D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app" --auto-preview-type mobile
```
- **必关窗口并清全量缓存（血泪铁律）**：大改版 `build:weapp` 后，仅执行 `cache --clean compile` 无法清除常驻 DevTools 窗口内存中的旧页面 JS 缓存，易与新版 `vendors.js` 发生 chunk 错配导致真机 React Error #130 卡死骨架屏；必须先 `cli.bat close` 再 `cache --clean all` 后推送！
- **编译器配置铁律**：`apps/taro-app/project.config.json` 必须保持 `"es6": false, "enhance": false`，严禁开启二次 ES5 转译（否则会破坏 Vite 产物中的块级 `const` 作用域，导致运行时 `Cannot read properties of undefined` 崩溃）。

### 方式 B：`miniprogram-ci` 生成二维码（离线/无开发者工具时使用）
```powershell
pnpm build:weapp
node scripts/preview-ci.mjs --confirm-preview
```
- 凭据与依赖自动查找顺序：worktree 根目录 `.env.local` → `apps/taro-app/.env.local` → 主仓 `main/.env.local`（兼容 `WX_APPID` / `MP_APPID` 与 `WX_PRIVATE_KEY_PATH` / `MP_PRIVATE_KEY_PATH`，`miniprogram-ci` 亦自动兜底从主仓加载）。
- 产物保存至 `.visual-qa/preview-qr.jpg`（约 25 分钟有效），绝不触碰线上生产版本与云函数。

## 4. 微信开发者工具原生真渲染巡检（只读零写入）
需要实测 WXML/WXSS 真机渲染与微信运行时零报错时，先清全量缓存再在**同一 shell 会话**内开启自动化端口并连接 `miniprogram-automator`（严格只读遍历，不向生产 CloudBase 写入测试数据）：
```powershell
& "D:\Soft\微信web开发者工具\cli.bat" close --project "D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app"
& "D:\Soft\微信web开发者工具\cli.bat" cache --clean all --project "D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app"
& "D:\Soft\微信web开发者工具\cli.bat" auto --project "D:\projects\badminton-miniapp\worktrees\v7-taro4\apps\taro-app" --auto-port 9420
# 同一会话内紧接着用 automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' }) 连接
```
- **Windows Node 20+ 连接要点**：避免直接调用 `automator.launch({ cliPath: '...cli.bat' })`（Node 20+ 禁止无 shell 直接 spawn `.bat`），应先运行 `cli.bat auto --auto-port 9420` 并在同一会话内以 `automator.connect` 重试连接；连上后须先轮询等待 `mp.currentPage()` 就绪再执行 `reLaunch`/截图，避免冷启动首屏未挂载报错。
- 验收标准：全站 10 页 + 3-Tab 保活切换 + 真实云端战报弹窗（15 态）真实截屏多模态复审 0 瑕疵，且 `exceptions=0, consoleErrors=0`。

## 5. 生产云函数部署验收与 5 分钟告警护栏
任何云函数变更部署至 `cloud1-1ghmqjyt6428702b` 后，**必须**执行纯只读全量烟测（零写入生产库，约 25s）：
```powershell
npm run check:cloud:live
```
- **三道硬门禁**：
  1. 26/26 云函数状态均为 `Active` 且 **0 个残留 `Nodejs16`**（`Nodejs16.13` 容器框架已不稳定，新/重建一律使用 `Nodejs20.19`）；
  2. 26/26 真实云端只读 invoke 校验全部通过（`scripts/cloud-runtime-smoke.js`）；
  3. 近 10 分钟 CLS 日志 0 个 `443/433` 平台崩溃或超时异常。
- **生产 CLS 5 分钟告警**：策略 `badminton-prod-cf-443-433-alarm`（`alarm-670b6ff2-1633-4663-9c08-bb8170802568`），通知渠道 `badminton-prod-alert-notice`（`notice-669f1ce4-b353-4df6-9e1d-5669cda398ec`，微信+邮件）。
