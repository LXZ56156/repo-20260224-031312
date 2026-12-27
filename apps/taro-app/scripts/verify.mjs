import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(APP_ROOT, '.visual-qa');
const args = process.argv.slice(2);
const urlIdx = args.indexOf('--url');
const urlArgs = urlIdx >= 0 && args[urlIdx + 1] ? ['--url', args[urlIdx + 1]] : [];
const hasExternalUrl = urlArgs.length > 0;
const skipBuild = args.includes('--skip-build');
const shouldBuild = !hasExternalUrl && !skipBuild;
const totalGates = shouldBuild ? 7 : 5;

const isWin = process.platform === 'win32';
const pnpmCmd = isWin ? 'pnpm.cmd' : 'pnpm';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const hasPnpm = spawnSync(pnpmCmd, ['--version'], { stdio: 'ignore', shell: isWin }).status === 0;
const pkgCmd = hasPnpm ? pnpmCmd : npmCmd;
const runScriptArgs = (script) => (hasPnpm ? [script] : ['run', script]);

function stripAnsi(str) {
  return String(str || '').replace(/\x1B\[[0-9;]*m/g, '');
}

function run(label, cmd, cmdArgs, { capture = false } = {}) {
  console.log(`\n=== [VERIFY] ${label} ===`);
  if (!capture) {
    const res = spawnSync(cmd, cmdArgs, {
      cwd: APP_ROOT,
      stdio: 'inherit',
      shell: isWin
    });
    return { ok: res.status === 0, output: '' };
  }
  const res = spawnSync(cmd, cmdArgs, {
    cwd: APP_ROOT,
    stdio: ['inherit', 'pipe', 'pipe'],
    encoding: 'utf8',
    shell: isWin
  });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  return {
    ok: res.status === 0,
    output: stripAnsi(`${res.stdout || ''}\n${res.stderr || ''}`)
  };
}

function parseVitestLabel(output, ok) {
  const matches = [...output.matchAll(/^\s*Tests\s+(.+)$/gm)];
  const lastLine = matches.length > 0 ? matches[matches.length - 1][1] : '';
  const passed = lastLine.match(/(\d+)\s+passed/)?.[1];
  const total = lastLine.match(/\((\d+)\)/)?.[1];
  if (passed && total) return `${passed}/${total} 通过`;
  if (passed) return `${passed} 通过`;
  return ok ? '通过' : 'FAILED';
}

function parseE2eLabel(output, ok) {
  const allMatch = output.match(/ALL\s+(\d+)\s+E2E\s+SMOKE\s+STEPS\s+PASSED/i);
  if (allMatch) return `${allMatch[1]}/${allMatch[1]} 通过`;
  const passCount = (output.match(/^PASS\s+\[/gm) || []).length;
  if (passCount > 0) return ok ? `${passCount}/${passCount} 通过` : `${passCount} 通过`;
  return ok ? '通过' : 'FAILED';
}

const summary = {
  arch: false,
  typecheck: false,
  unit: false,
  unitLabel: '未运行',
  buildH5: !shouldBuild,
  buildWeapp: !shouldBuild,
  e2e: false,
  e2eLabel: '未运行',
  visual: false
};

let gate = 0;
const nextGate = (name) => `${++gate}/${totalGates} ${name}`;

summary.arch = run(nextGate('Architecture Guard'), 'node', ['scripts/arch-check.mjs']).ok;
if (!summary.arch) process.exit(1);

summary.typecheck = run(nextGate('TypeScript Check'), pkgCmd, runScriptArgs('typecheck')).ok;
if (!summary.typecheck) process.exit(1);

const unitRes = run(nextGate('Vitest Unit & Stress Tests'), pkgCmd, runScriptArgs('test'), { capture: true });
summary.unit = unitRes.ok;
summary.unitLabel = parseVitestLabel(unitRes.output, unitRes.ok);
if (!summary.unit) process.exit(1);

if (shouldBuild) {
  summary.buildH5 = run(nextGate('Build H5 Bundle'), pkgCmd, runScriptArgs('build:h5')).ok;
  if (!summary.buildH5) process.exit(1);

  summary.buildWeapp = run(nextGate('Build WeApp Bundle'), pkgCmd, runScriptArgs('build:weapp')).ok;
  if (!summary.buildWeapp) process.exit(1);
}

const e2eRes = run(nextGate('Playwright E2E Smoke'), 'node', ['scripts/e2e-smoke.mjs', ...urlArgs], { capture: true });
summary.e2e = e2eRes.ok;
summary.e2eLabel = parseE2eLabel(e2eRes.output, e2eRes.ok);
if (!summary.e2e) process.exit(1);

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'verify-summary.json'), JSON.stringify(summary, null, 2));

summary.visual = run(nextGate('Visual & DOM Geometry Audit + Review Board'), 'node', ['scripts/visual-audit.mjs', ...urlArgs]).ok;
fs.writeFileSync(path.join(OUT_DIR, 'verify-summary.json'), JSON.stringify(summary, null, 2));

if (!summary.visual) process.exit(1);
console.log(`\nALL ${totalGates} VERIFY GATES PASSED. Review Board ready at .visual-qa/review-board.html`);
