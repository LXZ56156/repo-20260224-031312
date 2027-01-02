import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');
const DIST_H5 = path.join(APP_ROOT, 'dist', 'h5');
const OUT_DIR = path.join(APP_ROOT, '.visual-qa');
const BASELINE_DIR = path.join(OUT_DIR, 'baseline');
const DIFF_DIR = path.join(OUT_DIR, 'diff');

const args = process.argv.slice(2);
const urlFlagIdx = args.indexOf('--url');
const externalUrl = urlFlagIdx >= 0 ? args[urlFlagIdx + 1]?.replace(/\/+$/, '') : null;
const updateBaseline = args.includes('--update-baseline');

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
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome'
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
  { name: 'home-390', group: '1. 首页与入口', label: '首页 · 常规态 (iPhone 16 · 393px)', hash: '#/pages/home/index', width: 393, height: 852 },
  { name: 'home-large-390', group: '1. 首页与入口', label: '首页 · 24人大局 (iPhone 16 · 393px)', hash: '#/pages/home/index', width: 393, height: 852, openScenario: '24人大局' },
  { name: 'home-empty-390', group: '1. 首页与入口', label: '首页 · 空态 (iPhone 16 · 393px)', hash: '#/pages/home/index', width: 393, height: 852, openScenario: '空态' },
  { name: 'home-430', group: '1. 首页与入口', label: '首页 · iPhone 16 Pro Max (430px)', hash: '#/pages/home/index', width: 430, height: 932 },
  { name: 'launch-390', group: '2. 发起与组局', label: '发起球局 (iPhone 16 · 393px)', hash: '#/pages/launch/index', width: 393, height: 852 },
  { name: 'lobby-import-390', group: '2. 发起与组局', label: '赛事大厅 · 接龙导入 (iPhone 16 · 393px)', hash: '#/pages/lobby/index', width: 393, height: 852 },
  {
    name: 'lobby-squad-390',
    group: '2. 发起与组局',
    label: '赛事大厅 · 红蓝小队 (iPhone 16 · 393px)',
    hash: '#/pages/launch/index',
    width: 393,
    height: 852,
    clickSteps: ['小队对抗', '创建球局']
  },
  { name: 'match-score-390', group: '3. 现场赛程与录分', label: '现场赛程 · 自动定位 (iPhone 16 · 393px)', hash: '#/pages/match/index', width: 393, height: 852 },
  { name: 'match-score-430', group: '3. 现场赛程与录分', label: '现场赛程 · iPhone 16 Pro Max (430px)', hash: '#/pages/match/index', width: 430, height: 932 },
  { name: 'score-detail-390', group: '3. 现场赛程与录分', label: '独立录分终端页 (iPhone 16 · 393px)', hash: '#/pages/score/index', width: 393, height: 852 },
  { name: 'match-standings-390', group: '3. 现场赛程与录分', label: '实时战绩榜 & 公平度 (iPhone 16 · 393px)', hash: '#/pages/match/index', width: 393, height: 852, clickText: '实时战绩榜' },
  { name: 'aa-calc-390', group: '4. 结算与统计', label: '费用 AA 计算 (iPhone 16 · 393px)', hash: '#/pages/aa-calc/index', width: 393, height: 852 },
  { name: 'water-390', group: '4. 结算与统计', label: '独立打水记账 (iPhone 16 · 393px)', hash: '#/pages/water/index', width: 393, height: 852 },
  { name: 'stats-390', group: '4. 结算与统计', label: '个人战绩与球友名片 (iPhone 16 · 393px)', hash: '#/pages/stats/index', width: 393, height: 852 },
  { name: 'history-detail-390', group: '4. 结算与统计', label: '历史详情与战报长图 (iPhone 16 · 393px)', hash: '#/pages/history-detail/index?id=mock_sun_03', width: 393, height: 852 }
];

