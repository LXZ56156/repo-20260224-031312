import { describe, expect, it } from 'vitest';
import { computeMatchMomentum } from './matchMomentum';

describe('computeMatchMomentum', () => {
  it('computes even/odd serve box and streak accurately', () => {
    const res = computeMatchMomentum(
      {
        scoreA: 14,
        scoreB: 12,
        status: 'playing',
        rallyHistory: ['B', 'A', 'A', 'A'],
        lastServer: 'A'
      },
      21
    );
    expect(res.streakSide).toBe('A');
    expect(res.streakCount).toBe(3);
    expect(res.serverSide).toBe('A');
    expect(res.serverScore).toBe(14);
    expect(res.isEvenServe).toBe(true);
    expect(res.isMatchPoint).toBe(false);
    expect(res.bars).toHaveLength(4);
    expect(res.bars[3].heightPct).toBeGreaterThan(res.bars[1].heightPct);
  });

  it('detects match point correctly and ignores finished matches', () => {
    const liveMp = computeMatchMomentum(
      { scoreA: 20, scoreB: 19, status: 'playing', rallyHistory: ['A'] },
      21
    );
    expect(liveMp.isMatchPoint).toBe(true);
    expect(liveMp.isEvenServe).toBe(true);

    const tiedDeuce = computeMatchMomentum(
      { scoreA: 20, scoreB: 20, status: 'playing' },
      21
    );
    expect(tiedDeuce.isMatchPoint).toBe(false);

    const done = computeMatchMomentum(
      { scoreA: 21, scoreB: 18, status: 'finished' },
      21
    );
    expect(done.isMatchPoint).toBe(false);
  });

  it('caps rendered bars to last 10 rallies', () => {
    const longHistory: Array<'A' | 'B'> = Array.from({ length: 14 }, (_, i) =>
      i % 2 === 0 ? 'A' : 'B'
    );
    const res = computeMatchMomentum(
      { scoreA: 7, scoreB: 7, status: 'playing', rallyHistory: longHistory },
      21
    );
    expect(res.bars).toHaveLength(10);
    expect(res.serverSide).toBe('B');
    expect(res.isEvenServe).toBe(false);
  });
});
