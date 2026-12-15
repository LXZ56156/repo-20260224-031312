import { describe, expect, it } from 'vitest';
import { calculateAA } from './aaCalc';
import { generateModeSchedule, type RosterPlayer } from './rotation';
import { analyzeScheduleFairness } from './scheduleFairness';
import { computeWaterBalances } from './waterCalc';

describe('stress & mathematical invariants', () => {
  it('generates valid conflict-free 24-player 4-court schedule with balanced fairness', () => {
    const players: RosterPlayer[] = Array.from({ length: 24 }, (_, idx) => ({
      id: `p_${idx + 1}`,
      name: `球友${idx + 1}`,
      gender: idx % 2 === 0 ? 'male' : 'female',
      squad: idx < 12 ? 'A' : 'B'
    }));

    const matches = generateModeSchedule('multi_rotate', players, 4, 6, {
      preferMixedDoubles: true
    });
    expect(matches.length).toBe(24);

    // Every round must have 4 distinct matches with 16 distinct players (zero double-booking)
    for (let r = 1; r <= 6; r += 1) {
      const roundMatches = matches.filter((m) => m.round === r);
      expect(roundMatches.length).toBe(4);
      const seen = new Set<string>();
      for (const m of roundMatches) {
        for (const p of [...m.teamA, ...m.teamB]) {
          expect(seen.has(p.id)).toBe(false);
          seen.add(p.id);
        }
      }
      expect(seen.size).toBe(16);
    }

    const fairness = analyzeScheduleFairness(players, matches);
    expect(fairness.loadGap).toBeLessThanOrEqual(1);
    expect(['极佳', '良好', '可微调']).toContain(fairness.fairnessGrade);
    expect(fairness.playerLoads).toHaveLength(24);
  });

  it('maintains strict cent conservation in AA calc across 1..24 members and non-divisible amounts', () => {
    for (let count = 1; count <= 24; count += 1) {
      const res = calculateAA({
        courtFeeYuan: '257.89',
        shuttleFeeYuan: '93.17',
        extraFeeYuan: '11.03',
        anonymousCount: count,
        payerId: 'p_1'
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.shareSumCents).toBe(res.totalCents);
        expect(res.netSumCents).toBe(0);
      }
    }
  });

  it('preserves water ledger zero-sum safety even with duplicate or overlapping IDs', () => {
    const players = [
      { id: 'p1', name: '林子轩' },
      { id: 'p2', name: '陈思琪' },
      { id: 'p3', name: '阿杰' },
      { id: 'p4', name: '小周' }
    ];
    const rows = computeWaterBalances(players, [
      {
        id: 'w1',
        winners: ['p1', 'p1', 'p2'],
        losers: ['p3', 'p4', 'p4'],
        stake: 2,
        createdAt: 1
      },
      {
        id: 'w2',
        winners: ['p1', 'p3'],
        losers: ['p3', 'p2'], // p3 overlaps both sides -> must be skipped safely
        stake: Number.NaN,
        createdAt: 2
      }
    ]);
    const totalNet = rows.reduce((s, r) => s + r.netBottles, 0);
    expect(totalNet).toBe(0);
    expect(rows.find((r) => r.id === 'p1')?.netBottles).toBe(3);
  });
});
