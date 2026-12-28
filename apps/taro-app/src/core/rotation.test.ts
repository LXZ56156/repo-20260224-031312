import { describe, expect, it } from 'vitest';
import {
  computeSquadTotals,
  computeStandings,
  evaluateLobbyReadiness,
  generateDoublesSchedule,
  generateFixedPairSchedule,
  generateSquadDoublesSchedule,
  getRoundBenchPlayers,
  type RosterPlayer
} from './rotation';

const SAMPLE_PLAYERS: RosterPlayer[] = [
  { id: 'p1', name: '林子轩', gender: 'male', squad: 'A' },
  { id: 'p2', name: '陈思琪', gender: 'female', squad: 'A' },
  { id: 'p3', name: '阿杰', gender: 'male', squad: 'A' },
  { id: 'p4', name: '小周', gender: 'female', squad: 'A' },
  { id: 'p5', name: '老王', gender: 'male', squad: 'B' },
  { id: 'p6', name: '晓敏', gender: 'female', squad: 'B' },
  { id: 'p7', name: '大飞', gender: 'male', squad: 'B' },
  { id: 'p8', name: '佳佳', gender: 'female', squad: 'B' }
];

describe('generateDoublesSchedule', () => {
  it('balances play count across 8 players on 2 courts', () => {
    const matches = generateDoublesSchedule(SAMPLE_PLAYERS, 2, 4);
    expect(matches).toHaveLength(8);
    const counts = new Map<string, number>();
    for (const m of matches) {
      for (const p of [...m.teamA, ...m.teamB]) {
        counts.set(p.id, (counts.get(p.id) || 0) + 1);
      }
    }
    expect(Math.min(...counts.values())).toBe(4);
    expect(Math.max(...counts.values())).toBe(4);
  });

  it('produces zero duplicate partners for 8 players on 2 courts across 4 to 7 rounds', () => {
    for (const rounds of [4, 5, 6, 7]) {
      const matches = generateDoublesSchedule(SAMPLE_PLAYERS, 2, rounds);
      expect(matches).toHaveLength(rounds * 2);
      const seenPairs = new Set<string>();
      for (const m of matches) {
        const keyA = [m.teamA[0].id, m.teamA[1].id].sort().join('::');
        const keyB = [m.teamB[0].id, m.teamB[1].id].sort().join('::');
        expect(seenPairs.has(keyA)).toBe(false);
        expect(seenPairs.has(keyB)).toBe(false);
        seenPairs.add(keyA);
        seenPairs.add(keyB);
      }
      expect(seenPairs.size).toBe(rounds * 4);
    }
  });

  it('prefers gender-symmetric mixed doubles pairings when enabled', () => {
    const matches = generateDoublesSchedule(SAMPLE_PLAYERS.slice(0, 4), 1, 1, {
      preferMixedDoubles: true
    });
    expect(matches).toHaveLength(1);
    const m = matches[0];
    const malesA = m.teamA.filter((p) => p.gender === 'male').length;
    const malesB = m.teamB.filter((p) => p.gender === 'male').length;
    expect(malesA).toBe(malesB);
  });

  it('computes standings sorted by wins then pointDiff', () => {
    const matches = generateDoublesSchedule(SAMPLE_PLAYERS.slice(0, 4), 1, 1);
    matches[0].scoreA = 21;
    matches[0].scoreB = 14;
    matches[0].status = 'finished';

    const standings = computeStandings(SAMPLE_PLAYERS.slice(0, 4), matches);
    expect(standings[0].wins).toBe(1);
    expect(standings[0].pointDiff).toBe(7);
    expect(standings[3].losses).toBe(1);
    expect(standings[3].pointDiff).toBe(-7);
  });
});

describe('generateFixedPairSchedule', () => {
  it('keeps fixed partners intact across all round-robin rounds', () => {
    const matches = generateFixedPairSchedule(SAMPLE_PLAYERS, 2, 3);
    expect(matches).toHaveLength(6);

    const allowedPairs = new Set([
      'p1::p2',
      'p3::p4',
      'p5::p6',
      'p7::p8'
    ]);
    for (const m of matches) {
      const keyA = `${m.teamA[0].id}::${m.teamA[1].id}`;
      const keyB = `${m.teamB[0].id}::${m.teamB[1].id}`;
      expect(allowedPairs.has(keyA)).toBe(true);
      expect(allowedPairs.has(keyB)).toBe(true);
      expect(keyA).not.toBe(keyB);
    }
  });
});

