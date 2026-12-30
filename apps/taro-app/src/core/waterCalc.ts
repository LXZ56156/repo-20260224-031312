export interface WaterPlayer {
  id: string;
  name: string;
}

export interface WaterEntry {
  id: string;
  winners: string[];
  losers: string[];
  stake: number;
  note?: string;
  createdAt: number;
}

export interface WaterBalanceRow {
  id: string;
  name: string;
  netBottles: number;
  wins: number;
  losses: number;
}

export interface WaterSettlementTransfer {
  from: string;
  to: string;
  bottles: number;
}

export interface WaterBalanceSummary {
  rows: WaterBalanceRow[];
  validEntryCount: number;
  skippedEntryCount: number;
  totalEntryCount: number;
}

export interface WaterSettlementTextOptions {
  validEntryCount?: number;
  skippedEntryCount?: number;
  entries?: WaterEntry[];
}

interface MergedBalanceEntry {
  id: string;
  name: string;
  displayName: string;
  netBottles: number;
  wins: number;
  losses: number;
}

function mergeAndDisambiguateBalances(balances: WaterBalanceRow[]): MergedBalanceEntry[] {
  const mergedById = new Map<string, MergedBalanceEntry>();
  let anonymousSeq = 0;

  for (const row of balances) {
    const rawId = String(row.id || '').trim();
    const key = rawId || `__anon_${(anonymousSeq += 1)}`;
    const rawNet = Number(row.netBottles);
    const net = Number.isFinite(rawNet) ? Math.trunc(rawNet) : 0;
    const wins = Number.isFinite(Number(row.wins)) ? Math.max(0, Math.trunc(Number(row.wins))) : 0;
    const losses = Number.isFinite(Number(row.losses))
      ? Math.max(0, Math.trunc(Number(row.losses)))
      : 0;
    const cleanName = String(row.name || '').trim() || rawId || '球友';

    const existing = mergedById.get(key);
    if (existing) {
      existing.netBottles += net;
      existing.wins += wins;
      existing.losses += losses;
      if (!existing.name && cleanName) {
        existing.name = cleanName;
      }
    } else {
      mergedById.set(key, {
        id: key,
        name: cleanName,
        displayName: cleanName,
        netBottles: net,
        wins,
        losses
      });
    }
  }

  const merged = Array.from(mergedById.values());
  const nameCounts = new Map<string, number>();
  for (const item of merged) {
    const count = (nameCounts.get(item.name) || 0) + 1;
    nameCounts.set(item.name, count);
    item.displayName = count > 1 ? `${item.name}(${count})` : item.name;
  }

  return merged;
}

/**
 * 最小交易笔数贪心匹配：负净额最大者优先买给正净额最大者
 * - 先按 id 归并重复行净额
 * - 不同 id 但同名球友自动附带编号区分（如 张三(2)），避免出现「张三 → 张三」
 */
export function computeWaterSettlementPlan(
  balances: WaterBalanceRow[]
): WaterSettlementTransfer[] {
  if (!Array.isArray(balances) || balances.length === 0) return [];

  const merged = mergeAndDisambiguateBalances(balances);
  const debtors: Array<{ id: string; name: string; amount: number }> = [];
  const creditors: Array<{ id: string; name: string; amount: number }> = [];

  for (const row of merged) {
    if (row.netBottles < 0) {
      debtors.push({ id: row.id, name: row.displayName, amount: -row.netBottles });
    } else if (row.netBottles > 0) {
      creditors.push({ id: row.id, name: row.displayName, amount: row.netBottles });
    }
  }

  const transfers: WaterSettlementTransfer[] = [];

  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'zh-CN'));
    creditors.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'zh-CN'));

    const debtor = debtors[0];
    const creditor = creditors[0];
    const bottles = Math.min(debtor.amount, creditor.amount);

    if (bottles > 0 && debtor.id !== creditor.id) {
      transfers.push({
        from: debtor.name,
        to: creditor.name,
        bottles
      });
    }

    debtor.amount -= bottles;
    creditor.amount -= bottles;

    if (debtor.amount <= 0) debtors.shift();
    if (creditor.amount <= 0) creditors.shift();
  }

  return transfers;
}

/**
 * 独立打水零和记账计算引擎（带有效/跳过笔数统计）：
 * - 每笔记录 winners 每人 +stake，losers 每人 -stake（支持 1v1 / 2v2）
 * - 严格保证所有参与者净胜瓶数之和为 0（当胜负人数相等时）
 */
