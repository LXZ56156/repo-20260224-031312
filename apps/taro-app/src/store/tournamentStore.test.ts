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

  it('支持加赛一轮、手动归档完赛与历史球局一键再来一局', () => {
    const beforeCount = tournamentStore.getState().matches.length;
    const extra = tournamentStore.addExtraRound();
    expect(extra.ok).toBe(true);
    expect(extra.added).toBeGreaterThan(0);
    expect(tournamentStore.getState().matches.length).toBe(beforeCount + extra.added);

    tournamentStore.finishTournamentNow();
    const finished = tournamentStore.getState();
    expect(finished.status).toBe('finished');

    tournamentStore.cloneTournamentAsDraft({
      id: finished.id,
      name: finished.name,
      mode: finished.mode,
      modeLabel: finished.modeLabel,
      courtCount: finished.courtCount,
      pointsPerGame: finished.pointsPerGame,
      finishedAt: Date.now(),
      updatedAtLabel: '刚刚',
      players: finished.players,
      matches: finished.matches
    });
    const cloned = tournamentStore.getState();
    expect(cloned.status).toBe('draft');
    expect(cloned.name).toContain('再来一局');
    expect(cloned.players.length).toBe(finished.players.length);
    expect(cloned.matches.length).toBe(0);
  });

  it('hydrateFromCloudDoc 保留 version/creatorId/coManagers 且同 cloudId 低版本不覆盖高版本', () => {
    const base = tournamentStore.getState();
    tournamentStore.hydrateFromCloudDoc({
      ...base,
      id: 'tour_cloud_v5',
      cloudId: 'tour_cloud_v5',
      name: '高版本云端赛事',
      creatorId: 'openid_creator_1',
      coManagers: ['openid_admin_2'],
      version: 5,
      syncStatus: 'synced'
    });

    expect(tournamentStore.getState()).toMatchObject({
      cloudId: 'tour_cloud_v5',
      name: '高版本云端赛事',
      creatorId: 'openid_creator_1',
      coManagers: ['openid_admin_2'],
      version: 5
    });

    // 同 cloudId 下低 version (4 < 5) 必须被拒绝覆盖
    tournamentStore.hydrateFromCloudDoc({
      ...base,
      id: 'tour_cloud_v5',
      cloudId: 'tour_cloud_v5',
      name: '过期旧版本赛事',
      creatorId: 'openid_old',
      coManagers: [],
      version: 4,
      syncStatus: 'synced'
    });

    expect(tournamentStore.getState()).toMatchObject({
      cloudId: 'tour_cloud_v5',
      name: '高版本云端赛事',
      creatorId: 'openid_creator_1',
      coManagers: ['openid_admin_2'],
      version: 5
    });

    // 更高 version (6 > 5) 允许正常更新
    tournamentStore.hydrateFromCloudDoc({
      ...base,
      id: 'tour_cloud_v5',
      cloudId: 'tour_cloud_v5',
      name: '最新云端赛事 v6',
      creatorId: 'openid_creator_1',
      coManagers: ['openid_admin_2', 'openid_admin_3'],
      version: 6,
      syncStatus: 'synced'
    });

    expect(tournamentStore.getState()).toMatchObject({
      cloudId: 'tour_cloud_v5',
      name: '最新云端赛事 v6',
      coManagers: ['openid_admin_2', 'openid_admin_3'],
      version: 6
    });
  });

  it('swapPlayerPositions 支持互换球友位置并忽略越界或相同索引', () => {
    tournamentStore.createDraftTournament({
      name: '固搭位置互换局',
      mode: 'fixed_pair_rr',
      courtCount: 2,
      roundsCount: 3
    });
    const before = tournamentStore.getState().players.map((p) => p.id);
    expect(before.length).toBeGreaterThanOrEqual(4);

    tournamentStore.swapPlayerPositions(0, 3);
    const afterSwap = tournamentStore.getState().players.map((p) => p.id);
    expect(afterSwap[0]).toBe(before[3]);
    expect(afterSwap[3]).toBe(before[0]);
    expect(afterSwap[1]).toBe(before[1]);
    expect(afterSwap[2]).toBe(before[2]);

    // 越界或相同索引不改变顺序
    tournamentStore.swapPlayerPositions(-1, 2);
    tournamentStore.swapPlayerPositions(0, 99);
    tournamentStore.swapPlayerPositions(1, 1);
    expect(tournamentStore.getState().players.map((p) => p.id)).toEqual(afterSwap);
  });

  it('updateDraftSettings 完整支持更新 roundsCount 与 preferMixedDoubles', () => {
    tournamentStore.createDraftTournament({
      name: '设置更新测试局',
      mode: 'multi_rotate',
      courtCount: 2,
      roundsCount: 4,
      preferMixedDoubles: true
    });

    tournamentStore.updateDraftSettings({
      roundsCount: 6,
      preferMixedDoubles: false
    });
    expect(tournamentStore.getState().roundsCount).toBe(6);
    expect(tournamentStore.getState().preferMixedDoubles).toBe(false);

    // 边界钳位与重新开启混双
    tournamentStore.updateDraftSettings({
      roundsCount: 99,
      preferMixedDoubles: true
    });
    expect(tournamentStore.getState().roundsCount).toBe(12);
    expect(tournamentStore.getState().preferMixedDoubles).toBe(true);
  });
});
