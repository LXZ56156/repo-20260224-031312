import { describe, it, expect } from 'vitest';
import {
  buildWaterSettlementText,
  computeWaterBalances,
  computeWaterSettlementPlan
} from './waterCalc';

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
    expect(text).toContain('结清建议：');
    expect(text).toContain('小周 → 林子轩：3瓶');
  });

  it('computeWaterSettlementPlan 用最少交易笔数贪心匹配并保证净额守恒', () => {
    const balances = [
      { id: 'p1', name: '林子轩', netBottles: 5, wins: 3, losses: 0 },
      { id: 'p2', name: '陈思琪', netBottles: 2, wins: 2, losses: 1 },
      { id: 'p3', name: '阿杰', netBottles: 0, wins: 1, losses: 1 },
      { id: 'p4', name: '小周', netBottles: -3, wins: 0, losses: 2 },
      { id: 'p5', name: '老王', netBottles: -4, wins: 0, losses: 2 }
    ];

    const plan = computeWaterSettlementPlan(balances);
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.every((t) => t.bottles > 0)).toBe(true);
    // 负净额最大者 老王(-4) 优先给正净额最大者 林子轩(+5)
    expect(plan[0]).toEqual({ from: '老王', to: '林子轩', bottles: 4 });

    // 验证每个人发出/收到总额严格等于净额
    const delta = new Map<string, number>();
    for (const t of plan) {
      delta.set(t.from, (delta.get(t.from) || 0) - t.bottles);
      delta.set(t.to, (delta.get(t.to) || 0) + t.bottles);
    }
    for (const row of balances) {
      expect(delta.get(row.name) || 0).toBe(row.netBottles);
    }

    // 全部为 0 时返回空数组，文案不追加结清建议
    const zeroRows = balances.map((b) => ({ ...b, netBottles: 0 }));
    expect(computeWaterSettlementPlan(zeroRows)).toEqual([]);
    const zeroText = buildWaterSettlementText('平局', '瓶水', zeroRows, 0);
    expect(zeroText).not.toContain('结清建议：');
  });

  it('merges duplicate id rows and disambiguates same-name distinct ids to prevent self-looking transfers', () => {
    const planSameId = computeWaterSettlementPlan([
      { id: 'p1', name: '张三', netBottles: 3, wins: 2, losses: 0 },
      { id: 'p1', name: '张三', netBottles: -3, wins: 0, losses: 2 }
    ]);
    expect(planSameId).toEqual([]);

    const rowsSameName = [
      { id: 'p1', name: '张三', netBottles: 3, wins: 2, losses: 0 },
      { id: 'p2', name: '张三', netBottles: -3, wins: 0, losses: 2 }
    ];
    const planSameName = computeWaterSettlementPlan(rowsSameName);
    expect(planSameName).toEqual([{ from: '张三(2)', to: '张三', bottles: 3 }]);

    const text = buildWaterSettlementText('同名局', '瓶水', rowsSameName, 1);
    expect(text).toContain('张三(2) → 张三：3瓶');
    expect(text).not.toContain('张三 → 张三');
  });

  it('tracks valid and skipped entry counts accurately in summary and settlement text', () => {
    const players = [
      { id: 'p1', name: '林子轩' },
      { id: 'p2', name: '陈思琪' },
      { id: 'p3', name: '阿杰' }
    ];
    const entries = [
      { id: 'e1', winners: ['p1'], losers: ['p2'], stake: 2, createdAt: 1 },
      { id: 'e2', winners: ['p1', 'p2'], losers: ['p3'], stake: 1, createdAt: 2 }, // unequal count -> skipped
      { id: 'e3', winners: ['p1'], losers: ['p1'], stake: 1, createdAt: 3 } // self overlap -> skipped
    ];
    const rows = computeWaterBalances(players, entries);
    const textFromEntries = buildWaterSettlementText('过滤局', '瓶水', rows, entries.length, {
      entries
    });
    expect(textFromEntries).toContain('共记 1 笔（已跳过 2 笔无效） · 单位：瓶水');

    const textFromCounts = buildWaterSettlementText('过滤局', '瓶水', rows, entries.length, {
      validEntryCount: 1,
      skippedEntryCount: 2
    });
    expect(textFromCounts).toContain('共记 1 笔（已跳过 2 笔无效） · 单位：瓶水');
  });
});