export function computeWaterBalanceSummary(
  players: WaterPlayer[],
  entries: WaterEntry[]
): WaterBalanceSummary {
  const map = new Map<string, WaterBalanceRow>();
  for (const p of players || []) {
    const id = String(p.id || '').trim();
    if (!id) continue;
    map.set(id, {
      id,
      name: String(p.name || '').trim() || id,
      netBottles: 0,
      wins: 0,
      losses: 0
    });
  }

  let validEntryCount = 0;
  let skippedEntryCount = 0;
  const safeEntries = Array.isArray(entries) ? entries : [];

  for (const e of safeEntries) {
    const parsedStake = Number(e.stake);
    const stake = Math.max(1, Math.floor(Number.isFinite(parsedStake) ? parsedStake : 1));
    const winnerSet = new Set(Array.isArray(e.winners) ? e.winners : []);
    const loserSet = new Set(Array.isArray(e.losers) ? e.losers : []);
    const validWinners = Array.from(winnerSet).filter((id) => !loserSet.has(id) && map.has(id));
    const validLosers = Array.from(loserSet).filter((id) => !winnerSet.has(id) && map.has(id));
    if (validWinners.length === 0 || validLosers.length === 0) {
      skippedEntryCount += 1;
      continue;
    }
    // 仅在有效胜负双方人数相等时计入，严格维护零和守恒
    if (validWinners.length !== validLosers.length) {
      skippedEntryCount += 1;
      continue;
    }

    validEntryCount += 1;
    for (const id of validWinners) {
      const row = map.get(id)!;
      row.netBottles += stake;
      row.wins += 1;
    }
    for (const id of validLosers) {
      const row = map.get(id)!;
      row.netBottles -= stake;
      row.losses += 1;
    }
  }

  const rows = Array.from(map.values()).sort((a, b) => {
    if (b.netBottles !== a.netBottles) return b.netBottles - a.netBottles;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.name.localeCompare(b.name, 'zh-CN');
  });

  return {
    rows,
    validEntryCount,
    skippedEntryCount,
    totalEntryCount: safeEntries.length
  };
}

/**
 * 独立打水零和记账计算引擎：
 * - 保持原有返回类型向后兼容
 */
export function computeWaterBalances(
  players: WaterPlayer[],
  entries: WaterEntry[]
): WaterBalanceRow[] {
  return computeWaterBalanceSummary(players, entries).rows;
}

export function buildWaterSettlementText(
  title: string,
  unitLabel: string,
  rows: WaterBalanceRow[],
  entryCount: number,
  options?: WaterSettlementTextOptions
): string {
  const cleanTitle = String(title || '').trim() || '羽球打水局';
  const cleanUnit = String(unitLabel || '').trim() || '瓶水';
  const safeEntryCount = Math.max(0, Math.floor(Number.isFinite(entryCount) ? entryCount : 0));

  let validCount = safeEntryCount;
  let skippedCount = 0;

  if (Array.isArray(options?.entries)) {
    const summary = computeWaterBalanceSummary(
      rows.map((r) => ({ id: r.id, name: r.name })),
      options.entries
    );
    validCount = summary.validEntryCount;
    skippedCount = summary.skippedEntryCount;
  } else if (
    typeof options?.validEntryCount === 'number' &&
    Number.isFinite(options.validEntryCount)
  ) {
    validCount = Math.max(0, Math.floor(options.validEntryCount));
    skippedCount =
      typeof options.skippedEntryCount === 'number' && Number.isFinite(options.skippedEntryCount)
        ? Math.max(0, Math.floor(options.skippedEntryCount))
        : Math.max(0, safeEntryCount - validCount);
  } else if (
    typeof options?.skippedEntryCount === 'number' &&
    Number.isFinite(options.skippedEntryCount)
  ) {
    skippedCount = Math.max(0, Math.floor(options.skippedEntryCount));
    validCount = Math.max(0, safeEntryCount - skippedCount);
  }

  const countLine =
    skippedCount > 0
      ? `共记 ${validCount} 笔（已跳过 ${skippedCount} 笔无效） · 单位：${cleanUnit}`
      : `共记 ${validCount} 笔 · 单位：${cleanUnit}`;

  const mergedRows = mergeAndDisambiguateBalances(rows);
  const lines = [
    `【${cleanTitle}】打水结算`,
    countLine,
    '— 净胜明细 —'
  ];
  for (const r of mergedRows) {
    const sign = r.netBottles > 0 ? `+${r.netBottles}` : `${r.netBottles}`;
    lines.push(`${r.displayName}：${sign} ${cleanUnit}（${r.wins}胜${r.losses}负）`);
  }
  lines.push('（娱乐记账，请球友自行结算）');

  const plan = computeWaterSettlementPlan(rows);
  if (plan.length > 0) {
    lines.push('结清建议：');
    for (const item of plan) {
      lines.push(`${item.from} → ${item.to}：${item.bottles}瓶`);
    }
  }

  return lines.join('\n');
}
