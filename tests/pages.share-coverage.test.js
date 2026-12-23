const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appJsonPath = path.join(__dirname, '../miniprogram/app.json');
const shareDefaults = require('../miniprogram/core/shareDefaults');
const shareMeta = require('../miniprogram/core/shareMeta');

function loadPageDefinition(pageRelPath) {
  const fullPath = require.resolve(path.join(__dirname, '../miniprogram', `${pageRelPath}.js`));
  const originalPage = global.Page;
  let definition = null;
  global.Page = (options) => {
    definition = options;
  };
  delete require.cache[fullPath];
  try {
    require(fullPath);
  } finally {
    global.Page = originalPage;
    delete require.cache[fullPath];
  }
  return definition;
}

test('all registered pages in app.json declare onShareAppMessage', () => {
  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
  const pages = Array.isArray(appJson.pages) ? appJson.pages : [];
  assert.ok(pages.length > 0, 'app.json should list pages');

  for (const pagePath of pages) {
    const def = loadPageDefinition(pagePath);
    assert.equal(typeof def, 'object', `${pagePath} should register a Page object`);
    assert.equal(
      typeof def.onShareAppMessage,
      'function',
      `${pagePath} must define onShareAppMessage so WeChat forward button is enabled`
    );
    assert.equal(
      typeof def.onShareTimeline,
      'function',
      `${pagePath} must define onShareTimeline so Moments sharing is enabled`
    );
  }
});

test('shareMeta.buildShareMessage falls back to home path when tournament id is missing', () => {
  const empty = shareMeta.buildShareMessage(null);
  assert.equal(empty.path, '/pages/home/index');
  const noId = shareMeta.buildShareMessage({ name: '周末赛', status: 'draft' });
  assert.equal(noId.path, '/pages/home/index');
});

test('default-share pages return valid share card and timeline payloads', () => {
  const defaultPages = [
    'pages/home/index',
    'pages/launch/index',
    'pages/mine/index',
    'pages/create/index',
    'pages/profile/index',
    'pages/feedback/index',
    'pages/preferences/index'
  ];

  for (const pagePath of defaultPages) {
    const def = loadPageDefinition(pagePath);
    const ctx = { data: def.data ? JSON.parse(JSON.stringify(def.data)) : {} };
    const msg = def.onShareAppMessage.call(ctx);
    assert.equal(msg.title, shareDefaults.DEFAULT_SHARE_TITLE, `${pagePath} share title`);
    assert.equal(msg.path, shareDefaults.DEFAULT_SHARE_PATH, `${pagePath} share path`);

    assert.equal(typeof def.onShareTimeline, 'function', `${pagePath} should define onShareTimeline`);
    const tl = def.onShareTimeline.call(ctx);
    assert.equal(tl.title, shareDefaults.DEFAULT_SHARE_TITLE, `${pagePath} timeline title`);
  }
});

test('tournament-context pages share active tournament when loaded and fall back to default otherwise', () => {
  const contextPages = [
    'pages/match/index',
    'pages/share-entry/index',
    'pages/settings/index'
  ];

  for (const pagePath of contextPages) {
    const def = loadPageDefinition(pagePath);
    const emptyCtx = { data: { tournamentId: '', tournament: null } };
    const fallback = def.onShareAppMessage.call(emptyCtx);
    assert.equal(fallback.title, shareDefaults.DEFAULT_SHARE_TITLE, `${pagePath} fallback title`);
    assert.equal(fallback.path, shareDefaults.DEFAULT_SHARE_PATH, `${pagePath} fallback path`);

    const activeCtx = {
      data: {
        tournamentId: 't_123',
        tournament: { _id: 't_123', name: '周末双打局', status: 'running' }
      }
    };
    const msg = def.onShareAppMessage.call(activeCtx);
    assert.equal(msg.path, '/pages/share-entry/index?tournamentId=t_123', `${pagePath} tournament path`);
    assert.match(msg.title, /周末双打局/, `${pagePath} tournament title`);

    const tl = def.onShareTimeline.call(activeCtx);
    assert.equal(tl.query, 'tournamentId=t_123', `${pagePath} timeline query`);
    assert.match(tl.title, /周末双打局/, `${pagePath} timeline title`);
  }
});
