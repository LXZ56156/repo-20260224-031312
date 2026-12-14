const test = require('node:test');
const assert = require('node:assert/strict');
const importActions = require('../miniprogram/pages/lobby/lobbyImportActions');

function createMockPage() {
  const page = {
    data: {
      quickImportText: '',
      importDefaultGender: 'unknown',
      importPreviewPlayers: [],
      importPreviewSummary: '',
      importResultText: '',
      importResultDetail: ''
    },
    setData(patch) {
      Object.assign(this.data, patch);
    },
    ...importActions
  };
  return page;
}

test('lobbyImportActions: 默认性别仅填充未显式标注性别的球友', () => {
  const parsed = importActions.parseImportPlayers('1.张三\n2.李四/女\n3.王五', 'male');
  assert.deepEqual(parsed, [
    { name: '张三', gender: 'male' },
    { name: '李四', gender: 'female' },
    { name: '王五', gender: 'male' }
  ]);
});

test('lobbyImportActions: 输入接龙即时生成性别预览并支持逐人点击切换与批量设置', () => {
  const page = createMockPage();
  page.onQuickImportInput({ detail: { value: '1.张三 2.李四/女 3.王五' } });
  assert.equal(page.data.importPreviewPlayers.length, 3);
  assert.equal(page.data.importPreviewPlayers[0].gender, 'unknown');
  assert.equal(page.data.importPreviewPlayers[1].gender, 'female');
  assert.match(page.data.importPreviewSummary, /识别到 3 人（男 0 · 女 1 · 未设 2）/);

  // 逐人切换第 0 位：unknown -> male -> female -> unknown
  page.onToggleImportPreviewGender({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(page.data.importPreviewPlayers[0].gender, 'male');
  page.onToggleImportPreviewGender({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(page.data.importPreviewPlayers[0].gender, 'female');
  assert.match(page.data.importPreviewSummary, /男 0 · 女 2 · 未设 1/);

  // 切换默认性别为男：重算时未标性别的张三/王五自动变男，显式李四/女保持女
  page.onSelectImportDefaultGender({ currentTarget: { dataset: { gender: 'male' } } });
  assert.deepEqual(
    page.data.importPreviewPlayers.map((p) => p.gender),
    ['male', 'female', 'male']
  );

  // 批量全设为女
  page.onBatchSetImportPreviewGender({ currentTarget: { dataset: { gender: 'female' } } });
  assert.deepEqual(
    page.data.importPreviewPlayers.map((p) => p.gender),
    ['female', 'female', 'female']
  );
});