describe('generateSquadDoublesSchedule', () => {
  it('strictly pits Squad A pairs against Squad B pairs and aggregates totals', () => {
    const matches = generateSquadDoublesSchedule(SAMPLE_PLAYERS, 2, 3);
    expect(matches).toHaveLength(6);

    for (const m of matches) {
      expect(m.teamA.every((p) => p.squad === 'A')).toBe(true);
      expect(m.teamB.every((p) => p.squad === 'B')).toBe(true);
    }

    matches[0].scoreA = 21;
    matches[0].scoreB = 16;
    matches[0].status = 'finished';
    matches[1].scoreA = 18;
    matches[1].scoreB = 21;
    matches[1].status = 'finished';

    const totals = computeSquadTotals(matches);
    expect(totals).toEqual({
      winsA: 1,
      winsB: 1,
      pointsA: 39,
      pointsB: 37,
      finishedMatches: 2
    });
  });
});

describe('getRoundBenchPlayers', () => {
  it('returns bench players for a round in original roster order', () => {
    const sixPlayers = SAMPLE_PLAYERS.slice(0, 6);
    const matches = generateDoublesSchedule(sixPlayers, 1, 2);
    const r1Matches = matches.filter((m) => m.round === 1);
    const activeIds = new Set(r1Matches.flatMap((m) => [...m.teamA, ...m.teamB]).map((p) => p.id));

    const bench = getRoundBenchPlayers(sixPlayers, matches, 1);
    expect(bench).toHaveLength(2);
    expect(bench.every((p) => !activeIds.has(p.id))).toBe(true);
    // Preserves original roster order
    const originalIndices = bench.map((p) => sixPlayers.findIndex((sp) => sp.id === p.id));
    expect(originalIndices[0]).toBeLessThan(originalIndices[1]);
  });

  it('returns empty array when all players are active and ignores canceled matches', () => {
    const matches = generateDoublesSchedule(SAMPLE_PLAYERS, 2, 1);
    expect(getRoundBenchPlayers(SAMPLE_PLAYERS, matches, 1)).toEqual([]);

    const canceled = matches.map((m, idx) => (idx === 0 ? { ...m, status: 'canceled' as const } : m));
    expect(getRoundBenchPlayers(SAMPLE_PLAYERS, canceled, 1)).toHaveLength(4);
  });
});

describe('evaluateLobbyReadiness', () => {
  it('marks lobby not ready when playerCount < 4', () => {
    const res = evaluateLobbyReadiness(3, 2, 4, 'multi_rotate');
    expect(res.ready).toBe(false);
    expect(res.activeCourts).toBe(0);
    expect(res.benchPerRound).toBe(3);
    expect(res.warning).toBe('至少需 4 人开赛');
  });

  it('warns when activeCourts < courtCount with >= 4 players', () => {
    const res = evaluateLobbyReadiness(6, 2, 4, 'multi_rotate');
    expect(res.ready).toBe(true);
    expect(res.activeCourts).toBe(1);
    expect(res.benchPerRound).toBe(2);
    expect(res.summary).toBe('已就绪 · 6人 · 1片场 · 每轮轮空2人');
    expect(res.warning).toBe('6人开1片场 · 满2片需8人');
  });

  it('returns clean summary without warning when all courts are full', () => {
    const full = evaluateLobbyReadiness(8, 2, 4, 'fixed_pair_rr');
    expect(full.ready).toBe(true);
    expect(full.activeCourts).toBe(2);
    expect(full.benchPerRound).toBe(0);
    expect(full.summary).toBe('已就绪 · 8人 · 2片场');
    expect(full.warning).toBeUndefined();

    const withBench = evaluateLobbyReadiness(10, 2, 4, 'squad_doubles');
    expect(withBench.ready).toBe(true);
    expect(withBench.activeCourts).toBe(2);
    expect(withBench.benchPerRound).toBe(2);
    expect(withBench.summary).toBe('已就绪 · 10人 · 2片场 · 每轮轮空2人');
    expect(withBench.warning).toBeUndefined();
  });
});
