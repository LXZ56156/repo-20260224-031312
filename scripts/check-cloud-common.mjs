import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SCRIPTS_DIR = path.join(ROOT_DIR, 'scripts');
const CLOUDFUNCTIONS_DIR = path.join(ROOT_DIR, 'cloudfunctions');

function discoverCloudTemplates() {
  if (!fs.existsSync(SCRIPTS_DIR)) return [];
  return fs
    .readdirSync(SCRIPTS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('-common.template.js'))
    .map((entry) => path.join(SCRIPTS_DIR, entry.name))
    .sort((a, b) => a.localeCompare(b, 'en'));
}

function templateTargetBasename(templatePath) {
  const templateName = path.basename(templatePath);
  if (templateName === 'cloud-common.template.js') {
    return 'common';
  }
  return templateName.slice(0, -'-common.template.js'.length);
}

function listCloudfunctionDirs() {
  if (!fs.existsSync(CLOUDFUNCTIONS_DIR)) return [];
  return fs
    .readdirSync(CLOUDFUNCTIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(CLOUDFUNCTIONS_DIR, entry.name))
    .sort((a, b) => a.localeCompare(b, 'en'));
}

function describeFirstDiff(templateBuf, targetBuf) {
  const minLen = Math.min(templateBuf.length, targetBuf.length);
  let diffOffset = -1;
  for (let i = 0; i < minLen; i++) {
    if (templateBuf[i] !== targetBuf[i]) {
      diffOffset = i;
      break;
    }
  }
  if (diffOffset === -1) {
    return `length differs (template=${templateBuf.length}B, target=${targetBuf.length}B)`;
  }
  const templateLines = templateBuf.toString('utf8').split(/\r?\n/);
  const targetLines = targetBuf.toString('utf8').split(/\r?\n/);
  const maxLines = Math.max(templateLines.length, targetLines.length);
  for (let line = 0; line < maxLines; line++) {
    if (templateLines[line] !== targetLines[line]) {
      return `first diff at byte ${diffOffset}, line ${line + 1} (template=${templateBuf.length}B, target=${targetBuf.length}B)`;
    }
  }
  return `line-ending/byte diff at byte ${diffOffset} (template=${templateBuf.length}B, target=${targetBuf.length}B)`;
}

const templateFiles = discoverCloudTemplates();
if (templateFiles.length === 0) {
  console.error(`no cloud common templates found under ${SCRIPTS_DIR}`);
  process.exit(1);
}

const fnDirs = listCloudfunctionDirs();
let status = 0;
let checkedCount = 0;

for (const fnDir of fnDirs) {
  for (const templateFile of templateFiles) {
    const targetName = templateTargetBasename(templateFile);
    const targetFile = path.join(fnDir, 'lib', `${targetName}.js`);
    const relTarget = path.relative(ROOT_DIR, targetFile).replace(/\\/g, '/');
    checkedCount++;

    if (!fs.existsSync(targetFile)) {
      console.error(`missing shared lib: ${relTarget}`);
      status = 1;
      continue;
    }

    const templateBuf = fs.readFileSync(templateFile);
    const targetBuf = fs.readFileSync(targetFile);
    if (!templateBuf.equals(targetBuf)) {
      console.error(`shared lib mismatch: ${relTarget} (${describeFirstDiff(templateBuf, targetBuf)})`);
      status = 1;
    }
  }
}

if (status !== 0) {
  console.error('cloud shared lib check failed; run: bash scripts/sync-cloud-common.sh');
  process.exit(status);
}

console.log(
  `cloud shared lib check passed (${templateFiles.length} templates x ${fnDirs.length} cloudfunctions = ${checkedCount} files verified)`
);
