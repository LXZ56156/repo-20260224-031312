import { describe, it, expect, beforeEach } from 'vitest';
import { tournamentStore, buildShareReportText } from './tournamentStore';

describe('v7 tournamentStore (cross-page state & share report)', () => {
  beforeEach(() => {
    tournamentStore.resetToDefault();
  });

  it('支持从发起草稿 -> 导入球友 -> 生成排阵 -> 完赛自动切换状态', () => {
    tournamentStore.createDraftTournament({
      name: '周五夜场 8 人局',
      mode: 'multi_rotate',
      courtCount: 2,
      roundsCount: 1
    });

    expect(tournamentStore.getState().status).toBe('draft');
    expect(tournamentStore.getState().players.length).toBe(4);

    const added = tournamentStore.appendPlayers([
      { name: '老王', gender: 'male' },
      { name: '晓敏', gender: 'female' },
      { name: '大飞', gender: 'male' },
      { name: '佳佳', gender: 'female' },
      { name: '老王', gender: 'male' } // duplicate should be skipped
    ]);
    expect(added).toBe(4);
    expect(tournamentStore.getState().players.length).toBe(8);

    const started = tournamentStore.startTournament();
    expect(started.ok).toBe(true);
    const runningState = tournamentStore.getState();
    expect(runningState.status).toBe('running');
    expect(runningState.matches.length).toBe(2);

    tournamentStore.quickFinishMatch(runningState.matches[0].id, 'A');
    tournamentStore.quickFinishMatch(runningState.matches[1].id, 'B');
    expect(tournamentStore.getState().status).toBe('finished');

    const report = buildShareReportText(tournamentStore.getState());
    expect(report).toContain('【周五夜场 8 人局】战报');
    expect(report).toContain('已完赛 2/2 场');
    expect(report).toContain('🥇');
  });
});
