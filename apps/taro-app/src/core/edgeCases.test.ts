import { describe, expect, it } from 'vitest';
import { calculateAA, parseYuanToCents } from './aaCalc';
import { parseRosterText } from './rosterImport';
import { computeStandings, generateModeSchedule, type RosterPlayer } from './rotation';
import { computeWaterBalances } from './waterCalc';

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `p_${idx + 1}`,
    name: `球友${idx + 1}`,
    gender: idx % 2 === 0 ? 'male' : 'female',
    squad: idx % 2 === 0 ? 'A' : 'B'
  }));
}

describe('edgeCases across core modules', () => {
  it('aaCalc conserves every cent with unequal weights and rejects invalid amounts', () => {
    expect(parseYuanToCents('-5').ok).toBe(false);
    expect(parseYuanToCents('12.345').ok).toBe(false);
    expect(parseYuanToCents('¥100.50')).toEqual({ ok: true, cents: 10050 });

    const res = calculateAA({
      courtFeeYuan: '100',
      shuttleFeeYuan: '33.33',
      extraFeeYuan: '0',
      payerId: 'a',
      participants: [
        { id: 'a', name: '甲', weight: 1, adjustCents: 0 },
        { id: 'b', name: '乙', weight: 1.5, adjustCents: -500 },
        { id: 'c', name: '丙', weight: 0.5, adjustCents: 0 }
      ]
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const sumShares = res.items.reduce((acc, item) => acc + item.shareCents, 0);
      expect(sumShares).toBe(res.totalCents);
      const sumNet = res.items.reduce((acc, item) => acc + item.netCents, 0);
      expect(sumNet).toBe(0);
    }
  });

  it('rosterImport deduplicates names and handles messy WeChat #接龙 lines', () => {
    const raw = [
      '#接龙',
      '周六晚羽球局',
      '',
      '1. 林子轩 男',
      '2. 陈思琪(女)',
      '3. 林子轩',
      '4、阿杰 ♂',
      '5) 小周 ♀',
      '6. 大飞'
    ].join('\n');
    const parsed = parseRosterText(raw);
    const unique = parsed.filter((p) => !p.duplicate);
    const duplicates = parsed.filter((p) => p.duplicate);
    expect(unique.map((p) => p.name)).toEqual(['林子轩', '陈思琪', '阿杰', '小周', '大飞']);
    expect(duplicates.map((p) => p.name)).toEqual(['林子轩']);
    expect(unique[0].gender).toBe('male');
    expect(unique[1].gender).toBe('female');
    expect(unique[2].gender).toBe('male');
    expect(unique[3].gender).toBe('female');
    expect(unique[4].gender).toBe('unknown');
  });

  it('rotation handles 5, 7, 12, and 24 players cleanly without duplicate players in a single match', () => {
    for (const n of [5, 7, 12, 24]) {
      const players = makePlayers(n);
      const courts = Math.min(4, Math.floor(n / 4));
      const matches = generateModeSchedule('multi_rotate', players, courts, 3, {
        preferMixedDoubles: true
      });
      expect(matches.length).toBeGreaterThan(0);
      for (const m of matches) {
        const ids = new Set([m.teamA[0].id, m.teamA[1].id, m.teamB[0].id, m.teamB[1].id]);
        expect(ids.size).toBe(4);
      }
      // 0 finished matches standings should still return all players with 0 wins
      const standings = computeStandings(players, matches);
      expect(standings.length).toBe(n);
      expect(standings.every((s) => s.played === 0 && s.wins === 0)).toBe(true);
    }
  });

  it('waterCalc preserves strict zero-sum across multiple entries', () => {
    const entries = [
      { id: 'e1', winners: ['p1', 'p2'], losers: ['p3', 'p4'], stake: 2, createdAt: 1 },
      { id: 'e2', winners: ['p3', 'p1'], losers: ['p2', 'p4'], stake: 1, createdAt: 2 },
      { id: 'e3', winners: ['p4'], losers: ['p1'], stake: 3, createdAt: 3 }
    ];
    const rows = computeWaterBalances(
      [
        { id: 'p1', name: '甲' },
        { id: 'p2', name: '乙' },
        { id: 'p3', name: '丙' },
        { id: 'p4', name: '丁' }
      ],
      entries
    );
    const totalNet = rows.reduce((sum, r) => sum + r.netBottles, 0);
    expect(totalNet).toBe(0);
  });
});