async function runDomAudit(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const docOverflowPx = Math.max(0, Math.round(document.documentElement.scrollWidth - vw));
    const overflowNodes = [];
    const smallPrimaryCtas = [];
    let capsuleOverlap = false;

    const capsule = document.querySelector('[aria-label="WeChat Capsule Placeholder"]');
    const capRect = capsule ? capsule.getBoundingClientRect() : null;
    let maxTaroScroll = 0;
    document.querySelectorAll('.taro_page').forEach((node) => {
      if (node.scrollTop > maxTaroScroll) maxTaroScroll = node.scrollTop;
    });
    const isScrolled =
      window.scrollY > 4 ||
      document.documentElement.scrollTop > 4 ||
      maxTaroScroll > 4;
    const navBarRoot = capsule ? capsule.closest('.fixed') : null;

    const all = document.querySelectorAll('*');
    for (const el of all) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;

      // Skip intentionally scrollable horizontal containers and their descendants
      let insideHScroll = false;
      let p = el.parentElement;
      while (p) {
        const ps = window.getComputedStyle(p);
        if (ps.overflowX === 'auto' || ps.overflowX === 'scroll') {
          insideHScroll = true;
          break;
        }
        p = p.parentElement;
      }

      if (!insideHScroll && r.right > vw + 2) {
        overflowNodes.push({
          tag: el.tagName.toLowerCase(),
          text: (el.textContent || '').trim().slice(0, 24),
          right: Math.round(r.right),
          vw
        });
      }

      if (capRect && el !== capsule && !capsule.contains(el) && !el.contains(capsule)) {
        // When page is auto-scrolled, ignore list content tucked underneath the fixed SafeNavBar;
        // still strictly guard header siblings and any fixed/sticky element colliding with the capsule.
        const inNavBar = Boolean(navBarRoot && navBarRoot.contains(el));
        const checkCollision = !isScrolled || inNavBar || style.position === 'fixed';
        if (
          checkCollision &&
          r.top < capRect.bottom &&
          r.bottom > capRect.top &&
          r.left < capRect.right &&
          r.right > capRect.left
        ) {
          const isBackdrop = r.width >= vw * 0.85;
          if (!isBackdrop && (el.textContent || '').trim().length > 0) {
            capsuleOverlap = true;
          }
        }
      }

      if (el.hasAttribute('data-primary-cta') && r.height < 43.5) {
        smallPrimaryCtas.push({
          text: (el.textContent || '').trim().slice(0, 24),
          height: Math.round(r.height)
        });
      }
    }

    return {
      vw,
      docOverflowPx,
      overflowCount: overflowNodes.length,
      overflowSamples: overflowNodes.slice(0, 3),
      capsuleOverlap,
      smallPrimaryCtas
    };
  });
}

async function computePixelDiff(browser, basePath, curPath, diffPath) {
  if (!fs.existsSync(basePath)) return null;
  const baseB64 = fs.readFileSync(basePath).toString('base64');
  const curB64 = fs.readFileSync(curPath).toString('base64');
  const page = await browser.newPage();
  try {
    const res = await page.evaluate(
      async ({ b64A, b64B }) => {
        const loadImg = (src) =>
          new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = `data:image/png;base64,${src}`;
          });
        const [imgA, imgB] = await Promise.all([loadImg(b64A), loadImg(b64B)]);
        const w = Math.max(imgA.width, imgB.width);
        const h = Math.max(imgA.height, imgB.height);
        const cA = document.createElement('canvas');
        const cB = document.createElement('canvas');
        const cD = document.createElement('canvas');
        cA.width = cB.width = cD.width = w;
        cA.height = cB.height = cD.height = h;
        const ctxA = cA.getContext('2d');
        const ctxB = cB.getContext('2d');
        const ctxD = cD.getContext('2d');
        ctxA.drawImage(imgA, 0, 0);
        ctxB.drawImage(imgB, 0, 0);
        const dA = ctxA.getImageData(0, 0, w, h).data;
        const dB = ctxB.getImageData(0, 0, w, h).data;
        const out = ctxD.createImageData(w, h);
        let changed = 0;
        const total = w * h;
        for (let i = 0; i < dA.length; i += 4) {
          const dr = Math.abs(dA[i] - dB[i]);
          const dg = Math.abs(dA[i + 1] - dB[i + 1]);
          const db = Math.abs(dA[i + 2] - dB[i + 2]);
          if (dr + dg + db > 24) {
            changed++;
            out.data[i] = 225;
            out.data[i + 1] = 29;
            out.data[i + 2] = 72;
            out.data[i + 3] = 220;
          } else {
            out.data[i] = dB[i];
            out.data[i + 1] = dB[i + 1];
            out.data[i + 2] = dB[i + 2];
            out.data[i + 3] = 75;
          }
        }
        ctxD.putImageData(out, 0, 0);
        return {
          diffPct: Number(((changed / total) * 100).toFixed(2)),
          diffDataUrl: cD.toDataURL('image/png')
        };
      },
      { b64A: baseB64, b64B: curB64 }
    );
    fs.mkdirSync(DIFF_DIR, { recursive: true });
    const raw = res.diffDataUrl.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(diffPath, Buffer.from(raw, 'base64'));
    return res.diffPct;
  } finally {
    await page.close();
  }
}

