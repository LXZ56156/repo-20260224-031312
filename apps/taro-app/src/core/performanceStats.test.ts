import { describe, expect, it } from 'vitest';
import {
  computePersonalPerformance,
  formatPerformanceShareText,
  type CompletedTournamentSnapshot
} from './performanceStats';
import type { RosterPlayer } from './rotation';

const P: RosterPlayer[] = [
  { id: 'p1', name: '林子轩', gender: 'male' },
  { id: 'p2', name: '陈思琪', gender: 'female' },
  { id: 'p3', name: '阿杰', gender: 'male' },
  { id: 'p4', name: '小周', gender: 'female' }
];

const NOW = 1_760_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

const SNAPSHOTS: CompletedTournamentSnapshot[] = [
  {
    id: 't_recent',
    name: '周六晚球局',
    mode: 'multi_rotate',
    modeLabel: '多人轮转',
    courtCount: 1,
    pointsPerGame: 21,
    finishedAt: NOW - 2 * DAY,
    updatedAtLabel: '12-12 已完赛',
    players: P,
    matches: [
      {
        id: 'm1',
        round: 1,
        court: 1,
        teamA: [P[0], P[1]],
        teamB: [P[2], P[3]],
        scoreA: 21,
        scoreB: 15,
        status: 'finished'
      },
      {
        id: 'm2',
        round: 2,
        court: 1,
        teamA: [P[0], P[2]],
        teamB: [P[1], P[3]],
        scoreA: 21,
        scoreB: 19,
        status: 'finished'
      },
      {
        id: 'm3',
        round: 3,
        court: 1,
        teamA: [P[0], P[1]],
        teamB: [P[2], P[3]],
        scoreA: 18,
        scoreB: 18, // tie should be skipped
        status: 'finished'
      }
    ]
  },
  {
    id: 't_old',
    name: '上月秋日赛',
    mode: 'fixed_pair_rr',
    modeLabel: '固搭循环',
    courtCount: 1,
    pointsPerGame: 21,
    finishedAt: NOW - 45 * DAY,
    updatedAtLabel: '10-28 已完赛',
    players: P,
    matches: [
      {
        id: 'm4',
        round: 1,
        court: 1,
        teamA: [P[0], P[3]],
        teamB: [P[1], P[2]],
        scoreA: 16,
        scoreB: 21,
        status: 'finished'
      }
    ]
  }
];

