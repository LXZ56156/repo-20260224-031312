import { describe, expect, it } from 'vitest';
import { generateModeSchedule, type DoublesMatch, type RosterPlayer } from './rotation';
import { analyzeScheduleFairness } from './scheduleFairness';

const P: RosterPlayer[] = Array.from({ length: 8 }, (_, idx) => ({
  id: `p${idx + 1}`,
  name: `球友${idx + 1}`,
  gender: idx % 2 === 0 ? 'male' : 'female'
}));

describe('scheduleFairness diagnostics', () => {
  it('handles empty player list cleanly', () => {
    const res = analyzeScheduleFairness([], []);
    expect(res.loadGap).toBe(0);
    expect(res.fairnessGrade).toBe('极佳');
    expect(res.playerLoads).toEqual([]);
  });

  it('evaluates balanced 8-player multi_rotate schedule accurately', () => {
    const matches = generateModeSchedule('multi_rotate', P, 2, 4, { preferMixedDoubles: true });
    const report = analyzeScheduleFairness(P, matches);
    expect(report.totalMatches).toBe(8);
    expect(report.minScheduled).toBe(4);
    expect(report.maxScheduled).toBe(4);
    expect(report.loadGap).toBe(0);
    expect(report.maxConsecutiveRounds).toBe(4);
    expect(report.playerLoads.length).toBe(8);
  });

  it('detects repeated partners and uneven load gap', () => {
    const skewed: DoublesMatch[] = [
      {
        id: 'm1',
        round: 1,
        court: 1,
        teamA: [P[0], P[1]],
        teamB: [P[2], P[3]],
        scoreA: 0,
        scoreB: 0,
        status: 'pending'
      },
      {
        id: 'm2',
        round: 2,
        court: 1,
        teamA: [P[0], P[1]], // repeated partner pair
        teamB: [P[2], P[4]],
        scoreA: 0,
        scoreB: 0,
        status: 'pending'
      }
    ];
    const report = analyzeScheduleFairness(P.slice(0, 5), skewed);
    expect(report.repeatedPartnerCount).toBe(1);
    expect(report.maxScheduled).toBe(2);
    expect(report.minScheduled).toBe(1);
    expect(report.loadGap).toBe(1);
    expect(report.fairnessGrade).toBe('良好');
  });
});
