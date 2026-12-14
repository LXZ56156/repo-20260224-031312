const MAX_HISTORY_ITEMS = 10;
const AA_HISTORY_STORAGE_KEY = 'aa_calc_history_v1';

function parseYuanToCents(raw) {
  if (raw === '' || raw === null || raw === undefined) return { ok: true, cents: 0 };
  const text = String(raw).trim().replace(/^¥/, '').replace(/,/g, '');
  if (!text) return { ok: true, cents: 0 };
  if (!/^-?\d+(?:\.\d{0,2})?$/.test(text)) {
    return { ok: false, error: '金额最多支持两位小数' };
  }
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0) {
    return { ok: false, error: '金额不能为负数' };
  }
  if (value > 100000) {
    return { ok: false, error: '单项金额不能超过 100,000 元' };
  }
  return { ok: true, cents: Math.round(value * 100) };
}

function formatCents(cents) {
  const safe = Number.isFinite(Number(cents)) ? Math.round(Number(cents)) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const yuan = Math.floor(abs / 100);
  const fen = String(abs % 100).padStart(2, '0');
  return `${sign}${yuan}.${fen}`;
}

function normalizeParticipants(rawParticipants, anonymousCount = 0) {
  if (Array.isArray(rawParticipants) && rawParticipants.length > 0) {
    return rawParticipants.map((item, idx) => {
      const name = String((item && item.name) || '').trim() || `球友${idx + 1}`;
      const rawWeight = item && item.weight !== undefined ? Number(item.weight) : 1;
      const weight = Number.isFinite(rawWeight) && rawWeight >= 0 ? rawWeight : 1;
      const rawAdjust = item && item.adjustCents !== undefined ? Number(item.adjustCents) : 0;
      const adjustCents = Number.isFinite(rawAdjust) ? Math.round(rawAdjust) : 0;
      return {
        id: String((item && item.id) || `p_${idx + 1}`),
        name,
        weight,
        adjustCents
      };
    });
  }
  const count = Math.max(0, Math.min(60, Math.floor(Number(anonymousCount) || 0)));
  return Array.from({ length: count }, (_, idx) => ({
    id: `p_${idx + 1}`,
    name: `球友${idx + 1}`,
    weight: 1,
    adjustCents: 0
  }));
}

/**
 * 轻量 AA 分摊计算（全整数“分”运算，保证分摊总额严格守恒且净额之和为 0）
 *
 * 规则：
 * 1. 总费用 = 场租 + 用球 + 杂费（单位：分，非负整数）。
 * 2. 若有个人固定调整（adjustCents，如早退减免 -1000 分或加收 +500 分），先从可分摊池扣除总调整额，
 *    剩余可分摊池按成员 weight 比例分配（向下取整），余数（尾差）按顺序给前 R 位有效权重成员各 +1 分。
 * 3. 单人应付最终下限为 0 分；若触发下限导致总额偏差，则回退报错提示调整优惠金额，绝不静默丢账。
 * 4. 垫付人（单人，默认第 1 位或指定 payerId）：netCents = paidCents - shareCents（>0 表示应收，<0 表示应付），
 *    所有成员 netCents 之和严格等于 0。
 */
