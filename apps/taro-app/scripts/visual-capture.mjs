import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');
const DIST_H5 = path.join(APP_ROOT, 'dist', 'h5');
const OUT_DIR = path.join(APP_ROOT, '.visual-qa');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8'
};

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No local Edge or Chrome executable found.');
}

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let filePath = path.join(rootDir, cleanUrl === '/' ? 'index.html' : cleanUrl);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

const ROUTES = [
  { name: 'home-375', hash: '#/pages/home/index', width: 375, height: 812 },
  { name: 'home-large-375', hash: '#/pages/home/index', width: 375, height: 812, clickText: '24人大局' },
  { name: 'home-empty-375', hash: '#/pages/home/index', width: 375, height: 812, clickText: '空态' },
  { name: 'launch-375', hash: '#/pages/launch/index', width: 375, height: 812 },
  { name: 'lobby-import-375', hash: '#/pages/lobby/index', width: 375, height: 812 },
  { name: 'match-score-375', hash: '#/pages/match/index', width: 375, height: 812 },
  { name: 'match-standings-375', hash: '#/pages/match/index', width: 375, height: 812, clickText: '实时战绩榜' },
  { name: 'aa-calc-375', hash: '#/pages/aa-calc/index', width: 375, height: 812 },
  { name: 'water-375', hash: '#/pages/water/index', width: 375, height: 812 },
  { name: 'stats-375', hash: '#/pages/stats/index', width: 375, height: 812 },
  { name: 'history-detail-375', hash: '#/pages/history-detail/index?id=mock_sun_03', width: 375, height: 812 },
  {
    name: 'lobby-squad-375',
    hash: '#/pages/launch/index',
    width: 375,
    height: 812,
    clickText: '发起并导名单',
    clickIndex: 2
  },
  { name: 'home-390', hash: '#/pages/home/index', width: 390, height: 844 }
];

async function main() {
  if (!fs.existsSync(path.join(DIST_H5, 'index.html'))) {
    throw new Error(`Missing ${DIST_H5}/index.html — run "pnpm build:h5" first.`);
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const executablePath = findBrowserExecutable();
  const { server, url } = await startStaticServer(DIST_H5);
  const browser = await chromium.launch({ executablePath, headless: true });

  const consoleErrors = [];
  try {
    for (const r of ROUTES) {
      const ctx = await browser.newContext({
        viewport: { width: r.width, height: r.height },
        deviceScaleFactor: 2
      });
      const page = await ctx.newPage();
      page.on('pageerror', (err) => consoleErrors.push(`${r.name}: ${err.message}`));
      await page.goto(`${url}/${r.hash}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(450);
      if (r.clickText) {
        await page.getByText(r.clickText, { exact: true }).nth(r.clickIndex ?? 0).click();
        await page.waitForTimeout(450);
      }
      const outPath = path.join(OUT_DIR, `${r.name}.png`);
      await page.screenshot({ path: outPath, fullPage: true });
      console.log(`Captured ${outPath}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  if (consoleErrors.length > 0) {
    console.error('Page errors detected:\n' + consoleErrors.join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
