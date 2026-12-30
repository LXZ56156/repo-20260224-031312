import { describe, expect, it } from 'vitest';
import { buildTournamentPosterData } from './posterModel';
import type { PlayerStanding } from './rotation';

const MOCK_STANDINGS: PlayerStanding[] = [
  {
    player: { id: 'p1', name: '林子轩', gender: 'male' },
    wins: 3,
    losses: 0,
    pointsFor: 63,
    pointsAgainst: 48,
    pointDiff: 15,
    played: 3,
    winRate: 1
  },
  {
    player: { id: 'p2', name: '陈思琪', gender: 'female' },
    wins: 2,
    losses: 1,
    pointsFor: 58,
    pointsAgainst: 52,
    pointDiff: 6,
    played: 3,
    winRate: 2 / 3
  },
  {
    player: { id: 'p3', name: '阿杰', gender: 'male' },
    wins: 1,
    losses: 2,
    pointsFor: 50,
    pointsAgainst: 56,
    pointDiff: -6,
    played: 3,
    winRate: 1 / 3
  },
  {
    player: { id: 'p4', name: '小周', gender: 'female' },
    wins: 0,
    losses: 3,
    pointsFor: 45,
    pointsAgainst: 60,
    pointDiff: -15,
    played: 3,
    winRate: 0
  }
];

describe('posterModel', () => {
  it('builds structured podium and top rows with signed diffs', () => {
    const data = buildTournamentPosterData({
      name: '周六晚佛山羽协双打局',
      modeLabel: '多人轮转',
      pointsPerGame: 21,
      courtCount: 2,
      finishedMatches: 6,
      totalMatches: 6,
      standings: MOCK_STANDINGS
    });

    expect(data.podium).toHaveLength(3);
    expect(data.podium[0]).toMatchObject({
      rank: 1,
      badge: '冠军 #1',
      name: '林子轩',
      recordLabel: '3胜0负',
      diffLabel: '+15'
    });
    expect(data.podium[1].badge).toBe('亚军 #2');
    expect(data.podium[2].badge).toBe('季军 #3');
    expect(data.rows).toHaveLength(4);
    expect(data.totalPlayers).toBe(4);
    expect(data.omittedCount).toBe(0);
    expect(data.rows[3]).toMatchObject({
      rank: 4,
      recordLabel: '0-3',
      diffLabel: '-15',
      positive: false
    });
    expect(data.squadBanner).toBeUndefined();
    expect(data.footerNote).toBe('羽球轮转助手 · 战报归档');
    expect(data.footerNote.toLowerCase()).not.toContain('v7');
  });

  it('includes squad banner when squadTotals is provided', () => {
    const data = buildTournamentPosterData({
      name: '红蓝对抗赛',
      modeLabel: '小队双打',
      pointsPerGame: 15,
      courtCount: 2,
      finishedMatches: 4,
      totalMatches: 4,
      standings: MOCK_STANDINGS,
      squadTotals: { winsA: 3, winsB: 1, pointsA: 57, pointsB: 45, finishedMatches: 4 },
      updatedAtLabel: '12-14 已完赛'
    });

    expect(data.squadBanner).toContain('红队 3 胜');
    expect(data.squadBanner).toContain('蓝队 1 胜');
    expect(data.footerNote).toBe('羽球轮转助手 · 12-14 已完赛');
    expect(data.footerNote.toLowerCase()).not.toContain('v7');
  });

  it('caps poster rows at 12 entries and reports totalPlayers and omittedCount', () => {
    const bigStandings: PlayerStanding[] = Array.from({ length: 16 }, (_, idx) => ({
      player: { id: `p${idx}`, name: `球友${idx + 1}`, gender: 'male' },
      wins: 16 - idx,
      losses: idx,
      pointsFor: 100,
      pointsAgainst: 90,
      pointDiff: 10 - idx,
      played: 16,
      winRate: (16 - idx) / 16
    }));
    const data = buildTournamentPosterData({
      name: '16人大型交流赛',
      modeLabel: '多人轮转',
      pointsPerGame: 21,
      courtCount: 4,
      finishedMatches: 24,
      totalMatches: 24,
      standings: bigStandings
    });
    expect(data.rows).toHaveLength(12);
    expect(data.totalPlayers).toBe(16);
    expect(data.omittedCount).toBe(4);
  });

  it('returns empty podium when finishedMatches is 0 and computes tied competition ranks accurately', () => {
    const zeroDone = buildTournamentPosterData({
      name: '   ',
      modeLabel: '多人轮转',
      pointsPerGame: 21,
      courtCount: 2,
      finishedMatches: 0,
      totalMatches: 8,
      standings: MOCK_STANDINGS
    });
    expect(zeroDone.title).toBe('羽球双打战报');
    expect(zeroDone.subtitle).toBe('多人轮转 · 21分制 · 2片场地');
    expect(zeroDone.statsLine).toContain('0/8 局');
    expect(zeroDone.podium).toEqual([]);

    const tiedStandings: PlayerStanding[] = [
      { ...MOCK_STANDINGS[0], wins: 2, losses: 1, pointsFor: 60, pointsAgainst: 50, pointDiff: 10 },
      { ...MOCK_STANDINGS[1], wins: 2, losses: 1, pointsFor: 60, pointsAgainst: 50, pointDiff: 10 },
      { ...MOCK_STANDINGS[2], wins: 1, losses: 2, pointsFor: 50, pointsAgainst: 56, pointDiff: -6 },
      { ...MOCK_STANDINGS[3], wins: 0, losses: 3, pointsFor: 45, pointsAgainst: 60, pointDiff: -15 }
    ];
    const tiedPoster = buildTournamentPosterData({
      name: '并列榜测试',
      modeLabel: '多人轮转',
      pointsPerGame: 21,
      courtCount: 2,
      finishedMatches: 4,
      totalMatches: 4,
      standings: tiedStandings
    });
    expect(tiedPoster.rows.map((r) => [r.rank, Boolean(r.tied)])).toEqual([
      [1, true],
      [1, true],
      [3, false],
      [4, false]
    ]);
    expect(tiedPoster.podium.map((p) => [p.rank, Boolean(p.tied), p.badge])).toEqual([
      [1, true, '并列冠军 #1'],
      [1, true, '并列冠军 #1'],
      [3, false, '季军 #3']
    ]);
  });
});
