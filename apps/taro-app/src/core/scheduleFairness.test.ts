import { describe, expect, it } from 'vitest';
import { generateModeSchedule, type DoublesMatch, type RosterPlayer } from './rotation';
import { analyzeScheduleFairness } from './scheduleFairness';

const P: RosterPlayer[] = Array.from({ length: 8 }, (_, idx) => ({
  id: `p${idx + 1}`,
  name: `球友${idx + 1}`,
  gender: idx % 2 === 0 ? 'male' : 'female'
}));

describe('scheduleFairness diagnostics', () => {
  it('handles empty player list or zero matches cleanly as 待排阵', () => {
    const res = analyzeScheduleFairness([], []);
    expect(res.loadGap).toBe(0);
    expect(res.fairnessGrade).toBe('待排阵');
    expect(res.playerLoads).toEqual([]);

    const noMatches = analyzeScheduleFairness(P, []);
    expect(noMatches.fairnessGrade).toBe('待排阵');
    expect(noMatches.playerLoads).toHaveLength(8);
  });

  it('evaluates balanced 8-player multi_rotate schedule accurately', () => {
    const matches = generateModeSchedule('multi_rotate', P, 2, 4, { preferMixedDoubles: true });
    const report = analyzeScheduleFairness(P, matches);
    expect(report.totalMatches).toBe(8);
    expect(report.minScheduled).toBe(4);
    expect(report.maxScheduled).toBe(4);
    expect(report.loadGap).toBe(0);
    expect(report.maxConsecutiveRounds).toBe(4);
    expect(report.fairnessGrade).toBe('极佳');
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

  it('downgrades schedules with excessive consecutive rounds when bench players exist', () => {
    const six = P.slice(0, 6);
    // p1 plays 4 straight rounds (rounds 1..4) while others rotate -> loadGap <= 1 but maxConsecutive = 4
    const consecutiveHeavy: DoublesMatch[] = [
      { id: 'c1', round: 1, court: 1, teamA: [six[0], six[1]], teamB: [six[2], six[3]], scoreA: 0, scoreB: 0, status: 'pending' },
      { id: 'c2', round: 2, court: 1, teamA: [six[0], six[4]], teamB: [six[5], six[1]], scoreA: 0, scoreB: 0, status: 'pending' },
      { id: 'c3', round: 3, court: 1, teamA: [six[0], six[2]], teamB: [six[4], six[5]], scoreA: 0, scoreB: 0, status: 'pending' },
      { id: 'c4', round: 4, court: 1, teamA: [six[0], six[3]], teamB: [six[1], six[2]], scoreA: 0, scoreB: 0, status: 'pending' }
    ];
    const report = analyzeScheduleFairness(six, consecutiveHeavy);
    expect(report.maxConsecutiveRounds).toBe(4);
    expect(report.fairnessGrade).toBe('可微调');
  });

  it('does not penalize fixed_pair_rr mode for repeated fixed partners', () => {
    const fixedMatches = generateModeSchedule('fixed_pair_rr', P, 2, 3);
    const report = analyzeScheduleFairness(P, fixedMatches, 'fixed_pair_rr');
    expect(report.repeatedPartnerCount).toBeGreaterThan(0);
    expect(report.loadGap).toBe(0);
    expect(report.fairnessGrade).toBe('极佳');
  });
});
