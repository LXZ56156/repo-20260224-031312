import { describe, it, expect, beforeEach } from 'vitest';
import {
  tournamentStore,
  buildShareReportText,
  flushPersist,
  getLastStorageError
} from './tournamentStore';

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

  it('修复纯空格名称回退与统一「片场地」文案，并支持 flushPersist 立即刷盘', () => {
    const storeMap = new Map<string, string>();
    const g = globalThis as unknown as {
      localStorage?: { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void };
    };
    const prevStorage = g.localStorage;
    try {
      g.localStorage = {
        getItem: (k: string) => storeMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storeMap.set(k, v);
        }
      };

      tournamentStore.createDraftTournament({
        name: '    ',
        mode: 'multi_rotate',
        courtCount: 2,
        roundsCount: 1
      });
      expect(tournamentStore.getState().name).toBe('多人轮转 · 2片场地');
      tournamentStore.startTournament();

      const matchId = tournamentStore.getState().matches[0].id;
      storeMap.clear();
      // updateMatchScore uses debouncePersist; flushPersist must immediately persist
      tournamentStore.updateMatchScore(matchId, 1, 0);
      expect(storeMap.has('badminton_v7_active_tournament_v1')).toBe(false);
      flushPersist();
      expect(storeMap.has('badminton_v7_active_tournament_v1')).toBe(true);
      const saved = JSON.parse(storeMap.get('badminton_v7_active_tournament_v1') || '{}');
      expect(saved.matches[0].scoreA).toBe(1);
    } finally {
      g.localStorage = prevStorage;
    }
  });

  it('v6 历史迁移使用独立标记合并 ids/snapshot 与 map_v2，支持 100 条上限与配额满裁剪', () => {
    const storeMap = new Map<string, string>();
    const g = globalThis as unknown as {
      localStorage?: { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void };
    };
    const prevStorage = g.localStorage;
    try {
      let maxAllowedLen = Infinity;
      let forceFail = false;
      g.localStorage = {
        getItem: (k: string) => storeMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          if (forceFail || v.length > maxAllowedLen) {
            throw new Error('QuotaExceededError');
          }
          storeMap.set(k, v);
        }
      };

      // Pre-populate 1 new v7 completed item BEFORE legacy migration runs
      const v7Item = {
        id: 'v7_new_1',
        name: 'v7 新局',
        mode: 'multi_rotate',
        modeLabel: '多人轮转',
        courtCount: 1,
        pointsPerGame: 21,
        finishedAt: 1735000000000,
        updatedAtLabel: '12-24 已完赛',
        players: [],
        matches: []
      };
      storeMap.set('badminton_v7_completed_history_v1', JSON.stringify([v7Item]));

      // Legacy source 1: local_completed_tournament_ids_v1 + local_tournament_snapshot_<id> (with updatedAtTs)
      storeMap.set('local_completed_tournament_ids_v1', JSON.stringify(['v6_snap_1', 'v7_new_1']));
      storeMap.set(
        'local_tournament_snapshot_v6_snap_1',
        JSON.stringify({
          _id: 'v6_snap_1',
          name: '   ',
          mode: 'fixed_pair_rr',
          status: 'finished',
          updatedAtTs: 1734900000000,
          players: [],
          rounds: []
        })
      );

      // Legacy source 2: local_completed_tournament_map_v2
      storeMap.set(
        'local_completed_tournament_map_v2',
        JSON.stringify({
          v6_map_2: {
            id: 'v6_map_2',
            name: '旧版 map 局',
            mode: 'squad_doubles',
            updatedAtTs: 1734800000000,
            players: [],
            matches: []
          }
        })
      );

      const history = tournamentStore.getCompletedHistory();
      expect(history.map((h) => h.id)).toEqual(['v7_new_1', 'v6_snap_1', 'v6_map_2']);
      expect(history[1].name).toBe('固搭循环');
      expect(history[1].finishedAt).toBe(1734900000000);
      expect(history[2].finishedAt).toBe(1734800000000);
      expect(storeMap.get('badminton_v7_legacy_history_migrated_v1')).toBe('"1"');

      // Verify > 30 history items retained up to 100
      const forty = Array.from({ length: 45 }, (_, idx) => ({
        ...v7Item,
        id: `hist_${idx}`,
        finishedAt: 1735000000000 - idx * 1000
      }));
      storeMap.set('badminton_v7_completed_history_v1', JSON.stringify(forty));
      tournamentStore.createDraftTournament({
        name: '第46局',
        mode: 'multi_rotate',
        courtCount: 1,
        roundsCount: 1
      });
      tournamentStore.startTournament();
      tournamentStore.finishTournamentNow();
      expect(tournamentStore.getCompletedHistory().length).toBe(46);

      // Simulate storage quota failure -> progressive trimming recovers
      maxAllowedLen = 3000;
      tournamentStore.createDraftTournament({
        name: '配额裁剪恢复局',
        mode: 'multi_rotate',
        courtCount: 1,
        roundsCount: 1
      });
      tournamentStore.startTournament();
      tournamentStore.finishTournamentNow();
      const afterTrim = tournamentStore.getCompletedHistory();
      expect(afterTrim.length).toBeGreaterThan(0);
      expect(afterTrim.length).toBeLessThan(46);
      expect(getLastStorageError()).toBeNull();

      // Permanent quota failure records lastStorageError
      forceFail = true;
      tournamentStore.flushPersist();
      expect(getLastStorageError()).toContain('QuotaExceededError');
      expect(tournamentStore.getLastStorageError()).toContain('QuotaExceededError');

      // Legacy migration under tight quota must return the exact trimmed slice persisted to storage
      forceFail = false;
      storeMap.clear();
      const legacyMap: Record<string, unknown> = {};
      for (let idx = 0; idx < 20; idx += 1) {
        legacyMap[`legacy_trim_${idx}`] = {
          id: `legacy_trim_${idx}`,
          name: `旧版配额裁剪局 ${idx}`,
          mode: 'multi_rotate',
          updatedAtTs: 1735000000000 - idx * 1000,
          players: [],
          matches: []
        };
      }
      storeMap.set('local_completed_tournament_map_v2', JSON.stringify(legacyMap));
      maxAllowedLen = 1400;
      const migratedTrimmed = tournamentStore.getCompletedHistory();
      const persistedRaw = JSON.parse(
        storeMap.get('badminton_v7_completed_history_v1') || '[]'
      ) as Array<{ id: string }>;
      expect(migratedTrimmed.length).toBeGreaterThan(0);
      expect(migratedTrimmed.length).toBeLessThan(20);
      expect(migratedTrimmed.map((item) => item.id)).toEqual(
        persistedRaw.map((item) => item.id)
      );
    } finally {
      g.localStorage = prevStorage;
    }
  });

  it('enforces pointsPerGame score caps for 11, 15, and 21 (with deuce to 30)', () => {
    // 11分制上限 11
    tournamentStore.createDraftTournament({
      name: '11分测试局',
      mode: 'multi_rotate',
      courtCount: 1,
      roundsCount: 1,
      pointsPerGame: 11
    });
    tournamentStore.startTournament();
    const m11 = tournamentStore.getState().matches[0].id;
    tournamentStore.updateMatchScore(m11, 15, 3);
    expect(tournamentStore.getState().matches[0].scoreA).toBe(11);
    expect(tournamentStore.getState().matches[0].scoreB).toBe(3);

    // 15分制上限 15
    tournamentStore.createDraftTournament({
      name: '15分测试局',
      mode: 'multi_rotate',
      courtCount: 1,
      roundsCount: 1,
      pointsPerGame: 15
    });
    tournamentStore.startTournament();
    const m15 = tournamentStore.getState().matches[0].id;
    tournamentStore.updateMatchScore(m15, 20, 12);
    expect(tournamentStore.getState().matches[0].scoreA).toBe(15);
    expect(tournamentStore.getState().matches[0].scoreB).toBe(12);

    // 21分制：未进入 20 平前上限 21；进入 20 平后放宽至 30 封顶
    tournamentStore.createDraftTournament({
      name: '21分测试局',
      mode: 'multi_rotate',
      courtCount: 1,
      roundsCount: 1,
      pointsPerGame: 21
    });
    tournamentStore.startTournament();
    const m21 = tournamentStore.getState().matches[0].id;
    tournamentStore.updateMatchScore(m21, 25, 18);
    expect(tournamentStore.getState().matches[0].scoreA).toBe(21);
    expect(tournamentStore.getState().matches[0].scoreB).toBe(18);

    // 对手到达 20 分（平分加赛）后可继续录到 22~30，并封顶 30
    tournamentStore.updateMatchScore(m21, 0, 2);
    tournamentStore.updateMatchScore(m21, 1, 0);
    expect(tournamentStore.getState().matches[0].scoreA).toBe(22);
    tournamentStore.updateMatchScore(m21, 12, 12);
    expect(tournamentStore.getState().matches[0].scoreA).toBe(30);
    expect(tournamentStore.getState().matches[0].scoreB).toBe(30);
  });
});
