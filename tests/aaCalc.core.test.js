const test = require('node:test');
const assert = require('node:assert/strict');
const aaCalc = require('../miniprogram/core/aaCalc');

test('aaCalc: 100元 3人平摊按分守恒且尾差分配可解释', () => {
  const res = aaCalc.calculateAA({
    courtFeeYuan: '100',
    anonymousCount: 3
  });
  assert.equal(res.ok, true);
  assert.equal(res.totalCents, 10000);
  assert.equal(res.shareSumCents, 10000);
  assert.deepEqual(res.items.map((x) => x.shareCents), [3334, 3333, 3333]);
  assert.equal(res.remainderCount, 1);
});

test('aaCalc: 200元 4人单人垫付，净额之和严格等于 0', () => {
  const res = aaCalc.calculateAA({
    courtFeeYuan: '120',
    shuttleFeeYuan: '80',
    participants: [
      { id: 'a', name: '甲', weight: 1 },
      { id: 'b', name: '乙', weight: 1 },
      { id: 'c', name: '丙', weight: 1 },
      { id: 'd', name: '丁', weight: 1 }
    ],
    payerId: 'a'
  });
  assert.equal(res.ok, true);
  assert.equal(res.totalCents, 20000);
  assert.equal(res.shareSumCents, 20000);
  assert.equal(res.netSumCents, 0);
  assert.equal(res.payerReceivableCents, 15000);
  assert.equal(res.payerReceivableText, '150.00');
  assert.deepEqual(res.items.map((x) => x.netCents), [15000, -5000, -5000, -5000]);
});

test('aaCalc: 自定义权重与固定减免保持总额守恒', () => {
  const res = aaCalc.calculateAA({
    courtFeeYuan: '150',
    shuttleFeeYuan: '50',
    participants: [
      { id: 'a', name: '甲', weight: 1, adjustCents: 0 },
      { id: 'b', name: '乙', weight: 0.5, adjustCents: 0 },
      { id: 'c', name: '丙', weight: 1, adjustCents: -1000 }
    ],
    payerId: 'a'
  });
  assert.equal(res.ok, true);
  assert.equal(res.totalCents, 20000);
  assert.equal(res.shareSumCents, 20000);
  assert.equal(res.netSumCents, 0);
});

test('aaCalc: 零费用与单人正常计算，负数与非法输入被拦截', () => {
  const zero = aaCalc.calculateAA({ courtFeeYuan: '0', anonymousCount: 1 });
  assert.equal(zero.ok, true);
  assert.equal(zero.totalCents, 0);
  assert.equal(zero.items[0].shareText, '0.00');

  const neg = aaCalc.calculateAA({ courtFeeYuan: '-10', anonymousCount: 4 });
  assert.equal(neg.ok, false);

  const bad = aaCalc.calculateAA({ shuttleFeeYuan: '12.345', anonymousCount: 4 });
  assert.equal(bad.ok, false);

  const overDiscount = aaCalc.calculateAA({
    courtFeeYuan: '20',
    participants: [
      { id: 'a', name: '甲', weight: 1, adjustCents: -5000 },
      { id: 'b', name: '乙', weight: 1, adjustCents: 0 }
    ]
  });
  assert.equal(overDiscount.ok, false);
});

test('aaCalc: buildBillText 包含总费用、垫付人与不代收款声明', () => {
  const res = aaCalc.calculateAA({
    courtFeeYuan: '120',
    shuttleFeeYuan: '60',
    participants: [
      { id: 'a', name: '张三', weight: 1 },
      { id: 'b', name: '李四', weight: 1 },
      { id: 'c', name: '王五', weight: 1 }
    ],
    payerId: 'a'
  });
  const text = aaCalc.buildBillText(res, { title: '周六双打局', dateLabel: '2026-12-14' });
  assert.match(text, /周六双打局/);
  assert.match(text, /总费用：¥180\.00（3人）/);
  assert.match(text, /垫付人：张三/);
  assert.match(text, /不含代收款/);
});
