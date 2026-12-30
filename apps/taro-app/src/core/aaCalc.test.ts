import { describe, it, expect } from 'vitest';
import {
  applyGenderDiscount,
  buildBillText,
  calculateAA,
  computeShuttleCostYuan,
  resetParticipantsEven,
  type AAParticipantInput
} from './aaCalc';

describe('v7 aaCalc (TypeScript cent-exact engine)', () => {
  it('100元3人平摊按分严格守恒', () => {
    const res = calculateAA({ courtFeeYuan: '100', anonymousCount: 3 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.totalCents).toBe(10000);
    expect(res.shareSumCents).toBe(10000);
    expect(res.items.map((i) => i.shareCents)).toEqual([3334, 3333, 3333]);
  });

  it('200元4人单人垫付净额和严格为0', () => {
    const res = calculateAA({
      courtFeeYuan: 120,
      shuttleFeeYuan: 80,
      participants: [
        { id: 'a', name: '甲', weight: 1 },
        { id: 'b', name: '乙', weight: 1 },
        { id: 'c', name: '丙', weight: 1 },
        { id: 'd', name: '丁', weight: 1 }
      ],
      payerId: 'a'
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.netSumCents).toBe(0);
    expect(res.payerReceivableText).toBe('150.00');
    const bill = buildBillText(res, '周末双打');
    expect(bill).toContain('垫付人：甲');
    expect(bill).toContain('不含代收款');
  });

  it('拦截负数与三位小数非法输入', () => {
    expect(calculateAA({ courtFeeYuan: '-1', anonymousCount: 2 }).ok).toBe(false);
    expect(calculateAA({ shuttleFeeYuan: '10.123', anonymousCount: 2 }).ok).toBe(false);
  });

  it('透传 gender 并支持 applyGenderDiscount 与 resetParticipantsEven', () => {
    const base: AAParticipantInput[] = [
      { id: 'p1', name: '林子轩', gender: 'M', weight: 1, adjustCents: 0 },
      { id: 'p2', name: '陈思琪', gender: 'F', weight: 1, adjustCents: 0 },
      { id: 'p3', name: '阿杰', gender: 'M', weight: 1, adjustCents: 0 },
      { id: 'p4', name: '小周', gender: 'F', weight: 1, adjustCents: 0 }
    ];

    const adjusted = applyGenderDiscount(base, 'F', 'adjust', -5);
    expect(adjusted.map((p) => p.adjustCents)).toEqual([0, -500, 0, -500]);

    const resAdj = calculateAA({ courtFeeYuan: 100, participants: adjusted });
    expect(resAdj.ok).toBe(true);
    if (!resAdj.ok) return;
    expect(resAdj.items.map((i) => i.gender)).toEqual(['M', 'F', 'M', 'F']);
    expect(resAdj.items.map((i) => i.shareCents)).toEqual([2750, 2250, 2750, 2250]);
    expect(resAdj.shareSumCents).toBe(10000);

    const weighted = applyGenderDiscount(base, 'F', 'weight', 0.5);
    expect(weighted.map((p) => p.weight)).toEqual([1, 0.5, 1, 0.5]);

    const reset = resetParticipantsEven(
      weighted.map((p, idx) => ({ ...p, adjustCents: idx * 100 }))
    );
    expect(reset.every((p) => p.weight === 1 && p.adjustCents === 0)).toBe(true);
  });

  it('computeShuttleCostYuan 正确计算用球费用并拦截非法/负数', () => {
    expect(computeShuttleCostYuan(6, 12.5)).toBe(75);
    expect(computeShuttleCostYuan(3, 13.333)).toBe(40);
    expect(computeShuttleCostYuan(0, 12)).toBe(0);
    expect(computeShuttleCostYuan(-2, 12)).toBe(0);
    expect(computeShuttleCostYuan(4, -10)).toBe(0);
    expect(computeShuttleCostYuan(Number.NaN, 10)).toBe(0);
  });

  it('buildBillText 在同金额普通分摊人数 >= 4 时自动合并，并保留垫付人与特殊行', () => {
    const participants: AAParticipantInput[] = [
      { id: 'p1', name: '垫付人甲', gender: 'M', weight: 1, adjustCents: 0 },
      { id: 'p2', name: '林子轩', gender: 'M', weight: 1, adjustCents: 0 },
      { id: 'p3', name: '阿杰', gender: 'M', weight: 1, adjustCents: 0 },
      { id: 'p4', name: '老王', gender: 'M', weight: 1, adjustCents: 0 },
      { id: 'p5', name: '大飞', gender: 'M', weight: 1, adjustCents: 0 },
      { id: 'p6', name: '小李', gender: 'M', weight: 1, adjustCents: 0 },
      { id: 'p7', name: '陈思琪', gender: 'F', weight: 1, adjustCents: -500 },
      { id: 'p8', name: '小周', gender: 'F', weight: 1, adjustCents: -500 }
    ];
    // Total 200元: adjust sum = -10元 -> pool = 210元 -> base = 26.25元 (2625分)
    // p1(payer): 26.25, p2..p6 (5人): 26.25, p7..p8: 21.25
    const res = calculateAA({
      courtFeeYuan: 200,
      participants,
      payerId: 'p1'
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const text = buildBillText(res, '8人大局');
    expect(text).toContain('垫付人甲：¥26.25（垫付人，应收 ¥173.75）');
    expect(text).toContain('标准分摊 ¥26.25（5人）：林子轩、阿杰、老王、大飞、小李');
    expect(text).toContain('陈思琪：¥21.25（调整 -¥5.00）');
    expect(text).toContain('小周：¥21.25（调整 -¥5.00）');
  });

  it('整数权重精确分摊消除浮点 0.03 元尾差并按最大余数法分币', () => {
    // 0.7 + 0.7 + 0.7 = 2.1000000000000001 in IEEE-754 float
    const exactDiv = calculateAA({
      courtFeeYuan: '30',
      participants: [
        { id: 'a', name: '甲', weight: 0.7 },
        { id: 'b', name: '乙', weight: 0.7 },
        { id: 'c', name: '丙', weight: 0.7 }
      ]
    });
    expect(exactDiv.ok).toBe(true);
    if (!exactDiv.ok) return;
    expect(exactDiv.items.map((i) => i.shareCents)).toEqual([1000, 1000, 1000]);
    expect(exactDiv.remainderCount).toBe(0);

    // Largest remainder: pool = 100 cents, weights 1, 2, 3 (total 6)
    // exact shares: 16.666..., 33.333..., 50 -> base [16, 33, 50] sum 99, rem 1 -> largest frac rem is idx 0 (4/6 > 2/6 > 0)
    const largestRem = calculateAA({
      courtFeeYuan: '1',
      participants: [
        { id: 'a', name: '甲', weight: 1 },
        { id: 'b', name: '乙', weight: 2 },
        { id: 'c', name: '丙', weight: 3 }
      ]
    });
    expect(largestRem.ok).toBe(true);
    if (!largestRem.ok) return;
    expect(largestRem.items.map((i) => i.shareCents)).toEqual([17, 33, 50]);
    expect(largestRem.shareSumCents).toBe(100);
  });

  it('重复成员 ID 去重后仅命中唯一垫付人，且 perPersonApproxText 排除免单人', () => {
    const res = calculateAA({
      courtFeeYuan: '100',
      payerId: 'dup',
      participants: [
        { id: 'dup', name: '甲', weight: 1 },
        { id: 'dup', name: '乙', weight: 1 },
        { id: 'free', name: '免单丙', weight: 0 }
      ]
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(new Set(res.items.map((i) => i.id)).size).toBe(3);
    expect(res.items.filter((i) => i.isPayer)).toHaveLength(1);
    expect(res.netSumCents).toBe(0);
    expect(res.shareSumCents).toBe(10000);
    // 100 元由 2 位有效分摊人平摊 -> 人均 50.00（排除免单人）
    expect(res.perPersonApproxText).toBe('50.00');
  });
});
