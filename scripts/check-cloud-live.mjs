#!/usr/bin/env node
/**
 * 生产云函数全量健康巡检与真实 Smoke Test（纯只读、零写入生产数据）
 *
 * 用法：
 *   npm run check:cloud:live
 *   node scripts/check-cloud-live.mjs --only submitScore,scoreLock
 *   node scripts/check-cloud-live.mjs --skip-invoke --log-window 10m
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const smoke = require(path.join(__dirname, 'cloud-runtime-smoke.js'));

function parseArgs(argv) {
  const args = {
    envId: '',
    only: null,
    skipInvoke: false,
    skipLogs: false,
    logWindow: '10m',
    concurrency: 4
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--env' && argv[i + 1]) args.envId = argv[++i];
    else if (token === '--only' && argv[i + 1]) {
      args.only = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    } else if (token === '--skip-invoke') args.skipInvoke = true;
    else if (token === '--skip-logs') args.skipLogs = true;
    else if (token === '--log-window' && argv[i + 1]) args.logWindow = argv[++i];
    else if (token === '--concurrency' && argv[i + 1]) {
      args.concurrency = Math.max(1, Math.min(8, Number(argv[++i]) || 4));
    }
  }
  return args;
}

function resolveTcbRunner() {
  if (process.platform === 'win32' && process.env.APPDATA) {
    const directJs = path.join(process.env.APPDATA, 'npm', 'node_modules', '@cloudbase', 'cli', 'bin', 'tcb');
    if (fs.existsSync(directJs)) {
      return { cmd: process.execPath, prefix: [directJs] };
    }
  }
  return { cmd: process.platform === 'win32' ? 'tcb.cmd' : 'tcb', prefix: [] };
}

async function runTcb(tcbArgs, timeoutMs = 30000) {
  const runner = resolveTcbRunner();
  const { stdout } = await execFileAsync(runner.cmd, [...runner.prefix, ...tcbArgs], {
    cwd: REPO_ROOT,
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024
  });
  return stdout;
}

function parseJsonLoose(raw) {
  const text = String(raw || '');
  const idx = text.indexOf('{');
  if (idx < 0) throw new Error('CLI output missing JSON payload');
  return JSON.parse(text.slice(idx));
}

async function checkFunctionList(envId, expectedNames) {
  const out = await runTcb(['fn', 'list', '-e', envId, '--limit', '100', '--json']);
  const payload = parseJsonLoose(out);
  const rows = Array.isArray(payload?.data?.Functions)
    ? payload.data.Functions
    : Array.isArray(payload?.data)
      ? payload.data
      : [];
  const byName = new Map(rows.map((item) => [item.FunctionName || item.name, item]));

  const missing = [];
  const legacyRuntime = [];
  const unhealthy = [];

  for (const name of expectedNames) {
    const fn = byName.get(name);
    if (!fn) {
      missing.push(name);
      continue;
    }
    const runtime = String(fn.Runtime || fn.runtime || '').trim();
    const status = String(fn.Status || fn.status || '').trim();
    if (/^Nodejs16(?:\.|$)/i.test(runtime)) {
      legacyRuntime.push(`${name}(${runtime})`);
    }
    const healthyStatuses = new Set(['Active', 'Deployment completed', '部署完成']);
    if (status && !healthyStatuses.has(status)) {
      unhealthy.push(`${name}(${status})`);
    }
  }

  return { missing, legacyRuntime, unhealthy, totalFound: rows.length };
}

async function runSmokeBatch(envId, names, concurrency) {
  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < names.length) {
      const idx = cursor++;
      const name = names[idx];
      const entry = smoke.manifest[name];
      if (!entry) {
        results[idx] = { ok: false, name, reason: 'missing smoke manifest entry' };
        continue;
      }
      const payload = JSON.stringify(entry.payload);
      try {
        const out = await runTcb(['fn', 'invoke', name, '-e', envId, '--params', payload, '--json']);
        const verdict = smoke.validateInvokeResult(name, out, 0);
        const parsed = parseJsonLoose(out);
        const dur = parsed?.data?.Duration;
        results[idx] = { ...verdict, durationMs: dur };
      } catch (err) {
        results[idx] = { ok: false, name, reason: String(err?.message || err).slice(0, 180) };
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, names.length) }, () => worker()));
  return results;
}

async function checkRecentPlatformErrors(envId, timeRange) {
  const query = "function_name:* AND (status_code:443 OR status_code:433) | select function_name,status_code,count(distinct request_id) as cnt where src='system' AND retry_num=0 group by function_name,status_code limit 50";
  const out = await runTcb(['logs', 'search', '-e', envId, '-t', timeRange, '-q', query, '--json']);
  const payload = parseJsonLoose(out);
  const records = Array.isArray(payload?.data?.analysisRecords) ? payload.data.analysisRecords : [];
  return records.filter((row) => Number(row.cnt || 0) > 0);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'cloudbaserc.json'), 'utf8'));
  const envId = args.envId || config.envId;
  if (!envId) {
    console.error('[check-cloud-live] 缺少 envId');
    process.exit(1);
  }

  const allNames = (config.functions || []).map((f) => (typeof f === 'string' ? f : f.name)).filter(Boolean);
  const targetNames = args.only ? args.only : allNames;
  let failed = false;

  console.log(`[check-cloud-live] env=${envId}, targets=${targetNames.length}/${allNames.length}`);

  // 1. 运行时与状态核查
  const listCheck = await checkFunctionList(envId, targetNames);
  if (listCheck.missing.length || listCheck.legacyRuntime.length || listCheck.unhealthy.length) {
    failed = true;
    if (listCheck.missing.length) console.error(`[FAIL] 缺失云函数: ${listCheck.missing.join(', ')}`);
    if (listCheck.legacyRuntime.length) console.error(`[FAIL] 禁止的 Nodejs16 运行时: ${listCheck.legacyRuntime.join(', ')}`);
    if (listCheck.unhealthy.length) console.error(`[FAIL] 非 Active 状态: ${listCheck.unhealthy.join(', ')}`);
  } else {
    console.log(`[PASS] 运行时与状态核查: ${targetNames.length}/${targetNames.length} Active，0 个 Nodejs16`);
  }

  // 2. 真实云端只读 Smoke Test
  if (!args.skipInvoke) {
    const smokeResults = await runSmokeBatch(envId, targetNames, args.concurrency);
    let passCount = 0;
    for (const item of smokeResults) {
      if (item.ok) {
        passCount++;
        const durText = Number.isFinite(item.durationMs) ? ` (${item.durationMs}ms)` : '';
        console.log(`  PASS ${item.name.padEnd(22)} -> ${item.evidence}${durText}`);
      } else {
        failed = true;
        console.error(`  FAIL ${item.name.padEnd(22)} -> ${item.reason}`);
      }
    }
    console.log(`[${passCount === targetNames.length ? 'PASS' : 'FAIL'}] 真实云端 Smoke Test: ${passCount}/${targetNames.length}`);
  }

  // 3. 近窗口 CLS 443/433 平台异常扫雷
  if (!args.skipLogs) {
    const anomalies = await checkRecentPlatformErrors(envId, args.logWindow);
    if (anomalies.length > 0) {
      failed = true;
      console.error(`[FAIL] 近 ${args.logWindow} 发现云函数平台异常 (443/433):`);
      for (const row of anomalies) {
        console.error(`  - ${row.function_name}: status=${row.status_code}, count=${row.cnt}`);
      }
    } else {
      console.log(`[PASS] CLS 异常扫雷 (近 ${args.logWindow}): 0 个 443/433 平台异常`);
    }
  }

  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error('[check-cloud-live] 执行失败:', err?.message || err);
  process.exit(1);
});
