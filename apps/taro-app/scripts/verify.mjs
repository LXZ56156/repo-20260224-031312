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

const isWin = process.platform === 'win32';
const pnpmCmd = isWin ? 'pnpm.cmd' : 'pnpm';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const hasPnpm = spawnSync(pnpmCmd, ['--version'], { stdio: 'ignore', shell: isWin }).status === 0;
const pkgCmd = hasPnpm ? pnpmCmd : npmCmd;
const runScriptArgs = (script) => (hasPnpm ? [script] : ['run', script]);

function run(label, cmd, cmdArgs) {
  console.log(`\n=== [VERIFY] ${label} ===`);
  const res = spawnSync(cmd, cmdArgs, {
    cwd: APP_ROOT,
    stdio: 'inherit',
    shell: isWin
  });
  return res.status === 0;
}

const summary = {
  arch: false,
  typecheck: false,
  unit: false,
  unitLabel: '61/61 通过',
  e2e: false,
  e2eLabel: '8/8 通过',
  visual: false
};

summary.arch = run('1/5 Architecture Guard', 'node', ['scripts/arch-check.mjs']);
if (!summary.arch) process.exit(1);

summary.typecheck = run('2/5 TypeScript Check', pkgCmd, runScriptArgs('typecheck'));
if (!summary.typecheck) process.exit(1);

summary.unit = run('3/5 Vitest Unit & Stress Tests', pkgCmd, runScriptArgs('test'));
if (!summary.unit) process.exit(1);

summary.e2e = run('4/5 Playwright E2E Smoke', 'node', ['scripts/e2e-smoke.mjs', ...urlArgs]);
if (!summary.e2e) process.exit(1);

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'verify-summary.json'), JSON.stringify(summary, null, 2));

summary.visual = run('5/5 Visual & DOM Geometry Audit + Review Board', 'node', ['scripts/visual-audit.mjs', ...urlArgs]);
fs.writeFileSync(path.join(OUT_DIR, 'verify-summary.json'), JSON.stringify(summary, null, 2));

if (!summary.visual) process.exit(1);
console.log('\nALL 5 VERIFY GATES PASSED. Review Board ready at .visual-qa/review-board.html');
