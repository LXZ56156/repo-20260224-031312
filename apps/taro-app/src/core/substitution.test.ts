import { describe, expect, it } from 'vitest';
import type { DoublesMatch, RosterPlayer } from './rotation';
import {
  getBenchPlayersForMatch,
  substitutePlayerInMatches,
  swapMatchPartners
} from './substitution';

const P: RosterPlayer[] = [
  { id: 'p1', name: '林子轩', gender: 'male' },
  { id: 'p2', name: '陈思琪', gender: 'female' },
  { id: 'p3', name: '阿杰', gender: 'male' },
  { id: 'p4', name: '小周', gender: 'female' },
  { id: 'p5', name: '老王', gender: 'male' },
  { id: 'p6', name: '晓敏', gender: 'female' }
];

const MATCHES: DoublesMatch[] = [
  {
    id: 'm1',
    round: 1,
    court: 1,
    teamA: [P[0], P[1]],
    teamB: [P[2], P[3]],
    scoreA: 21,
    scoreB: 17,
    status: 'finished'
  },
  {
    id: 'm2',
    round: 2,
    court: 1,
    teamA: [P[0], P[2]],
    teamB: [P[1], P[3]],
    scoreA: 5,
    scoreB: 4,
    status: 'playing'
  },
  {
    id: 'm3',
    round: 3,
    court: 1,
    teamA: [P[0], P[4]],
    teamB: [P[2], P[5]],
    scoreA: 0,
    scoreB: 0,
    status: 'pending'
  }
];

describe('substitution core logic', () => {
  it('swaps partners in an unfinished match and refuses finished matches', () => {
    const res1 = swapMatchPartners(MATCHES, 'm1');
    expect(res1.swapped).toBe(false);
    expect(res1.matches[0].teamA[1].id).toBe('p2');

    const res2 = swapMatchPartners(MATCHES, 'm2');
    expect(res2.swapped).toBe(true);
    expect(res2.matches[1].teamA.map((p) => p.id)).toEqual(['p1', 'p4']);
    expect(res2.matches[1].teamB.map((p) => p.id)).toEqual(['p2', 'p3']);
  });

  it('substitutes a player in a single match without altering finished or other matches', () => {
    const res = substitutePlayerInMatches(MATCHES, 'p1', P[4], 'single_match', 'm2');
    expect(res.updatedCount).toBe(1);
    expect(res.skippedCount).toBe(0);
    expect(res.matches[0].teamA[0].id).toBe('p1'); // finished untouched
    expect(res.matches[1].teamA[0].id).toBe('p5'); // replaced in m2
    expect(res.matches[2].teamA[0].id).toBe('p1'); // untouched in m3
  });

  it('substitutes across all unfinished matches and skips matches where newPlayer already plays', () => {
    // Replace p1 with p5 across all unfinished: m2 gets updated, m3 already has p5 so skipped!
    const res = substitutePlayerInMatches(MATCHES, 'p1', P[4], 'all_unfinished');
    expect(res.updatedCount).toBe(1);
    expect(res.skippedCount).toBe(1);
    expect(res.matches[0].teamA[0].id).toBe('p1'); // finished untouched
    expect(res.matches[1].teamA[0].id).toBe('p5');
    expect(res.matches[2].teamA[0].id).toBe('p1'); // skipped due to collision
  });

  it('returns exact bench players not on court', () => {
    const bench = getBenchPlayersForMatch(P, MATCHES[1]);
    expect(bench.map((p) => p.id)).toEqual(['p5', 'p6']);
  });
});
