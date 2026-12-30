import type { DoublesMatch, RosterPlayer, ScheduleMode } from './rotation';

export interface PlayerLoadStat {
  player: RosterPlayer;
  scheduled: number;
  maxConsecutive: number;
}

export type ScheduleFairnessGrade = '极佳' | '良好' | '可微调' | '待排阵';

export interface ScheduleFairnessReport {
  totalMatches: number;
  minScheduled: number;
  maxScheduled: number;
  loadGap: number;
  maxConsecutiveRounds: number;
  repeatedPartnerCount: number;
  fairnessGrade: ScheduleFairnessGrade;
  playerLoads: PlayerLoadStat[];
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

/**
 * 纯逻辑排阵公平度与上场均衡分析：
 * 评估每人出场数极差（loadGap）、最大连打轮数（maxConsecutiveRounds）与重复搭档次数。
 * - 0 场有效赛程返回「待排阵」，不误评「极佳」
 * - 综合纳入连续连打轮数降级与固搭模式（fixed_pair_rr）不计重复搭档惩罚
 */
export function analyzeScheduleFairness(
  players: RosterPlayer[],
  matches: DoublesMatch[],
  mode?: ScheduleMode
): ScheduleFairnessReport {
  const safeMatches = Array.isArray(matches) ? matches : [];
  const activeMatches = safeMatches.filter((m) => m && m.status !== 'canceled');

  if (!Array.isArray(players) || players.length === 0) {
    return {
      totalMatches: activeMatches.length,
      minScheduled: 0,
      maxScheduled: 0,
      loadGap: 0,
      maxConsecutiveRounds: 0,
      repeatedPartnerCount: 0,
      fairnessGrade: '待排阵',
      playerLoads: []
    };
  }

  if (activeMatches.length === 0) {
    return {
      totalMatches: 0,
      minScheduled: 0,
      maxScheduled: 0,
      loadGap: 0,
      maxConsecutiveRounds: 0,
      repeatedPartnerCount: 0,
      fairnessGrade: '待排阵',
      playerLoads: players.map((player) => ({
        player,
        scheduled: 0,
        maxConsecutive: 0
      }))
    };
  }

  const roundsByPlayer = new Map<string, Set<number>>();
  const scheduledCount = new Map<string, number>();
  for (const p of players) {
    roundsByPlayer.set(p.id, new Set<number>());
    scheduledCount.set(p.id, 0);
  }

  const partnerCounts = new Map<string, number>();
  const distinctRounds = new Set<number>();

  const isRealPlayer = (p: RosterPlayer | undefined | null) =>
    Boolean(p && String(p.name || '').trim() && !p.id.endsWith('__single_pad') && !p.id.startsWith('__empty_slot'));

  for (const m of activeMatches) {
    distinctRounds.add(m.round);
    const allFour = [m.teamA[0], m.teamA[1], m.teamB[0], m.teamB[1]].filter(isRealPlayer);
    for (const p of allFour) {
      scheduledCount.set(p.id, (scheduledCount.get(p.id) || 0) + 1);
      if (!roundsByPlayer.has(p.id)) roundsByPlayer.set(p.id, new Set<number>());
      roundsByPlayer.get(p.id)!.add(m.round);
    }

    if (isRealPlayer(m.teamA[0]) && isRealPlayer(m.teamA[1])) {
      const kA = pairKey(m.teamA[0].id, m.teamA[1].id);
      partnerCounts.set(kA, (partnerCounts.get(kA) || 0) + 1);
    }
    if (isRealPlayer(m.teamB[0]) && isRealPlayer(m.teamB[1])) {
      const kB = pairKey(m.teamB[0].id, m.teamB[1].id);
      partnerCounts.set(kB, (partnerCounts.get(kB) || 0) + 1);
    }
  }

  let repeatedPartnerCount = 0;
  for (const count of partnerCounts.values()) {
    if (count > 1) repeatedPartnerCount += count - 1;
  }

  const playerLoads: PlayerLoadStat[] = players.map((player) => {
    const rounds = Array.from(roundsByPlayer.get(player.id) || []).sort((a, b) => a - b);
    let maxStreak = 0;
    let cur = 0;
    let prev = -999;
    for (const r of rounds) {
      if (r === prev + 1) {
        cur += 1;
      } else {
        cur = 1;
      }
      if (cur > maxStreak) maxStreak = cur;
      prev = r;
    }
    return {
      player,
      scheduled: scheduledCount.get(player.id) || 0,
      maxConsecutive: maxStreak
    };
  });

  const counts = playerLoads.map((x) => x.scheduled);
  const minScheduled = Math.min(...counts);
  const maxScheduled = Math.max(...counts);
  const loadGap = maxScheduled - minScheduled;
  const maxConsecutiveRounds = Math.max(0, ...playerLoads.map((x) => x.maxConsecutive));

  // 固搭模式搭档固定本就不算重复搭档惩罚
  const partnerPenaltyCount = mode === 'fixed_pair_rr' ? 0 : repeatedPartnerCount;
  const hasBench = distinctRounds.size > minScheduled;
  const consecutiveSevere = hasBench ? maxConsecutiveRounds >= 4 : maxConsecutiveRounds >= 8;
  const consecutiveModerate = hasBench ? maxConsecutiveRounds >= 3 : maxConsecutiveRounds >= 6;

  let fairnessGrade: ScheduleFairnessGrade = '极佳';
  if (loadGap >= 2 || partnerPenaltyCount >= 3 || consecutiveSevere) {
    fairnessGrade = '可微调';
  } else if (loadGap === 1 || partnerPenaltyCount >= 1 || consecutiveModerate) {
    fairnessGrade = '良好';
  }

  return {
    totalMatches: activeMatches.length,
    minScheduled,
    maxScheduled,
    loadGap,
    maxConsecutiveRounds,
    repeatedPartnerCount,
    fairnessGrade,
    playerLoads: playerLoads.sort((a, b) => b.scheduled - a.scheduled)
  };
}
