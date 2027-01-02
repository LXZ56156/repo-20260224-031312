import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(APP_ROOT, 'src');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(SRC_DIR);
const failures = [];

// 1. Registered routes from src/app.config.ts
const appConfigText = fs.readFileSync(path.join(SRC_DIR, 'app.config.ts'), 'utf8');
const registeredPages = new Set(
  [...appConfigText.matchAll(/'(pages\/[^']+)'/g)].map((m) => `/${m[1]}`)
);

let checkedRoutes = 0;

for (const file of files) {
  const rel = path.relative(APP_ROOT, file).replace(/\\/g, '/');
  const text = fs.readFileSync(file, 'utf8');
  const isTest = /\.test\.tsx?$/.test(rel);

  // Rule A: Zero @tarojs/taro in src/core/* and src/store/*
  if ((rel.startsWith('src/core/') || rel.startsWith('src/store/')) && /@tarojs\/taro/.test(text)) {
    failures.push(`[ARCH] @tarojs/taro import forbidden in pure logic/store: ${rel}`);
  }

  // Rule B: Zero explicit any in production code
  if (!isTest && /(:\s*any\b|\bas\s+any\b)/.test(text)) {
    failures.push(`[TYPE] Explicit 'any' detected in ${rel}`);
  }

  // Rule C: Zero console.log in production code
  if (!isTest && /\bconsole\.log\s*\(/.test(text)) {
    failures.push(`[CLEAN] console.log detected in ${rel}`);
  }

  // Rule D: Route integrity check
  if (!isTest) {
    for (const m of text.matchAll(/url:\s*['"`](\/pages\/[^'"`?]+)/g)) {
      checkedRoutes++;
      const route = m[1];
      if (!registeredPages.has(route)) {
        failures.push(`[ROUTE] Unregistered route "${route}" in ${rel}`);
      }
    }
  }

  // Rule F: WeApp <Text> layout guard — never put fixed height / numeric line-height / flex container on <Text>
  // (WeChat native <text> is inline; h-[..]/leading-[..] causes text to stick to the top edge instead of centering.)
  if (!isTest && rel.endsWith('.tsx')) {
    let idx = 0;
    while ((idx = text.indexOf('<Text', idx)) !== -1) {
      const next = text[idx + 5];
      if (next && !/[\s>]/.test(next)) {
        idx += 5;
        continue;
      }
      let i = idx + 5;
      let depth = 0;
      let inStr = null;
      while (i < text.length) {
        const ch = text[i];
        if (inStr) {
          if (ch === '\\') i++;
          else if (ch === inStr) inStr = null;
        } else {
          if (ch === '"' || ch === "'" || ch === '`') inStr = ch;
          else if (ch === '{') depth++;
          else if (ch === '}') depth--;
          else if (ch === '>' && depth === 0) break;
        }
        i++;
      }
      const tag = text.slice(idx, i + 1);
      if (/(?:^|[\s'"`])(h-\[|h-\d|leading-\[|leading-\d|(?:inline-)?flex(?=[\s'"`]))/.test(tag)) {
        const line = text.slice(0, idx).split('\n').length;
        failures.push(
          `[WEAPP-TEXT] Forbidden height/leading/flex on <Text> at ${rel}:${line} — wrap with <View className="flex items-center justify-center ...">`
        );
      }
      idx = i + 1;
    }
  }

  // Rule I: WeApp space-y-* / space-x-* guard (WXSS does not support > :not([hidden]) ~ :not([hidden]))
  if (!isTest) {
    for (const m of text.matchAll(/(?:^|[\s'"`:!])(space-[xy]-[^\s'"`]+)/g)) {
      const line = text.slice(0, m.index).split('\n').length;
      failures.push(
        `[WEAPP-SPACE-Y] Forbidden Tailwind class "${m[1]}" at ${rel}:${line} — use flex + gap-* instead`
      );
    }
  }

  // Rule J: Forbidden deprecated getSystemInfoSync API
  if (!isTest && /\bgetSystemInfoSync\b/.test(text)) {
    const idx = text.search(/\bgetSystemInfoSync\b/);
    const line = text.slice(0, idx).split('\n').length;
    failures.push(
      `[WEAPP-DEPRECATED-API] Forbidden getSystemInfoSync usage at ${rel}:${line} — use getWindowInfo / getDeviceInfo / windowMetrics helper instead`
    );
  }
}

// Rule E: CustomWrapper isolation in match page
const matchPage = fs.readFileSync(path.join(SRC_DIR, 'pages', 'match', 'index.tsx'), 'utf8');
if (!matchPage.includes('CustomWrapper')) {
  failures.push('[PERF] src/pages/match/index.tsx must use <CustomWrapper> for score isolation');
}

// Rule G: WeApp project.config.json setting.es6 === false && setting.enhance === false
const projectConfigPath = path.join(APP_ROOT, 'project.config.json');
if (!fs.existsSync(projectConfigPath)) {
  failures.push('[WEAPP-CONFIG] Missing apps/taro-app/project.config.json');
} else {
  try {
    const projectConfig = JSON.parse(fs.readFileSync(projectConfigPath, 'utf8'));
    if (projectConfig?.setting?.es6 !== false || projectConfig?.setting?.enhance !== false) {
      failures.push(
        `[WEAPP-CONFIG] project.config.json must have setting.es6 === false and setting.enhance === false (got es6=${projectConfig?.setting?.es6}, enhance=${projectConfig?.setting?.enhance})`
      );
    }
  } catch (err) {
    failures.push(`[WEAPP-CONFIG] Failed to parse project.config.json: ${err.message}`);
  }
}

// Rule H: No CSS rules after @media (prefers-reduced-motion: reduce) block in src/app.css (and dist/weapp/app-origin.wxss if present)
function checkNoCssAfterReducedMotion(filePath, relLabel) {
  const css = fs.readFileSync(filePath, 'utf8');
  const mediaRegex = /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/g;
  let match;
  while ((match = mediaRegex.exec(css)) !== null) {
    let i = match.index + match[0].length;
    while (i < css.length && css[i] !== '{') {
      if (css[i] === '/' && css[i + 1] === '*') {
        const closeComment = css.indexOf('*/', i + 2);
        if (closeComment === -1) break;
        i = closeComment + 2;
        continue;
      }
      i++;
    }
    if (i >= css.length || css[i] !== '{') {
      failures.push(`[WEAPP-CSS-MEDIA] Unterminated @media (prefers-reduced-motion: reduce) block in ${relLabel}`);
      return;
    }
    let depth = 0;
    let inStr = null;
    while (i < css.length) {
      const ch = css[i];
      if (inStr) {
        if (ch === '\\') i++;
        else if (ch === inStr) inStr = null;
      } else if (ch === '/' && css[i + 1] === '*') {
        const closeComment = css.indexOf('*/', i + 2);
        if (closeComment === -1) {
          i = css.length;
          break;
        }
        i = closeComment + 2;
        continue;
      } else if (ch === '"' || ch === "'") {
        inStr = ch;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) break;
      }
      i++;
    }
    if (depth !== 0) {
      failures.push(`[WEAPP-CSS-MEDIA] Unclosed @media (prefers-reduced-motion: reduce) block in ${relLabel}`);
      return;
    }
    const tail = css.slice(i + 1);
    const remaining = tail.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (remaining.length > 0) {
      const snippet = remaining.replace(/\s+/g, ' ').slice(0, 80);
      failures.push(
        `[WEAPP-CSS-MEDIA] Forbidden CSS rule/directive after @media (prefers-reduced-motion: reduce) in ${relLabel}: "${snippet}"`
      );
    }
  }
}

const appCssPath = path.join(SRC_DIR, 'app.css');
if (fs.existsSync(appCssPath)) {
  checkNoCssAfterReducedMotion(appCssPath, 'src/app.css');
}
const weappOriginWxssPath = path.join(APP_ROOT, 'dist', 'weapp', 'app-origin.wxss');
if (fs.existsSync(weappOriginWxssPath)) {
  checkNoCssAfterReducedMotion(weappOriginWxssPath, 'dist/weapp/app-origin.wxss');
}

// Rule K: Every registered page must enableShareAppMessage & enableShareTimeline in its index.config.ts
for (const route of registeredPages) {
  const cleanRoute = route.replace(/^\/+/, '');
  const configRel = `src/${cleanRoute}.config.ts`;
  const configPath = path.join(SRC_DIR, `${cleanRoute}.config.ts`);
  if (!fs.existsSync(configPath)) {
    failures.push(`[WEAPP-SHARE] Missing page config file for route "${route}": ${configRel}`);
    continue;
  }
  const configText = fs.readFileSync(configPath, 'utf8');
  if (!/\benableShareAppMessage\s*:\s*true\b/.test(configText)) {
    failures.push(`[WEAPP-SHARE] Missing "enableShareAppMessage: true" in ${configRel}`);
  }
  if (!/\benableShareTimeline\s*:\s*true\b/.test(configText)) {
    failures.push(`[WEAPP-SHARE] Missing "enableShareTimeline: true" in ${configRel}`);
  }
}

// Rule L (error): Ban text-[9px] and deprecated red/slate hex literals (#DC2626, #FF3B30, #64748B)
// Rule M (warn): Warn on raw 6-digit hex literals inside src/pages/* so UI stays converged to src/theme/tokens.ts
const warnings = [];
const DEPRECATED_HEX_RE = /#(DC2626|FF3B30|64748B)\b/i;
for (const file of files) {
  const rel = path.relative(APP_ROOT, file).replace(/\\/g, '/');
  if (/\.test\.tsx?$/.test(rel) || rel === 'src/theme/tokens.ts') continue;
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i];
    if (/^\s*\/\//.test(lineText) || /^\s*\*/.test(lineText)) continue;
    if (lineText.includes('text-[9px]')) {
      failures.push(`[UI-FONT-MIN] Forbidden "text-[9px]" at ${rel}:${i + 1} — minimum is 12px (10px-11px only for tight badges)`);
    }
    const depMatch = lineText.match(DEPRECATED_HEX_RE);
    if (depMatch) {
      failures.push(`[UI-COLOR] Deprecated hex "${depMatch[0]}" at ${rel}:${i + 1} — use COLORS.accent.rose / COLORS.court.muted`);
    }
    if (rel.startsWith('src/pages/') && !rel.endsWith('.config.ts') && /#[0-9A-Fa-f]{6}\b/.test(lineText)) {
      warnings.push(`[UI-HEX] Raw hex literal at ${rel}:${i + 1}: ${lineText.trim().slice(0, 80)}`);
    }
  }
}

if (warnings.length > 0) {
  console.warn(`ARCH CHECK WARNINGS (${warnings.length}):\n` + warnings.map((w) => `  - ${w}`).join('\n'));
}

if (failures.length > 0) {
  console.error('ARCH CHECK FAILED:\n' + failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}

console.log(
  `ARCH CHECK PASSED: ${files.length} TS/TSX files, ${registeredPages.size} registered pages, ${checkedRoutes} route links verified, Rules A-L 0 violations (Rule M warnings: ${warnings.length}).`
);
