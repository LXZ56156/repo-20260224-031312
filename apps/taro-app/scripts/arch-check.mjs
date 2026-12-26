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
}

// Rule E: CustomWrapper isolation in match page
const matchPage = fs.readFileSync(path.join(SRC_DIR, 'pages', 'match', 'index.tsx'), 'utf8');
if (!matchPage.includes('CustomWrapper')) {
  failures.push('[PERF] src/pages/match/index.tsx must use <CustomWrapper> for score isolation');
}

if (failures.length > 0) {
  console.error('ARCH CHECK FAILED:\n' + failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}

console.log(
  `ARCH CHECK PASSED: ${files.length} TS/TSX files, ${registeredPages.size} registered pages, ${checkedRoutes} route links verified, 0 violations.`
);
