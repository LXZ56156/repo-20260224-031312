import { describe, expect, it } from 'vitest';
import {
  computeSquadTotals,
  computeStandings,
  evaluateLobbyReadiness,
  generateDoublesSchedule,
  generateFixedPairSchedule,
  generateModeSchedule,
  generateSquadDoublesSchedule,
  getFixedPairPartition,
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
    expect(res.summary).toBe('已就绪 · 6人 · 1片场地 · 每轮轮空2人');
    expect(res.warning).toBe('6人开1片场地 · 满2片需8人');
  });

  it('returns clean summary without warning when all courts are full', () => {
    const full = evaluateLobbyReadiness(8, 2, 4, 'fixed_pair_rr');
    expect(full.ready).toBe(true);
    expect(full.activeCourts).toBe(2);
    expect(full.benchPerRound).toBe(0);
    expect(full.summary).toBe('已就绪 · 8人 · 2片场地');
    expect(full.warning).toBeUndefined();

    const withBench = evaluateLobbyReadiness(10, 2, 4, 'squad_doubles');
    expect(withBench.ready).toBe(true);
    expect(withBench.activeCourts).toBe(2);
    expect(withBench.benchPerRound).toBe(2);
    expect(withBench.summary).toBe('已就绪 · 10人 · 2片场地 · 每轮轮空2人');
    expect(withBench.warning).toBeUndefined();
  });

  it('validates squad_doubles team balance and fixed_pair_rr odd player bye', () => {
    const imbalancedNotReady: RosterPlayer[] = [
      { id: 's1', name: '甲', gender: 'male', squad: 'A' },
      { id: 's2', name: '乙', gender: 'male', squad: 'A' },
      { id: 's3', name: '丙', gender: 'male', squad: 'A' },
      { id: 's4', name: '丁', gender: 'female', squad: 'B' }
    ];
    const blocked = evaluateLobbyReadiness(4, 1, 4, 'squad_doubles', imbalancedNotReady);
    expect(blocked.ready).toBe(false);
    expect(blocked.warning).toContain('每队至少需 2 人');

    const unevenSquad: RosterPlayer[] = [
      { id: 's1', name: '甲', gender: 'male', squad: 'A' },
      { id: 's2', name: '乙', gender: 'male', squad: 'A' },
      { id: 's3', name: '丙', gender: 'male', squad: 'A' },
      { id: 's4', name: '丁', gender: 'male', squad: 'A' },
      { id: 's5', name: '戊', gender: 'female', squad: 'A' },
      { id: 's6', name: '己', gender: 'female', squad: 'B' },
      { id: 's7', name: '庚', gender: 'female', squad: 'B' },
      { id: 's8', name: '辛', gender: 'female', squad: 'B' }
    ];
    const unevenRes = evaluateLobbyReadiness(8, 2, 4, 'squad_doubles', unevenSquad);
    expect(unevenRes.ready).toBe(true);
    expect(unevenRes.activeCourts).toBe(1);
    expect(unevenRes.warning).toContain('人数不均');

    const oddPlayers = SAMPLE_PLAYERS.slice(0, 7);
    const oddFixed = evaluateLobbyReadiness(7, 2, 4, 'fixed_pair_rr', oddPlayers);
    expect(oddFixed.ready).toBe(true);
    expect(oddFixed.warning).toContain('大飞');
    expect(oddFixed.warning).toContain('轮空');

    const partition = getFixedPairPartition(oddPlayers);
    expect(partition.pairs).toHaveLength(3);
    expect(partition.unpairedPlayer?.id).toBe('p7');
  });

  it('ignores non-finite scores in computeSquadTotals', () => {
    const matches = generateSquadDoublesSchedule(SAMPLE_PLAYERS, 2, 1);
    matches[0].scoreA = Number.NaN;
    matches[0].scoreB = 15;
    matches[0].status = 'finished';
    matches[1].scoreA = 21;
    matches[1].scoreB = 17;
    matches[1].status = 'finished';
    expect(computeSquadTotals(matches)).toEqual({
      winsA: 1,
      winsB: 0,
      pointsA: 21,
      pointsB: 17,
      finishedMatches: 1
    });
  });

  it('optimizes 8-player 2-court mixed doubles and avoids mechanical round 8 repeat of round 1', () => {
    const mixed7 = generateDoublesSchedule(SAMPLE_PLAYERS, 2, 7, { preferMixedDoubles: true });
    expect(mixed7).toHaveLength(14);
    // Rounds 1..4 should be 100% pure mixed doubles (1M1F vs 1M1F)
    const first4Rounds = mixed7.filter((m) => m.round <= 4);
    for (const m of first4Rounds) {
      expect(m.teamA.filter((p) => p.gender === 'male')).toHaveLength(1);
      expect(m.teamB.filter((p) => p.gender === 'male')).toHaveLength(1);
    }
    // Zero duplicate partners across all 7 rounds
    const pairs7 = new Set<string>();
    for (const m of mixed7) {
      pairs7.add([m.teamA[0].id, m.teamA[1].id].sort().join('::'));
      pairs7.add([m.teamB[0].id, m.teamB[1].id].sort().join('::'));
    }
    expect(pairs7.size).toBe(28);

    // Round 8 must not mechanically repeat round 1 (both with and without preferMixedDoubles)
    const roundSig = (ms: typeof mixed7, round: number) =>
      ms
        .filter((m) => m.round === round)
        .map((m) => {
          const a = [m.teamA[0].id, m.teamA[1].id].sort().join('+');
          const b = [m.teamB[0].id, m.teamB[1].id].sort().join('+');
          return [a, b].sort().join('v');
        })
        .sort()
        .join('|');

    const eightPlain = generateDoublesSchedule(SAMPLE_PLAYERS, 2, 8);
    expect(roundSig(eightPlain, 8)).not.toBe(roundSig(eightPlain, 1));

    const eightMixed = generateDoublesSchedule(SAMPLE_PLAYERS, 2, 8, { preferMixedDoubles: true });
    expect(roundSig(eightMixed, 8)).not.toBe(roundSig(eightMixed, 1));
  });

  it('offsets round numbers and guarantees collision-free IDs when existingMatches is provided', () => {
    for (const mode of ['multi_rotate', 'fixed_pair_rr', 'squad_doubles'] as const) {
      const first2 = generateModeSchedule(mode, SAMPLE_PLAYERS, 2, 2);
      const next2 = generateModeSchedule(mode, SAMPLE_PLAYERS, 2, 2, {
        existingMatches: first2
      });
      expect(next2.map((m) => m.round)).toEqual([3, 3, 4, 4]);
      const allIds = new Set([...first2, ...next2].map((m) => m.id));
      expect(allIds.size).toBe(first2.length + next2.length);
    }
  });
});
