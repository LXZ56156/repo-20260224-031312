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

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function gotoHash(page, baseUrl, hash) {
  await page.goto('about:blank');
  await page.goto(`${baseUrl}/${hash}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
}

async function runStep(name, fn) {
  const t0 = Date.now();
  await fn();
  console.log(`PASS [${name}] (${Date.now() - t0}ms)`);
}

async function main() {
  const args = process.argv.slice(2);
  const urlIdx = args.indexOf('--url');
  const externalUrl = urlIdx >= 0 ? args[urlIdx + 1]?.replace(/\/+$/, '') : null;

  let server = null;
  let url = externalUrl;
  if (!url) {
    if (!fs.existsSync(path.join(DIST_H5, 'index.html'))) {
      throw new Error(`Missing ${DIST_H5}/index.html — run "pnpm build:h5" first or pass "--url".`);
    }
    const started = await startStaticServer(DIST_H5);
    server = started.server;
    url = started.url;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const executablePath = findBrowserExecutable();
  const browser = await chromium.launch({ executablePath, headless: true });

  const errors = [];
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 3
  });
  const page = await ctx.newPage();
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  try {
    await runStep('1. 首页多态切换与入口检查', async () => {
      await page.goto(`${url}/#/pages/home/index`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(350);
      assert(await page.getByText('当前焦点球局').isVisible(), 'Home hero card should be visible');

      const toggle = page.locator('[data-h5-scenario-toggle]');
      if ((await toggle.count()) > 0 && (await toggle.first().isVisible())) {
        await toggle.first().click();
        await page.waitForTimeout(150);
      }

      await page.getByText('24人大局', { exact: true }).click();
      await page.waitForTimeout(250);
      assert(await page.getByText('广佛羽球俱乐部').first().isVisible(), 'Large scenario should render');

      await page.getByText('空态', { exact: true }).click();
      await page.waitForTimeout(250);
      assert(await page.getByText('快速发起第一场球').isVisible(), 'Empty scenario should render');

      await page.getByText('常规', { exact: true }).click();
      await page.waitForTimeout(250);
      if ((await toggle.count()) > 0 && (await toggle.first().isVisible())) {
        await toggle.first().click();
        await page.waitForTimeout(150);
      }
      assert(await page.getByText('我的赛事', { exact: true }).isVisible(), 'My tournaments section should be visible');
      await page.getByText('按人数', { exact: true }).click();
      await page.waitForTimeout(150);
    });

    await runStep('2. 发起球局（快速打水顶部入口 + 15分制·多人轮转）', async () => {
      await gotoHash(page, url, '#/pages/launch/index');
      assert(await page.getByText('快速打水', { exact: true }).isVisible(), 'Quick water card should be visible at top of Launch');
      assert(await page.getByText('15分').isVisible(), '15-point option should be visible');
      await page.getByText('15分', { exact: true }).click();
      await page.waitForTimeout(150);
      await page.getByText('创建球局', { exact: true }).first().click();
      await page.waitForTimeout(400);
      assert(await page.getByText('生成排阵开赛').isVisible(), 'Should navigate to Lobby');
    });

    await runStep('3. 接龙示例导入、邀请口令、性别切换与开赛', async () => {
      const inviteBtn = page.getByText('邀请口令', { exact: true });
      assert(await inviteBtn.isVisible(), 'Invite code copy button should be visible in Lobby');
      await inviteBtn.click();
      await page.waitForTimeout(150);

      const sampleBtn = page.getByText('填示例', { exact: true });
      if (await sampleBtn.isVisible()) {
        await sampleBtn.click();
        await page.waitForTimeout(250);
        const confirmBtn = page.getByText(/确认导入/);
        if (await confirmBtn.isVisible()) {
          await confirmBtn.click();
          await page.waitForTimeout(250);
        }
      }
      // Toggle first visible gender badge
      const maleBadge = page.getByText('♂ 男').first();
      if (await maleBadge.isVisible()) {
        await maleBadge.click();
        await page.waitForTimeout(150);
      }
      await page.getByText('生成排阵开赛', { exact: true }).click();
      await page.waitForTimeout(450);
      assert(await page.getByText('实时战绩榜').isVisible(), 'Should navigate to Match page');
    });

    await runStep('4. 现场赛程定位、独立录分页（+1/换搭档）、筛选待录分、加赛一轮与战绩榜', async () => {
      const goScore = page.getByText(/去录分|继续录分/).first();
      assert(await goScore.isVisible(), 'Go-score button should be visible on schedule page');
      await goScore.click();
      await page.waitForTimeout(350);

      const plusOne = page.getByText('+1', { exact: true }).first();
      assert(await plusOne.isVisible(), '+1 score button should be visible on dedicated score page');
      await plusOne.click();
      await page.waitForTimeout(200);

      const swapBtn = page.getByText('换搭档', { exact: true }).first();
      assert(await swapBtn.isVisible(), 'Swap partners button should be visible on score page');
      await swapBtn.click();
      await page.waitForTimeout(200);

      await page.goBack();
      await page.waitForTimeout(350);

      const pendingPill = page.getByText(/^待录分 \(/).first();
      assert(await pendingPill.isVisible(), 'Pending filter pill should be visible');
      await pendingPill.click();
      await page.waitForTimeout(200);

      const extraRoundBtn = page.getByText('+ 加赛一轮', { exact: true });
      assert(await extraRoundBtn.isVisible(), 'Add extra round button should be visible');
      await extraRoundBtn.click();
      await page.waitForTimeout(250);

      await page.getByText('实时战绩榜', { exact: true }).click();
      await page.waitForTimeout(300);
      assert(await page.getByText('实时领奖台').isVisible(), 'Live podium should be visible');

      const copyBtn = page.getByText('复制战报发群', { exact: true });
      if (await copyBtn.isVisible()) {
        await copyBtn.click();
        await page.waitForTimeout(200);
      }
    });

    await runStep('5. 赛后费用 AA 计算页（含场租快填实时联动）', async () => {
      await gotoHash(page, url, '#/pages/aa-calc/index');
      assert(await page.getByText('费用 AA 计算').first().isVisible(), 'AA calc title visible');
      const preset240 = page.getByText('¥240', { exact: true });
      assert(await preset240.isVisible(), 'Court fee ¥240 preset should be visible');
      await preset240.click();
      await page.waitForTimeout(200);
      assert(await page.getByText('¥330.00').isVisible(), 'Total fee should live-update to ¥330.00');
      const copyBill = page.getByText(/复制/).first();
      if (await copyBill.isVisible()) {
        await copyBill.click();
        await page.waitForTimeout(150);
      }
    });

    await runStep('6. 快速打水页（1步快记与零和）', async () => {
      await gotoHash(page, url, '#/pages/water/index');
      assert(await page.getByText('快记一局').first().isVisible(), 'Water ledger quick-record card visible');
      const recordBtn = page.getByText(/记一笔/).first();
      assert(await recordBtn.isVisible(), 'Record water button should be visible');
      await recordBtn.click();
      await page.waitForTimeout(250);
      assert(await page.getByText('撤销', { exact: true }).isVisible(), 'Undo button should appear');
    });

    await runStep('7. 个人战绩页（名片编辑）与历史球局详情（含战报图与一键再来一局）', async () => {
      await gotoHash(page, url, '#/pages/stats/index');
      assert(await page.getByText('综合胜率').isVisible(), 'Stats hero card visible');
      assert(await page.getByText('黄金搭档', { exact: true }).isVisible(), 'Partner synergy card visible');

      await page.getByText('名片', { exact: true }).click();
      await page.waitForTimeout(200);
      assert(await page.getByText('我的球友名片', { exact: true }).isVisible(), 'Profile editor should open');
      await page.getByText('收起', { exact: true }).click();
      await page.waitForTimeout(150);

      await page.getByText('近 30 天', { exact: true }).click();
      await page.waitForTimeout(200);
      await page.getByText('全部历史', { exact: true }).click();
      await page.waitForTimeout(200);

      await page.getByText('周日午后').first().click();
      await page.waitForTimeout(400);
      assert(await page.getByText('完赛领奖台').isVisible(), 'History detail podium visible');

      await page.getByText('生成战报图', { exact: true }).click();
      await page.waitForTimeout(300);
      assert(await page.getByText('高清战报长图预览', { exact: true }).isVisible(), 'Poster modal should open');
      // Close modal via top-right close button or backdrop
      await page.keyboard.press('Escape').catch(() => {});
      const modalBackdrop = page.locator('.fixed.inset-0').first();
      if (await modalBackdrop.isVisible()) {
        await modalBackdrop.click({ position: { x: 10, y: 10 } });
      }
      await page.waitForTimeout(150);

      await page.getByText('一键再来一局', { exact: true }).click();
      await page.waitForTimeout(400);
      assert(await page.getByText('生成排阵开赛').isVisible(), 'Rematch should land in Lobby');
    });

    await runStep('8. 首页分享参数直达受邀确认与入局流验证', async () => {
      await gotoHash(page, url, '#/pages/home/index?shareCode=mock_sat_01');
      await page.waitForTimeout(550);
      const confirmJoinBtn = page.getByText('确认加入', { exact: true }).first();
      if (await confirmJoinBtn.isVisible()) {
        await confirmJoinBtn.click();
        await page.waitForTimeout(450);
      }
      assert(
        await page.getByText(/生成排阵开赛|返回赛程/).first().isVisible(),
        'Joining via shareCode param should land in Lobby'
      );
    });

    await runStep('9. 3-Tab 保活壳切换流（首页 -> 发起 -> 我的 -> 首页）', async () => {
      const errBefore = errors.length;
      await gotoHash(page, url, '#/pages/home/index');
      assert(await page.locator('.liquid-dock').last().isVisible(), 'FloatingTabBar dock should be visible on Home');
      assert(await page.getByText('当前焦点球局').last().isVisible(), 'Home view should be visible initially');

      await page.locator('.liquid-dock-item').filter({ hasText: '发起' }).last().click();
      await page.waitForTimeout(300);
      assert(await page.getByText('快速打水', { exact: true }).last().isVisible(), 'Launch view should be visible after switching tab');

      await page.locator('.liquid-dock-item').filter({ hasText: '我的' }).last().click();
      await page.waitForTimeout(300);
      assert(await page.getByText('综合胜率').last().isVisible(), 'Stats view should be visible after switching tab');

      await page.locator('.liquid-dock-item').filter({ hasText: '首页' }).last().click();
      await page.waitForTimeout(300);
      assert(await page.getByText('当前焦点球局').last().isVisible(), 'Home view should be visible after switching back');
      assert(errors.length === errBefore, `Unexpected console/page errors during 3-Tab switching: ${errors.slice(errBefore).join('; ')}`);
    });

    await runStep('10. 旧路由落地防 404（share-entry 直达渲染校验）', async () => {
      const errBefore = errors.length;
      await gotoHash(page, url, '#/pages/share-entry/index?tournamentId=mock_sat_01');
      await page.waitForTimeout(500);
      const bodyText = await page.evaluate(() => (document.body?.innerText || '').trim());
      assert(bodyText.length > 10, 'share-entry page should render non-empty content (no white screen)');
      assert(!/\b404\b|Not Found|页面不存在/i.test(bodyText), `share-entry rendered 404 fallback: ${bodyText.slice(0, 120)}`);
      assert(errors.length === errBefore, `Unexpected runtime errors on share-entry: ${errors.slice(errBefore).join('; ')}`);
    });

    assert(errors.length === 0, `Runtime errors detected:\n${errors.join('\n')}`);
    console.log('\nALL 10 E2E SMOKE STEPS PASSED WITH 0 ERRORS.');
  } catch (err) {
    const failPath = path.join(OUT_DIR, 'e2e-failure.png');
    await page.screenshot({ path: failPath, fullPage: true }).catch(() => {});
    console.error(`E2E FAILED — screenshot saved to ${failPath}`);
    console.error(err);
    process.exitCode = 1;
  } finally {
    await ctx.close();
    await browser.close();
    if (server) server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
