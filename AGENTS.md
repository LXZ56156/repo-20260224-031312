# 羽球轮转助手 v7 协作宪法（唯一权威规则）

本项目当前主攻 **v7 双端架构**（`apps/taro-app/`：Taro 4 + React 18 + TypeScript + Vite 4 + Tailwind CSS + `weapp-tailwindcss`，复用根目录既有 `cloudfunctions/`）。

## 1. 分支与工作区红线
- `main`（`origin/main`）：严格锁定线上生产版本 `702625a`（`6.1.2-702625a`），**禁止直接改动**。
- `dev/v6.2-next`：历史原生小程序分支，不主动开发。
- `v7/taro4`（工作树 `D:\projects\badminton-miniapp\worktrees\v7-taro4`）：唯一活跃开发分支。

## 2. 会话启动（30 秒按需读取）
1. 只读本文件与 [`docs/STATUS.md`](docs/STATUS.md)，核对 `branch / HEAD / git status`。
2. 仅按任务读取对应单一权威文档，禁止全文加载 `docs/legacy-v6/` 历史归档：
   - 视觉与组件改动 → [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)
   - 业务逻辑与云契约 → [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
   - 验证与交付验收 → [`docs/ACCEPTANCE_PLAYBOOK.md`](docs/ACCEPTANCE_PLAYBOOK.md)

## 3. 工程与架构铁律
- **零耦合纯逻辑层**：`apps/taro-app/src/core/*` 与 `src/store/*` **严禁引入 `@tarojs/taro`**，确保 Vitest 零 mock 毫秒级运行。
- **性能隔离**：现场高频录分卡片必须包裹 `<CustomWrapper>`，防止小程序端 `+1/-1` 触发整页 `setData`。
- **原语优先**：新页面/改版必须优先复用 `src/components/ui/*` 与设计 Token，禁止散写魔法色值；数字/比分/金额统一开启 `tabular-nums`。
- **不言自明原则（强制）**：所有功能必须不言自明，严禁堆砌解释性废话、功能说明书或营销口号（包括顶栏副标题、卡片长段介绍、冗余角标）。用清晰的 Apple HIG 视觉层级、留白、图标/色阶、分段控件与即时反馈等**设计语言本身**引导用户操作。
- **云函数共享库与部署铁律**：修改 `cloudfunctions/` 公共逻辑必须改 `scripts/*-common.template.js` 并同步，禁止手改 `cloudfunctions/*/lib/*`；任何云函数部署后**必须**执行 `npm run check:cloud:live`（验证 26/26 `Active`、0 个 `Nodejs16`、全量真实只读 invoke 通过且近 10 分钟 0 个 `443/433` 平台异常）方可宣称部署完成。
- **错误展示**：面向用户只展示清晰简洁的中文业务提示，严禁暴露 SDK 堆栈或内部路径。

## 4. 高效开发与“零反复验收”闭环
- **日常视觉迭代用 Dev-Server**：调试阶段直接对运行中的 `pnpm dev:h5` 执行 `node scripts/visual-audit.mjs --url http://127.0.0.1:10086`（秒级反馈），里程碑封板前再执行完整 `pnpm build:h5 && pnpm build:weapp && pnpm verify`。
- **三层硬门禁**：每次交付前必须 100% 通过 `pnpm verify`（架构红线 + TypeScript + Vitest + Playwright E2E + DOM 几何体检 + 视觉基线 Diff）。
- **内部自修至 0 缺陷**：Agent 必须亲自多模态审阅本轮新图与 Diff，将溢出、触达不足、换行丑陋、对齐偏差全部在内部闭环修净，最后一次性生成 `.visual-qa/review-board.html` 一页式验收看板交付用户。

## 5. 授权与发布边界
- **持续授权**：开发/文档任务完成并通过 `pnpm verify` 后，自动审查 staged diff，使用 Conventional Commits 提交并推送至 `origin/v7/taro4`，汇报最新 commit SHA 与验证摘要。
- **严格禁止（必须当轮显式授权）**：真机预览码上传（`node scripts/preview-ci.mjs --confirm-preview`）、微信提审/发布、云函数部署、生产 CloudBase 写操作、以及修改 `main` 分支。
- 回复使用中文，结论先行，严格区分已通过、失败与未验证项。
