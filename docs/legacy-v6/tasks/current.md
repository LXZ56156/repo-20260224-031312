# 当前状态

状态：现行（2026-12-14 更新）。当前活跃开发在 **`v7/taro4`** 分支（工作树 `D:\projects\badminton-miniapp\worktrees\v7-taro4`），**Milestone 1–5 已全部完成并推送至 `origin/v7/taro4`（`bf4739c`）**，当前阶段性暂停，等待用户后续视觉验收与继续指令。

## 分支与线上基线

- `main`（`origin/main`）：严格保持线上生产版本 `702625a`（`6.1.2-702625a`，2026-09-14 发布），未作任何改动。
- `dev/v6.2-next`（`origin/dev/v6.2-next`）：原生小程序开发分支（`91facb7`）。
- `v7/taro4`（`origin/v7/taro4`）：Taro 4 + React + TypeScript + Vite + Tailwind CSS 双端重构分支（`apps/taro-app/`，复用根目录 `cloudfunctions/`）。

## 当前进展与交接入口

- **v7 Taro 4 重构详细进度、验证结果与下一步（Milestone 6）**：见 [v7 Taro 4 重构进度与交接](v7-taro4-rewrite-handoff.md)。
- **Taro 4 子工程开发与命令指南**：见 [`apps/taro-app/README.md`](../../apps/taro-app/README.md)。
- **历史原生小程序待修清单与 2026-10 工具链复核记录**：保留于 [待修与未验摘要](paused-plan-status.md)，不随 v7 阶段覆盖。

## 严格边界

- 未经用户当轮明确授权，绝不执行真机预览码上传（`preview-ci.mjs --confirm-preview`）、小程序提审/发布、云函数部署或生产 CloudBase 写入。
