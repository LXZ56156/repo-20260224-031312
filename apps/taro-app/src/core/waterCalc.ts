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

/**
 * 最小交易笔数贪心匹配：负净额最大者优先买给正净额最大者
 */
export function computeWaterSettlementPlan(
  balances: WaterBalanceRow[]
): WaterSettlementTransfer[] {
  if (!Array.isArray(balances) || balances.length === 0) return [];

  const debtors: Array<{ id: string; name: string; amount: number }> = [];
  const creditors: Array<{ id: string; name: string; amount: number }> = [];

  for (const row of balances) {
    const raw = Number(row.netBottles);
    if (!Number.isFinite(raw)) continue;
    const net = Math.trunc(raw);
    if (net < 0) {
      debtors.push({ id: row.id, name: row.name, amount: -net });
    } else if (net > 0) {
      creditors.push({ id: row.id, name: row.name, amount: net });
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
 * 独立打水零和记账计算引擎：
 * - 每笔记录 winners 每人 +stake，losers 每人 -stake（支持 1v1 / 2v2）
 * - 严格保证所有参与者净胜瓶数之和为 0（当胜负人数相等时）
 */
export function computeWaterBalances(
  players: WaterPlayer[],
  entries: WaterEntry[]
): WaterBalanceRow[] {
  const map = new Map<string, WaterBalanceRow>();
  for (const p of players) {
    map.set(p.id, { id: p.id, name: p.name, netBottles: 0, wins: 0, losses: 0 });
  }

  for (const e of entries) {
    const parsedStake = Number(e.stake);
    const stake = Math.max(1, Math.floor(Number.isFinite(parsedStake) ? parsedStake : 1));
    const winnerSet = new Set(e.winners);
    const loserSet = new Set(e.losers);
    const validWinners = Array.from(winnerSet).filter((id) => !loserSet.has(id) && map.has(id));
    const validLosers = Array.from(loserSet).filter((id) => !winnerSet.has(id) && map.has(id));
    if (validWinners.length === 0 || validLosers.length === 0) continue;
    // 仅在有效胜负双方人数相等时计入，严格维护零和守恒
    if (validWinners.length !== validLosers.length) continue;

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

  return Array.from(map.values()).sort((a, b) => {
    if (b.netBottles !== a.netBottles) return b.netBottles - a.netBottles;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
}

export function buildWaterSettlementText(
  title: string,
  unitLabel: string,
  rows: WaterBalanceRow[],
  entryCount: number
): string {
  const lines = [
    `【${title}】打水结算`,
    `共记 ${entryCount} 笔 · 单位：${unitLabel}`,
    '— 净胜明细 —'
  ];
  for (const r of rows) {
    const sign = r.netBottles > 0 ? `+${r.netBottles}` : `${r.netBottles}`;
    lines.push(`${r.name}：${sign} ${unitLabel}（${r.wins}胜${r.losses}负）`);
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
