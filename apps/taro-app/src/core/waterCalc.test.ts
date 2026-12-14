import { describe, it, expect } from 'vitest';
import { computeWaterBalances, buildWaterSettlementText } from './waterCalc';

describe('v7 waterCalc (zero-sum beverage ledger)', () => {
  it('双打打水记录严格零和守恒并按净胜排序', () => {
    const players = [
      { id: 'p1', name: '林子轩' },
      { id: 'p2', name: '陈思琪' },
      { id: 'p3', name: '阿杰' },
      { id: 'p4', name: '小周' }
    ];
    const entries = [
      { id: 'e1', winners: ['p1', 'p2'], losers: ['p3', 'p4'], stake: 1, createdAt: 1 },
      { id: 'e2', winners: ['p1', 'p3'], losers: ['p2', 'p4'], stake: 2, createdAt: 2 }
    ];

    const rows = computeWaterBalances(players, entries);
    const sum = rows.reduce((acc, r) => acc + r.netBottles, 0);
    expect(sum).toBe(0);
    expect(rows[0]).toMatchObject({ name: '林子轩', netBottles: 3, wins: 2, losses: 0 });
    expect(rows[rows.length - 1]).toMatchObject({ name: '小周', netBottles: -3, wins: 0, losses: 2 });

    const text = buildWaterSettlementText('周六打水局', '瓶水', rows, entries.length);
    expect(text).toContain('林子轩：+3 瓶水');
    expect(text).toContain('小周：-3 瓶水');
  });
});
