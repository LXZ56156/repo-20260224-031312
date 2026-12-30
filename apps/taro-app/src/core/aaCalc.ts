export interface AAParticipantInput {
  id: string;
  name: string;
  gender?: 'M' | 'F';
  weight?: number;
  adjustCents?: number;
}

export interface AACalcInput {
  courtFeeYuan?: string | number;
  shuttleFeeYuan?: string | number;
  extraFeeYuan?: string | number;
  participants?: AAParticipantInput[];
  anonymousCount?: number;
  payerId?: string;
}

export interface AAParticipantResult {
  id: string;
  name: string;
  gender?: 'M' | 'F';
  weight: number;
  adjustCents: number;
  shareCents: number;
  shareText: string;
  paidCents: number;
  netCents: number;
  netText: string;
  isPayer: boolean;
  gotRemainderCent: boolean;
}

export type AACalcResult =
  | { ok: false; error: string }
  | {
      ok: true;
      courtCents: number;
      shuttleCents: number;
      extraCents: number;
      totalCents: number;
      totalText: string;
      courtText: string;
      shuttleText: string;
      extraText: string;
      memberCount: number;
      perPersonApproxText: string;
      remainderCount: number;
      remainderRuleText: string;
      payerId: string;
      payerName: string;
      payerReceivableCents: number;
      payerReceivableText: string;
      shareSumCents: number;
      netSumCents: number;
      items: AAParticipantResult[];
    };