describe('performanceStats', () => {
  it('returns zeroed stats on empty snapshots or unknown player', () => {
    const empty = computePersonalPerformance([], '林子轩', 'all', NOW);
    expect(empty.matchesPlayed).toBe(0);
    expect(empty.winRate).toBe(0);
    expect(empty.currentStreak).toEqual({ type: 'none', count: 0 });
    expect(empty.partnerSynergy).toEqual([]);

    const missing = computePersonalPerformance(SNAPSHOTS, '不存在的球友', 'all', NOW);
    expect(missing.tournamentsCompleted).toBe(0);
    expect(missing.matchesPlayed).toBe(0);
  });

  it('computes all-time stats, streaks, and partner synergy accurately', () => {
    const stats = computePersonalPerformance(SNAPSHOTS, '林子轩', 'all', NOW);
    expect(stats.tournamentsCompleted).toBe(2);
    expect(stats.matchesPlayed).toBe(3); // tie skipped
    expect(stats.wins).toBe(2);
    expect(stats.losses).toBe(1);
    expect(stats.winRate).toBeCloseTo(2 / 3, 4);
    expect(stats.pointDiff).toBe(6 + 2 - 5); // +3
    expect(stats.avgPointDiff).toBe(1);
    expect(stats.currentStreak).toEqual({ type: 'win', count: 2 });
    expect(stats.bestWinStreak).toBe(2);
    expect(stats.last10.results).toEqual([true, true, false]);
    expect(stats.partnerSynergy[0].partnerName).toBe('陈思琪');
    expect(stats.partnerSynergy[0].winRate).toBe(1);
  });

  it('filters correctly by last_30_days window', () => {
    const stats = computePersonalPerformance(SNAPSHOTS, '林子轩', 'last_30_days', NOW);
    expect(stats.tournamentsCompleted).toBe(1);
    expect(stats.matchesPlayed).toBe(2);
    expect(stats.wins).toBe(2);
    expect(stats.losses).toBe(0);
    expect(stats.winRate).toBe(1);
  });

  it('formats shareable WeChat performance text', () => {
    const stats = computePersonalPerformance(SNAPSHOTS, '林子轩', 'last_30_days', NOW);
    const text = formatPerformanceShareText(stats);
    expect(text).toContain('林子轩');
    expect(text).toContain('近 30 天');
    expect(text).toContain('100%');
    expect(text).toContain('陈思琪');
  });

  it('ranks high-sample consistent partners ahead of 1-game 100% flukes via smoothed confidence', () => {
    const snap: CompletedTournamentSnapshot = {
      id: 't_synergy',
      name: '周六搭档检验局',
      mode: 'multi_rotate',
      modeLabel: '多人轮转',
      courtCount: 1,
      pointsPerGame: 21,
      finishedAt: NOW - DAY,
      updatedAtLabel: '12-13 已完赛',
      players: P,
      matches: [
        // 1 game, 100% (+6) with 阿杰
        { id: 's1', round: 1, court: 1, teamA: [P[0], P[2]], teamB: [P[1], P[3]], scoreA: 21, scoreB: 15, status: 'finished' },
        // 5 games, 4 wins 1 loss (80%, +14) with 陈思琪
        { id: 's2', round: 2, court: 1, teamA: [P[0], P[1]], teamB: [P[2], P[3]], scoreA: 21, scoreB: 16, status: 'finished' },
        { id: 's3', round: 3, court: 1, teamA: [P[0], P[1]], teamB: [P[2], P[3]], scoreA: 21, scoreB: 17, status: 'finished' },
        { id: 's4', round: 4, court: 1, teamA: [P[0], P[1]], teamB: [P[2], P[3]], scoreA: 21, scoreB: 18, status: 'finished' },
        { id: 's5', round: 5, court: 1, teamA: [P[0], P[1]], teamB: [P[2], P[3]], scoreA: 21, scoreB: 17, status: 'finished' },
        { id: 's6', round: 6, court: 1, teamA: [P[0], P[1]], teamB: [P[2], P[3]], scoreA: 19, scoreB: 21, status: 'finished' }
      ]
    };

    const stats = computePersonalPerformance([snap], '林子轩', 'all', NOW);
    expect(stats.partnerSynergy[0].partnerName).toBe('陈思琪');
    expect(stats.partnerSynergy[0].matches).toBe(5);
    expect(stats.partnerSynergy[0].pointDiff).toBe(14);
    expect(stats.partnerSynergy[1].partnerName).toBe('阿杰');
    expect(stats.partnerSynergy[1].matches).toBe(1);
  });

  it('computes clutchWins (diff <= 2) and topRival (>= 2 games, lowest winRate, tie-break by games)', () => {
    const snap: CompletedTournamentSnapshot = {
      id: 't_clutch_rival',
      name: '宿敌与险胜局',
      mode: 'multi_rotate',
      modeLabel: '多人轮转',
      courtCount: 1,
      pointsPerGame: 21,
      finishedAt: NOW - DAY,
      updatedAtLabel: '12-13 已完赛',
      players: P,
      matches: [
        // Clutch win (+2) vs 陈思琪 & 小周
        { id: 'c1', round: 1, court: 1, teamA: [P[0], P[2]], teamB: [P[1], P[3]], scoreA: 21, scoreB: 19, status: 'finished' },
        // Clutch win (+1) vs 陈思琪 & 小周
        { id: 'c2', round: 2, court: 1, teamA: [P[0], P[2]], teamB: [P[1], P[3]], scoreA: 22, scoreB: 21, status: 'finished' },
        // Loss vs 陈思琪 & 阿杰
        { id: 'c3', round: 3, court: 1, teamA: [P[0], P[3]], teamB: [P[1], P[2]], scoreA: 17, scoreB: 21, status: 'finished' },
        // Loss vs 陈思琪 & 阿杰
        { id: 'c4', round: 4, court: 1, teamA: [P[0], P[3]], teamB: [P[1], P[2]], scoreA: 19, scoreB: 21, status: 'finished' },
        // Loss vs 阿杰 & 小周 -> 阿杰: 3 games, 0 wins (0%); 陈思琪: 4 games, 2 wins (50%); 小周: 3 games, 2 wins (66.7%)
        { id: 'c5', round: 5, court: 1, teamA: [P[0], P[1]], teamB: [P[2], P[3]], scoreA: 15, scoreB: 21, status: 'finished' }
      ]
    };

    const stats = computePersonalPerformance([snap], '林子轩', 'all', NOW);
    expect(stats.clutchWins).toBe(2);
    expect(stats.topRival).toEqual({
      name: '阿杰',
      games: 3,
      wins: 0,
      winRate: 0
    });

    // Empty case returns clutchWins: 0 and topRival: null
    const empty = computePersonalPerformance([], '林子轩', 'all', NOW);
    expect(empty.clutchWins).toBe(0);
    expect(empty.topRival).toBeNull();
  });

  it('breaks topRival winRate ties by more games played', () => {
    const P5: RosterPlayer[] = [
      ...P,
      { id: 'p5', name: '老王', gender: 'male' }
    ];
    const snap: CompletedTournamentSnapshot = {
      id: 't_rival_tie',
      name: '平局场次测试',
      mode: 'multi_rotate',
      modeLabel: '多人轮转',
      courtCount: 1,
      pointsPerGame: 21,
      finishedAt: NOW - DAY,
      updatedAtLabel: '12-13 已完赛',
      players: P5,
      matches: [
        // 3 losses vs 老王 (0/3 = 0%), 2 losses vs 小周 (0/2 = 0%), 1 loss vs 陈思琪 (ignored < 2)
        { id: 'r1', round: 1, court: 1, teamA: [P5[0], P5[2]], teamB: [P5[4], P5[3]], scoreA: 15, scoreB: 21, status: 'finished' },
        { id: 'r2', round: 2, court: 1, teamA: [P5[0], P5[2]], teamB: [P5[4], P5[3]], scoreA: 16, scoreB: 21, status: 'finished' },
        { id: 'r3', round: 3, court: 1, teamA: [P5[0], P5[2]], teamB: [P5[4], P5[1]], scoreA: 14, scoreB: 21, status: 'finished' }
      ]
    };

    const stats = computePersonalPerformance([snap], '林子轩', 'all', NOW);
    expect(stats.topRival).toEqual({
      name: '老王',
      games: 3,
      wins: 0,
      winRate: 0
    });
  });

  it('aggregates partners and rivals by stable id, excludes self strictly, and formats streak spacing', () => {
    const snap1: CompletedTournamentSnapshot = {
      id: 't_id_agg_1',
      name: '场次一',
      mode: 'multi_rotate',
      modeLabel: '多人轮转',
      courtCount: 1,
      pointsPerGame: 21,
      finishedAt: NOW - 2 * DAY,
      updatedAtLabel: '12-10 已完赛',
      players: [],
      matches: [
        {
          id: 'm1',
          round: 1,
          court: 1,
          teamA: [
            { id: 'openid_me', name: '我旧昵称', gender: 'male' },
            { id: 'uid_partner', name: '搭档旧名', gender: 'female' }
          ],
          teamB: [
            { id: 'uid_rival', name: '对手旧名', gender: 'male' },
            { id: 'openid_me', name: '我旧昵称', gender: 'male' } // corrupted self in opponent slot
          ],
          scoreA: 15,
          scoreB: 21,
          status: 'finished'
        }
      ]
    };
    const snap2: CompletedTournamentSnapshot = {
      id: 't_id_agg_2',
      name: '场次二',
      mode: 'multi_rotate',
      modeLabel: '多人轮转',
      courtCount: 1,
      pointsPerGame: 21,
      finishedAt: NOW - DAY,
      updatedAtLabel: '12-11 已完赛',
      players: [],
      matches: [
        {
          id: 'm2',
          round: 1,
          court: 1,
          teamA: [
            { id: 'openid_me', name: '我新昵称', gender: 'male' },
            { id: 'uid_partner', name: '搭档新名', gender: 'female' }
          ],
          teamB: [
            { id: 'uid_rival', name: '对手新名', gender: 'male' },
            { id: 'tp_0', name: '路人甲', gender: 'female' }
          ],
          scoreA: 18,
          scoreB: 21,
          status: 'finished'
        }
      ]
    };

    const stats = computePersonalPerformance([snap1, snap2], '我新昵称', 'all', NOW, 'openid_me');
    expect(stats.partnerSynergy).toHaveLength(1);
    expect(stats.partnerSynergy[0].matches).toBe(2);
    expect(stats.topRival).toMatchObject({ games: 2, wins: 0 });
    expect(stats.currentStreak).toEqual({ type: 'loss', count: 2 });

    const text = formatPerformanceShareText(stats);
    expect(text).toContain('2 连败');

    const winText = formatPerformanceShareText(
      computePersonalPerformance(SNAPSHOTS, '林子轩', 'last_30_days', NOW)
    );
    expect(winText).toContain('2 连胜');
  });
});