function calculateAA({
  courtFeeYuan = 0,
  shuttleFeeYuan = 0,
  extraFeeYuan = 0,
  participants = [],
  anonymousCount = 0,
  payerId = ''
} = {}) {
  const court = parseYuanToCents(courtFeeYuan);
  if (!court.ok) return { ok: false, error: `场租${court.error}` };
  const shuttle = parseYuanToCents(shuttleFeeYuan);
  if (!shuttle.ok) return { ok: false, error: `用球费${shuttle.error}` };
  const extra = parseYuanToCents(extraFeeYuan);
  if (!extra.ok) return { ok: false, error: `杂费${extra.error}` };

  const totalCents = court.cents + shuttle.cents + extra.cents;
  const members = normalizeParticipants(participants, anonymousCount);
  if (members.length === 0) {
    return { ok: false, error: '至少需要 1 位参与成员' };
  }

  const totalWeight = members.reduce((sum, m) => sum + m.weight, 0);
  if (totalWeight <= 0) {
    return { ok: false, error: '至少有一位成员的分摊权重大于 0' };
  }

  const totalAdjustCents = members.reduce((sum, m) => sum + m.adjustCents, 0);
  const poolCents = totalCents - totalAdjustCents;
  if (poolCents < 0) {
    return { ok: false, error: '固定调整合计超过总费用，请检查金额' };
  }

  // 按权重向下取整分配 poolCents
  const baseShares = members.map((m) => {
    if (m.weight <= 0) return 0;
    return Math.floor((poolCents * m.weight) / totalWeight);
  });
  let remainder = poolCents - baseShares.reduce((sum, v) => sum + v, 0);

  // 尾差固定且可解释地分配给前 R 位 weight > 0 的成员，每人 +1 分
  const remainderIndices = [];
  for (let i = 0; i < members.length && remainder > 0; i += 1) {
    if (members[i].weight > 0) {
      baseShares[i] += 1;
      remainder -= 1;
      remainderIndices.push(i);
    }
  }

  const finalShares = members.map((m, idx) => baseShares[idx] + m.adjustCents);
  if (finalShares.some((s) => s < 0)) {
    return { ok: false, error: '有成员优惠后应付小于 0 元，请调小减免额度' };
  }

  const resolvedPayerId = members.some((m) => m.id === payerId) ? payerId : '';
  const items = members.map((m, idx) => {
    const shareCents = finalShares[idx];
    const paidCents = resolvedPayerId && m.id === resolvedPayerId ? totalCents : 0;
    const netCents = resolvedPayerId ? (paidCents - shareCents) : -shareCents;
    return {
      id: m.id,
      name: m.name,
      weight: m.weight,
      adjustCents: m.adjustCents,
      shareCents,
      shareText: formatCents(shareCents),
      paidCents,
      paidText: formatCents(paidCents),
      netCents,
      netText: formatCents(Math.abs(netCents)),
      isPayer: Boolean(resolvedPayerId && m.id === resolvedPayerId),
      gotRemainderCent: remainderIndices.includes(idx)
    };
  });

  const shareSumCents = items.reduce((sum, item) => sum + item.shareCents, 0);
  const netSumCents = resolvedPayerId ? items.reduce((sum, item) => sum + item.netCents, 0) : 0;
  const payerItem = items.find((item) => item.isPayer) || null;
  const perUnitBaseCents = Math.floor(totalCents / members.length);

  return {
    ok: true,
    courtCents: court.cents,
    shuttleCents: shuttle.cents,
    extraCents: extra.cents,
    totalCents,
    totalText: formatCents(totalCents),
    courtText: formatCents(court.cents),
    shuttleText: formatCents(shuttle.cents),
    extraText: formatCents(extra.cents),
    memberCount: members.length,
    perPersonApproxText: formatCents(perUnitBaseCents),
    remainderCount: remainderIndices.length,
    remainderRuleText: remainderIndices.length > 0
      ? `尾差 ${formatCents(remainderIndices.length)} 元按名单顺序由前 ${remainderIndices.length} 人各分摊 0.01 元，保证总额精确一致`
      : '刚好整除，无尾差',
    payerId: resolvedPayerId,
    payerName: payerItem ? payerItem.name : '',
    payerReceivableCents: payerItem ? payerItem.netCents : 0,
    payerReceivableText: payerItem ? formatCents(Math.max(0, payerItem.netCents)) : '0.00',
    shareSumCents,
    netSumCents,
    items
  };
}

function buildBillText(result, { title = '羽毛球 AA 账单', dateLabel = '' } = {}) {
  if (!result || !result.ok) return '';
  const lines = [];
  lines.push(`【${title}】${dateLabel ? ` (${dateLabel})` : ''}`);
  lines.push(`总费用：¥${result.totalText}（${result.memberCount}人）`);
  const breakdown = [];
  if (result.courtCents > 0) breakdown.push(`场租 ¥${result.courtText}`);
  if (result.shuttleCents > 0) breakdown.push(`用球 ¥${result.shuttleText}`);
  if (result.extraCents > 0) breakdown.push(`杂费 ¥${result.extraText}`);
  if (breakdown.length) lines.push(`明细：${breakdown.join(' + ')}`);
  if (result.payerName) {
    lines.push(`垫付人：${result.payerName}（垫付 ¥${result.totalText}，净应收 ¥${result.payerReceivableText}）`);
  }
  lines.push('--- 分摊明细 ---');
  result.items.forEach((item, idx) => {
    const tags = [];
    if (item.weight !== 1) tags.push(`权重${item.weight}`);
    if (item.adjustCents > 0) tags.push(`+¥${formatCents(item.adjustCents)}`);
    if (item.adjustCents < 0) tags.push(`-¥${formatCents(Math.abs(item.adjustCents))}`);
    const tagStr = tags.length ? ` [${tags.join(' ')}]` : '';
    if (item.isPayer) {
      lines.push(`${idx + 1}. ${item.name}${tagStr}：应摊 ¥${item.shareText}（垫付人，应收 ¥${formatCents(Math.max(0, item.netCents))}）`);
    } else {
      lines.push(`${idx + 1}. ${item.name}${tagStr}：应付 ¥${item.shareText}`);
    }
  });
  if (result.remainderCount > 0) {
    lines.push(`说明：${result.remainderRuleText}`);
  }
  lines.push('注：仅作 AA 计算提示，不含代收款。');
  return lines.join('\n');
}

function readHistory() {
  try {
    const raw = wx.getStorageSync(AA_HISTORY_STORAGE_KEY);
    return Array.isArray(raw) ? raw.slice(0, MAX_HISTORY_ITEMS) : [];
  } catch (_) {
    return [];
  }
}

function saveHistoryRecord(record) {
  const list = readHistory();
  const entry = {
    id: `aa_${Date.now()}`,
    savedAt: Date.now(),
    ...record
  };
  const next = [entry, ...list.filter((item) => item && item.id !== entry.id)].slice(0, MAX_HISTORY_ITEMS);
  try {
    wx.setStorageSync(AA_HISTORY_STORAGE_KEY, next);
  } catch (_) {
    // ignore storage errors
  }
  return next;
}

module.exports = {
  AA_HISTORY_STORAGE_KEY,
  parseYuanToCents,
  formatCents,
  normalizeParticipants,
  calculateAA,
  buildBillText,
  readHistory,
  saveHistoryRecord
};