export function parseYuanToCents(raw: string | number | undefined | null): { ok: true; cents: number } | { ok: false; error: string } {
  if (raw === '' || raw === null || raw === undefined) return { ok: true, cents: 0 };
  const text = String(raw).trim().replace(/^¥/, '').replace(/,/g, '');
  if (!text) return { ok: true, cents: 0 };
  if (!/^-?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) {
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

export function formatCents(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function calculateAA(input: AACalcInput = {}): AACalcResult {
  const court = parseYuanToCents(input.courtFeeYuan);
  if (!court.ok) return { ok: false, error: `场租${court.error}` };
  const shuttle = parseYuanToCents(input.shuttleFeeYuan);
  if (!shuttle.ok) return { ok: false, error: `用球费${shuttle.error}` };
  const extra = parseYuanToCents(input.extraFeeYuan);
  if (!extra.ok) return { ok: false, error: `杂费${extra.error}` };

  const totalCents = court.cents + shuttle.cents + extra.cents;
  const usedIds = new Set<string>();
  const makeUniqueId = (rawId: string): string => {
    if (!usedIds.has(rawId)) {
      usedIds.add(rawId);
      return rawId;
    }
    let suffix = 2;
    while (usedIds.has(`${rawId}_${suffix}`)) {
      suffix += 1;
    }
    const unique = `${rawId}_${suffix}`;
    usedIds.add(unique);
    return unique;
  };

  const members =
    Array.isArray(input.participants) && input.participants.length > 0
      ? input.participants.map((p, idx) => {
          const baseId = String(p.id || '').trim() || `p_${idx + 1}`;
          return {
            id: makeUniqueId(baseId),
            name: String(p.name || '').trim() || `球友${idx + 1}`,
            gender: p.gender,
            weight:
              typeof p.weight === 'number' && Number.isFinite(p.weight) && p.weight >= 0
                ? p.weight
                : 1,
            adjustCents:
              typeof p.adjustCents === 'number' && Number.isFinite(p.adjustCents)
                ? Math.round(p.adjustCents)
                : 0
          };
        })
      : Array.from(
          { length: Math.max(0, Math.min(60, Math.floor(Number(input.anonymousCount) || 0))) },
          (_, idx) => ({
            id: makeUniqueId(`p_${idx + 1}`),
            name: `球友${idx + 1}`,
            gender: undefined as 'M' | 'F' | undefined,
            weight: 1,
            adjustCents: 0
          })
        );

  if (members.length === 0) return { ok: false, error: '至少需要 1 位参与成员' };

  const WEIGHT_SCALE = 1000;
  const weightUnits = members.map((m) =>
    m.weight <= 0 ? 0 : Math.max(1, Math.round(m.weight * WEIGHT_SCALE))
  );
  const totalWeightUnits = weightUnits.reduce((sum, w) => sum + w, 0);
  if (totalWeightUnits <= 0) return { ok: false, error: '至少有一位成员的分摊权重大于 0' };

  const totalAdjustCents = members.reduce((sum, m) => sum + m.adjustCents, 0);
  const poolCents = totalCents - totalAdjustCents;
  if (poolCents < 0) return { ok: false, error: '固定调整合计超过总费用，请检查金额' };

  const exactRemainders: number[] = [];
  const baseShares = weightUnits.map((units) => {
    if (units <= 0) {
      exactRemainders.push(0);
      return 0;
    }
    const numerator = poolCents * units;
    const share = Math.floor(numerator / totalWeightUnits);
    exactRemainders.push(numerator % totalWeightUnits);
    return share;
  });
  let remainder = poolCents - baseShares.reduce((sum, v) => sum + v, 0);

  const remainderIndices: number[] = [];
  const positiveIndices = weightUnits
    .map((units, idx) => (units > 0 ? idx : -1))
    .filter((idx) => idx >= 0);
  const rankedIndices = [...positiveIndices].sort(
    (a, b) => exactRemainders[b] - exactRemainders[a] || a - b
  );
  let cursor = 0;
  while (remainder > 0 && rankedIndices.length > 0) {
    const idx = rankedIndices[cursor % rankedIndices.length];
    baseShares[idx] += 1;
    remainder -= 1;
    if (!remainderIndices.includes(idx)) remainderIndices.push(idx);
    cursor += 1;
  }

  const finalShares = members.map((m, idx) => baseShares[idx] + m.adjustCents);
  if (finalShares.some((s) => s < 0)) {
    return { ok: false, error: '有成员优惠后应付小于 0 元，请调小减免额度' };
  }

  const targetPayerId = String(input.payerId || '').trim();
  const payerIndex = targetPayerId ? members.findIndex((m) => m.id === targetPayerId) : -1;
  const resolvedPayerId = payerIndex >= 0 ? members[payerIndex].id : '';
  const items: AAParticipantResult[] = members.map((m, idx) => {
    const shareCents = finalShares[idx];
    const isPayer = payerIndex === idx;
    const paidCents = isPayer ? totalCents : 0;
    const netCents = payerIndex >= 0 ? paidCents - shareCents : -shareCents;
    return {
      id: m.id,
      name: m.name,
      ...(m.gender ? { gender: m.gender } : {}),
      weight: m.weight,
      adjustCents: m.adjustCents,
      shareCents,
      shareText: formatCents(shareCents),
      paidCents,
      netCents,
      netText: formatCents(Math.abs(netCents)),
      isPayer,
      gotRemainderCent: remainderIndices.includes(idx)
    };
  });

  const shareSumCents = items.reduce((sum, item) => sum + item.shareCents, 0);
  const netSumCents = payerIndex >= 0 ? items.reduce((sum, item) => sum + item.netCents, 0) : 0;
  const payerItem = payerIndex >= 0 ? items[payerIndex] : null;
  const effectiveMemberCount = positiveIndices.length;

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
    perPersonApproxText:
      effectiveMemberCount > 0 ? formatCents(Math.floor(totalCents / effectiveMemberCount)) : '0.00',
    remainderCount: remainderIndices.length,
    remainderRuleText:
      remainderIndices.length > 0
        ? `尾差 ${formatCents(remainderIndices.length)} 元按最大余数法由 ${remainderIndices.length} 人各分摊 0.01 元，总额严格守恒`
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

export function applyGenderDiscount(
  participants: AAParticipantInput[],
  gender: 'M' | 'F',
  mode: 'adjust' | 'weight',
  value: number
): AAParticipantInput[] {
  if (!Array.isArray(participants)) return [];
  if (mode === 'adjust') {
    const adjustCents = Number.isFinite(value) ? Math.round(value * 100) : 0;
    return participants.map((p) => ({
      ...p,
      adjustCents: p.gender === gender ? adjustCents : 0
    }));
  }
  const weight = Number.isFinite(value) && value >= 0 ? value : 1;
  return participants.map((p) => ({
    ...p,
    weight: p.gender === gender ? weight : 1
  }));
}

export function resetParticipantsEven(participants: AAParticipantInput[]): AAParticipantInput[] {
  if (!Array.isArray(participants)) return [];
  return participants.map((p) => ({
    ...p,
    weight: 1,
    adjustCents: 0
  }));
}

export function computeShuttleCostYuan(count: number, unitPriceYuan: number): number {
  if (
    !Number.isFinite(count) ||
    !Number.isFinite(unitPriceYuan) ||
    count <= 0 ||
    unitPriceYuan <= 0
  ) {
    return 0;
  }
  return Math.round(count * unitPriceYuan * 100) / 100;
}

function formatParticipantLineSuffix(item: AAParticipantResult): string {
  const tags: string[] = [];
  if (item.isPayer) {
    tags.push(`垫付人，应收 ¥${formatCents(Math.max(0, item.netCents))}`);
  }
  if (item.weight !== 1) {
    tags.push(`权重 ${item.weight}`);
  }
  if (item.adjustCents !== 0) {
    const sign = item.adjustCents > 0 ? '+' : '-';
    tags.push(`调整 ${sign}¥${formatCents(Math.abs(item.adjustCents))}`);
  }
  return tags.length > 0 ? `（${tags.join('，')}）` : '';
}

export function buildBillText(result: AACalcResult, title = '羽球 AA 账单'): string {
  if (!result.ok) return '';
  const lines = [`【${title}】`, `总费用：¥${result.totalText}（${result.memberCount}人）`];
  const parts: string[] = [];
  if (result.courtCents > 0) parts.push(`场租 ¥${result.courtText}`);
  if (result.shuttleCents > 0) parts.push(`用球 ¥${result.shuttleText}`);
  if (result.extraCents > 0) parts.push(`杂费 ¥${result.extraText}`);
  if (parts.length) lines.push(`明细：${parts.join(' + ')}`);
  if (result.payerName) {
    lines.push(`垫付人：${result.payerName}（垫付 ¥${result.totalText}，净应收 ¥${result.payerReceivableText}）`);
  }
  lines.push('--- 分摊明细 ---');

  const isPlainParticipant = (item: AAParticipantResult) =>
    !item.isPayer && item.weight === 1 && item.adjustCents === 0;

  const plainGroups = new Map<number, AAParticipantResult[]>();
  for (const item of result.items) {
    if (!isPlainParticipant(item)) continue;
    const list = plainGroups.get(item.netCents) || [];
    list.push(item);
    plainGroups.set(item.netCents, list);
  }

  const collapsedNetKeys = new Set<number>();
  for (const [netCents, group] of plainGroups.entries()) {
    if (group.length >= 4) {
      collapsedNetKeys.add(netCents);
    }
  }

  if (collapsedNetKeys.size === 0) {
    result.items.forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item.name}：¥${item.shareText}${formatParticipantLineSuffix(item)}`);
    });
  } else {
    const payerItems = result.items.filter((item) => item.isPayer);
    for (const item of payerItems) {
      lines.push(`${item.name}：¥${item.shareText}${formatParticipantLineSuffix(item)}`);
    }

    const emittedGroups = new Set<number>();
    for (const item of result.items) {
      if (item.isPayer) continue;
      if (isPlainParticipant(item) && collapsedNetKeys.has(item.netCents)) {
        if (emittedGroups.has(item.netCents)) continue;
        emittedGroups.add(item.netCents);
        const group = plainGroups.get(item.netCents)!;
        lines.push(
          `标准分摊 ¥${group[0].shareText}（${group.length}人）：${group.map((g) => g.name).join('、')}`
        );
      } else {
        lines.push(`${item.name}：¥${item.shareText}${formatParticipantLineSuffix(item)}`);
      }
    }
  }

  lines.push('注：仅作 AA 计算提示，不含代收款。');
  return lines.join('\n');
}
