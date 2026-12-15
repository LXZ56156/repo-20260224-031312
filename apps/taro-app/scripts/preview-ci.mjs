#!/usr/bin/env node
/**
 * 羽球轮转助手 v7 (Taro 4) 按需真机预览码脚本（仅手动显式确认触发）
 *
 * 使用方式（需先 pnpm build:weapp）：
 *   node scripts/preview-ci.mjs --confirm-preview
 *
 * 安全护栏：
 * - 未传 --confirm-preview 参数时直接退出，防止被自动化流程误触发上传。
 * - 仅调用 miniprogram-ci preview 生成临时预览码，绝不发布线上版本或修改云函数。
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_ROOT, '../..');
const DIST_WEAPP = path.join(APP_ROOT, 'dist', 'weapp');
const QR_OUTPUT = path.join(APP_ROOT, '.visual-qa', 'preview-qr.jpg');

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function main() {
  if (!process.argv.includes('--confirm-preview')) {
    console.error(
      '[preview-ci] 安全拦截：此脚本会向微信服务器上传 v7 临时预览包。请显式传入 --confirm-preview 参数后再执行。'
    );
    process.exit(1);
  }

  loadDotEnv(path.join(REPO_ROOT, '.env.local'));
  loadDotEnv(path.join(APP_ROOT, '.env.local'));
  loadDotEnv(path.resolve(REPO_ROOT, '../../main/.env.local'));

  const appid = process.env.MP_APPID || process.env.WX_APPID;
  const privateKeyPath = process.env.MP_PRIVATE_KEY_PATH || process.env.WX_PRIVATE_KEY_PATH;
  const robot = Number(process.env.MP_ROBOT || 1);

  if (!appid || !privateKeyPath) {
    console.error(
      '[preview-ci] 缺少 WX_APPID/MP_APPID 或 WX_PRIVATE_KEY_PATH/MP_PRIVATE_KEY_PATH，请检查 .env.local 配置。'
    );
    process.exit(1);
  }

  if (!fs.existsSync(path.join(DIST_WEAPP, 'app.json'))) {
    console.error('[preview-ci] 未找到 dist/weapp/app.json，请先运行 pnpm build:weapp。');
    process.exit(1);
  }

  const require = createRequire(import.meta.url);
  let ci;
  const candidatePkgs = [
    null,
    path.join(REPO_ROOT, 'package.json'),
    path.resolve(REPO_ROOT, '../../main/package.json')
  ];
  for (const pkgPath of candidatePkgs) {
    try {
      ci = pkgPath ? createRequire(pkgPath)('miniprogram-ci') : require('miniprogram-ci');
      break;
    } catch {
      // try next candidate
    }
  }
  if (!ci) {
    console.error('[preview-ci] 未找到 miniprogram-ci 依赖，请先安装 miniprogram-ci。');
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(QR_OUTPUT), { recursive: true });

  const project = new ci.Project({
    appid,
    type: 'miniProgram',
    projectPath: DIST_WEAPP,
    privateKeyPath: path.resolve(REPO_ROOT, privateKeyPath),
    ignores: ['node_modules/**/*']
  });

  await ci.preview({
    project,
    desc: 'v7 Taro 4 真机视觉验收预览',
    robot,
    setting: {
      es6: false,
      minify: true
    },
    qrcodeFormat: 'image',
    qrcodeOutputDest: QR_OUTPUT,
    onProgressUpdate: (msg) => {
      if (msg && msg.status === 'done') {
        console.log(`[preview-ci] ${msg.message}`);
      }
    }
  });

  console.log(`[preview-ci] 预览码已生成：${QR_OUTPUT}`);
}

main().catch((err) => {
  console.error('[preview-ci] 执行失败：', err);
  process.exit(1);
});
