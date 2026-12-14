import { describe, it, expect } from 'vitest';
import { calculateAA, buildBillText } from './aaCalc';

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
});