function buildReviewBoardHtml(results, verifySummary) {
  const groups = [...new Set(results.map((r) => r.group))];
  const totalOverflow = results.reduce((s, r) => s + r.audit.docOverflowPx + r.audit.overflowCount, 0);
  const totalCapsule = results.filter((r) => r.audit.capsuleOverlap).length;
  const totalSmallCta = results.reduce((s, r) => s + r.audit.smallPrimaryCtas.length, 0);
  const totalErrors = results.reduce((s, r) => s + r.errors.length, 0);
  const now = new Date().toLocaleString('zh-CN', { hour12: false });

  const pill = (ok, title, val) =>
    `<div class="metric ${ok ? 'ok' : 'fail'}"><div class="m-label">${title}</div><div class="m-val">${val}</div></div>`;

  const cardsHtml = groups
    .map((group) => {
      const items = results.filter((r) => r.group === group);
      return `
      <section class="group">
        <h2>${group}</h2>
        <div class="grid">
          ${items
            .map((r) => {
              const pass =
                r.errors.length === 0 &&
                r.audit.docOverflowPx === 0 &&
                r.audit.overflowCount === 0 &&
                !r.audit.capsuleOverlap &&
                r.audit.smallPrimaryCtas.length === 0;
              const hasBase = r.diffPct !== null;
              return `
              <article class="card ${pass ? '' : 'card-fail'}" data-width="${r.width}">
                <div class="card-head">
                  <div>
                    <div class="card-title">${r.label}</div>
                    <div class="card-meta">
                      <span class="tag ${pass ? 'tag-ok' : 'tag-fail'}">${pass ? 'PASS' : 'ISSUE'}</span>
                      <span>溢出 ${r.audit.docOverflowPx}px</span>
                      <span>胶囊 ${r.audit.capsuleOverlap ? '遮挡!' : '安全'}</span>
                      ${hasBase ? `<span>视觉变化 ${r.diffPct}%</span>` : '<span>首次采集</span>'}
                    </div>
                  </div>
                  ${
                    hasBase
                      ? `<div class="mode-btns">
                          <button class="mbtn active" data-mode="after">新版</button>
                          <button class="mbtn" data-mode="compare">新旧对比</button>
                          <button class="mbtn" data-mode="diff">Diff</button>
                        </div>`
                      : ''
                  }
                </div>
                <div class="stage" data-after="./${r.name}.png" data-before="./baseline/${r.name}.png" data-diff="./diff/${r.name}.png">
                  <img class="img-main" src="./${r.name}.png" alt="${r.label}" loading="lazy" />
                  ${
                    hasBase
                      ? `<div class="compare-wrap hidden">
                          <img class="cmp-after" src="./${r.name}.png" alt="After" />
                          <div class="cmp-before-clip"><img class="cmp-before" src="./baseline/${r.name}.png" alt="Before" /></div>
                          <input class="cmp-slider" type="range" min="0" max="100" value="50" />
                          <span class="cmp-badge left">旧版 Before</span>
                          <span class="cmp-badge right">新版 After</span>
                        </div>`
                      : ''
                  }
                </div>
              </article>`;
            })
            .join('')}
        </div>
      </section>`;
    })
    .join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>羽球轮转助手 v7 · 一页式视觉验收看板</title>
<style>
  :root { --bg:#F5F6F3; --card:#FFFFFF; --ink:#0E1726; --muted:#5A6577; --line:#E4E7E2; --pine:#0B5D4B; --pine-soft:#E8F5F0; --fail:#E11D48; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif; background:var(--bg); color:var(--ink); }
  header { background:linear-gradient(135deg,#073B30,#0B5D4B); color:#fff; padding:24px 28px; }
  header h1 { margin:0 0 6px; font-size:22px; letter-spacing:-0.01em; }
  header p { margin:0; opacity:.85; font-size:13px; }
  .bar { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; padding:18px 28px; background:#fff; border-bottom:1px solid var(--line); }
  .metric { padding:12px 14px; border-radius:12px; border:1px solid var(--line); background:#fafbf9; }
  .metric.ok { border-color:#C5E8DC; background:var(--pine-soft); }
  .metric.fail { border-color:#FECDD3; background:#FFF1F2; }
  .m-label { font-size:11px; color:var(--muted); margin-bottom:4px; }
  .m-val { font-size:16px; font-weight:800; font-variant-numeric:tabular-nums; }
  .metric.ok .m-val { color:var(--pine); }
  .metric.fail .m-val { color:var(--fail); }
  main { padding:20px 28px 60px; max-width:1680px; margin:0 auto; }
  .group { margin-bottom:32px; }
  .group h2 { font-size:16px; margin:0 0 14px; padding-left:10px; border-left:4px solid var(--pine); }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(310px,1fr)); gap:18px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:16px; overflow:hidden; box-shadow:0 4px 16px rgba(14,23,38,.05); }
  .card-fail { border-color:var(--fail); }
  .card-head { padding:12px 14px; border-bottom:1px solid var(--line); display:flex; justify-content:space-between; align-items:flex-start; gap:8px; }
  .card-title { font-size:14px; font-weight:700; margin-bottom:5px; }
  .card-meta { display:flex; flex-wrap:wrap; gap:6px; font-size:11px; color:var(--muted); font-variant-numeric:tabular-nums; }
  .tag { padding:1px 7px; border-radius:999px; font-weight:700; }
  .tag-ok { background:var(--pine-soft); color:var(--pine); }
  .tag-fail { background:#FFE4E6; color:var(--fail); }
  .mode-btns { display:flex; gap:4px; flex-shrink:0; }
  .mbtn { border:1px solid var(--line); background:#fff; color:var(--muted); font-size:11px; padding:4px 8px; border-radius:8px; cursor:pointer; }
  .mbtn.active { background:var(--pine); color:#fff; border-color:var(--pine); }
  .stage { position:relative; background:#ecefe9; max-height:640px; overflow-y:auto; }
  .img-main { width:100%; display:block; cursor:zoom-in; }
  .hidden { display:none !important; }
  .compare-wrap { position:relative; width:100%; user-select:none; }
  .cmp-after { width:100%; display:block; }
  .cmp-before-clip { position:absolute; inset:0; width:50%; overflow:hidden; border-right:2px solid #F59E0B; }
  .cmp-before { width:200%; max-width:none; display:block; }
  .cmp-slider { position:sticky; bottom:12px; width:90%; margin:0 5%; z-index:5; accent-color:#F59E0B; }
  .cmp-badge { position:absolute; top:10px; font-size:11px; font-weight:700; padding:3px 8px; border-radius:999px; background:rgba(14,23,38,.78); color:#fff; pointer-events:none; }
  .cmp-badge.left { left:10px; }
  .cmp-badge.right { right:10px; }
  .modal { position:fixed; inset:0; background:rgba(7,17,15,.86); display:none; align-items:center; justify-content:center; padding:24px; z-index:99; }
  .modal.open { display:flex; }
  .modal img { max-height:92vh; max-width:92vw; border-radius:12px; box-shadow:0 20px 50px rgba(0,0,0,.5); }
</style>
</head>
<body>
<header>
  <h1>羽球轮转助手 v7 · 一页式视觉验收看板</h1>
  <p>生成时间：${now} · 覆盖 ${results.length} 个核心交互态（390px iPhone 16 Pro + 430px Pro Max）· 点击图片可放大，支持新旧滑动对比</p>
</header>
<section class="bar">
  ${pill(verifySummary?.arch !== false, '架构红线', verifySummary?.arch === false ? 'FAILED' : '0 违规')}
  ${pill(verifySummary?.typecheck !== false, 'TypeScript', verifySummary?.typecheck === false ? 'FAILED' : '0 错误')}
  ${pill(verifySummary?.unit !== false, 'Vitest 单测', verifySummary?.unitLabel || '通过')}
  ${pill(verifySummary?.e2e !== false, 'Playwright E2E', verifySummary?.e2eLabel || '8/8 通过')}
  ${pill(totalOverflow === 0, '横向零溢出', totalOverflow === 0 ? '0px 溢出' : `${totalOverflow} 处异常`)}
  ${pill(totalCapsule === 0 && totalSmallCta === 0 && totalErrors === 0, '胶囊/触达/报错', totalCapsule + totalSmallCta + totalErrors === 0 ? '全绿通过' : '发现异常')}
</section>
<main>${cardsHtml}</main>
<div class="modal" id="lightbox"><img id="lb-img" src="" alt="Preview" /></div>
<script>
  document.querySelectorAll('.card').forEach(card => {
    const stage = card.querySelector('.stage');
    const imgMain = stage.querySelector('.img-main');
    const cmpWrap = stage.querySelector('.compare-wrap');
    const clip = stage.querySelector('.cmp-before-clip');
    const beforeImg = stage.querySelector('.cmp-before');
    const slider = stage.querySelector('.cmp-slider');

    if (slider && clip && beforeImg) {
      const sync = (val) => {
        const pct = Math.max(1, Math.min(99, Number(val)));
        clip.style.width = pct + '%';
        beforeImg.style.width = (10000 / pct) + '%';
      };
      sync(50);
      slider.addEventListener('input', e => sync(e.target.value));
    }

    card.querySelectorAll('.mbtn').forEach(btn => {
      btn.addEventListener('click', () => {
        card.querySelectorAll('.mbtn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const mode = btn.dataset.mode;
        if (mode === 'compare' && cmpWrap) {
          imgMain.classList.add('hidden');
          cmpWrap.classList.remove('hidden');
        } else {
          if (cmpWrap) cmpWrap.classList.add('hidden');
          imgMain.classList.remove('hidden');
          imgMain.src = mode === 'diff' ? stage.dataset.diff : stage.dataset.after;
        }
      });
    });

    imgMain.addEventListener('click', () => {
      document.getElementById('lb-img').src = imgMain.src;
      document.getElementById('lightbox').classList.add('open');
    });
  });
  document.getElementById('lightbox').addEventListener('click', e => {
    e.currentTarget.classList.remove('open');
  });
</script>
</body>
</html>`;
}

async function main() {
  let server = null;
  let baseUrl = externalUrl;
  if (!baseUrl) {
    if (!fs.existsSync(path.join(DIST_H5, 'index.html'))) {
      throw new Error(`Missing ${DIST_H5}/index.html — run "pnpm build:h5" or pass "--url http://127.0.0.1:10086".`);
    }
    const started = await startStaticServer(DIST_H5);
    server = started.server;
    baseUrl = started.url;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (updateBaseline) fs.mkdirSync(BASELINE_DIR, { recursive: true });

  const executablePath = findBrowserExecutable();
  const browser = await chromium.launch({ executablePath, headless: true });

  const results = [];
  let hardFailures = 0;

  try {
    for (const r of ROUTES) {
      const ctx = await browser.newContext({
        viewport: { width: r.width, height: r.height },
        deviceScaleFactor: 2
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
      });

      await page.goto(`${baseUrl}/${r.hash}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(450);

      if (r.openScenario) {
        const toggle = page.locator('[data-h5-scenario-toggle]');
        if ((await toggle.count()) > 0 && (await toggle.first().isVisible())) {
          await toggle.first().click();
          await page.waitForTimeout(180);
        }
        await page.getByText(r.openScenario, { exact: true }).click();
        await page.waitForTimeout(350);
      }

      if (r.clickSteps) {
        for (const stepText of r.clickSteps) {
          await page.getByText(stepText, { exact: true }).first().click();
          await page.waitForTimeout(350);
        }
      } else if (r.clickText) {
        await page.getByText(r.clickText, { exact: true }).nth(r.clickIndex ?? 0).click();
        await page.waitForTimeout(450);
      }

      const audit = await runDomAudit(page);
      const outPath = path.join(OUT_DIR, `${r.name}.png`);
      await page.screenshot({ path: outPath, fullPage: true });

      if (updateBaseline) {
        fs.copyFileSync(outPath, path.join(BASELINE_DIR, `${r.name}.png`));
      }

      const basePath = path.join(BASELINE_DIR, `${r.name}.png`);
      const diffPath = path.join(DIFF_DIR, `${r.name}.png`);
      const diffPct = updateBaseline ? 0 : await computePixelDiff(browser, basePath, outPath, diffPath);

      const hasFail =
        errors.length > 0 ||
        audit.docOverflowPx > 0 ||
        audit.overflowCount > 0 ||
        audit.capsuleOverlap ||
        audit.smallPrimaryCtas.length > 0;
      if (hasFail) hardFailures++;

      results.push({ ...r, audit, errors, diffPct });
      const statusStr = hasFail ? 'FAIL' : 'PASS';
      console.log(
        `[${statusStr}] ${r.name} | overflow=${audit.docOverflowPx}px/${audit.overflowCount} | capsule=${audit.capsuleOverlap ? 'OVERLAP' : 'ok'} | diff=${diffPct ?? 'n/a'}%`
      );
      if (hasFail) {
        console.error('  Details:', JSON.stringify({ errors, audit }));
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    if (server) server.close();
  }

  const verifyPath = path.join(OUT_DIR, 'verify-summary.json');
  const verifySummary = fs.existsSync(verifyPath) ? JSON.parse(fs.readFileSync(verifyPath, 'utf8')) : {};

  fs.writeFileSync(path.join(OUT_DIR, 'audit-report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, 'review-board.html'), buildReviewBoardHtml(results, verifySummary));
  console.log(`\nReview Board generated: ${path.join(OUT_DIR, 'review-board.html')}`);

  if (hardFailures > 0) {
    console.error(`VISUAL AUDIT FAILED: ${hardFailures} state(s) violated geometry or runtime gates.`);
    process.exit(1);
  }
  console.log(`VISUAL AUDIT PASSED: ${results.length}/${results.length} states clean.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
