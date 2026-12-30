import type { DoublesMatch, RosterPlayer } from './rotation';

export type PerformanceWindow = 'all' | 'last_30_days';

export interface CompletedTournamentSnapshot {
  id: string;
  name: string;
  mode: 'multi_rotate' | 'fixed_pair_rr' | 'squad_doubles';
  modeLabel: string;
  courtCount: number;
  pointsPerGame: 11 | 15 | 21;
  finishedAt: number;
  updatedAtLabel: string;
  players: RosterPlayer[];
  matches: DoublesMatch[];
}

export interface RecentMatchRecord {
  tournamentId: string;
  tournamentName: string;
  matchId: string;
  partnerName: string;
  opponentNames: [string, string];
  myScore: number;
  oppScore: number;
  win: boolean;
  finishedAt: number;
}

export interface PartnerSynergy {
  partnerName: string;
  matches: number;
  wins: number;
  losses: number;
  winRate: number;
  pointDiff: number;
}

export interface RivalStats {
  name: string;
  games: number;
  wins: number;
  winRate: number;
}

export interface PerformanceStats {
  window: PerformanceWindow;
  playerName: string;
  tournamentsCompleted: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  winRate: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDiff: number;
  avgPointDiff: number;
  currentStreak: { type: 'win' | 'loss' | 'none'; count: number };
  bestWinStreak: number;
  clutchWins: number;
  topRival: RivalStats | null;
  last10: { wins: number; losses: number; results: boolean[] };
  partnerSynergy: PartnerSynergy[];
  recentMatches: RecentMatchRecord[];
}

export type PlayerPerformanceStats = PerformanceStats;

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function normName(name: string): string {
  return String(name || '').trim().toLowerCase();
}

function isPlaceholderPlayerId(rawId: unknown): boolean {
  const id = String(rawId || '').trim();
  if (!id) return true;
  const lower = id.toLowerCase();
  if (lower === 'undefined' || lower === 'null' || lower === 'unknown') return true;
  if (
    id.startsWith('__empty_slot') ||
    id.startsWith('__slot_') ||
    id.endsWith('__single_pad')
  ) {
    return true;
  }
  if (/^tp_\d+$/i.test(id)) return true;
  return false;
}

function getPlayerAggregateKey(player: RosterPlayer | undefined | null): string {
  if (!player) return '';
  const id = String(player.id || '').trim();
  if (!isPlaceholderPlayerId(id)) {
    return `id:${id}`;
  }
  const normalized = normName(player.name);
  return normalized ? `name:${normalized}` : '';
}

export function computePersonalPerformance(
  snapshots: CompletedTournamentSnapshot[],
  playerName: string,
  window: PerformanceWindow = 'all',
  nowMs: number = Date.now(),
  openid?: string
): PerformanceStats {
  const cleanName = String(playerName || '').trim();
  const target = normName(cleanName);
  const targetOpenId = String(openid || '').trim();
  const base: PerformanceStats = {
    window,
    playerName: cleanName,
    tournamentsCompleted: 0,
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    winRate: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    pointDiff: 0,
    avgPointDiff: 0,
    currentStreak: { type: 'none', count: 0 },
    bestWinStreak: 0,
    clutchWins: 0,
    topRival: null,
    last10: { wins: 0, losses: 0, results: [] },
    partnerSynergy: [],
    recentMatches: []
  };

  if ((!target && !targetOpenId) || !Array.isArray(snapshots) || snapshots.length === 0) {
    return base;
  }

  const partnerMap = new Map<
    string,
    { partnerName: string; matches: number; wins: number; losses: number; pointDiff: number }
  >();
  const rivalMap = new Map<string, { name: string; games: number; wins: number }>();
  const records: Array<RecentMatchRecord & { orderKey: number }> = [];

  for (const snap of snapshots) {
    if (!snap) continue;
    if (window === 'last_30_days' && snap.finishedAt < nowMs - THIRTY_DAYS_MS) {
      continue;
    }

    const matches = Array.isArray(snap.matches) ? snap.matches : [];
    let participatedInSnap = false;

    matches.forEach((m, idx) => {
      if (!m || m.status !== 'finished') return;
      if (m.scoreA === m.scoreB) return;

      let inA = -1;
      let inB = -1;
      if (targetOpenId) {
        inA = m.teamA.findIndex((p) => String(p.id || '').trim() === targetOpenId);
        if (inA === -1) {
          inB = m.teamB.findIndex((p) => String(p.id || '').trim() === targetOpenId);
        }
      }
      if (inA === -1 && inB === -1 && target) {
        inA = m.teamA.findIndex((p) => normName(p.name) === target);
        if (inA === -1) {
          inB = m.teamB.findIndex((p) => normName(p.name) === target);
        }
      }
      if (inA === -1 && inB === -1) return;

      participatedInSnap = true;
      const isA = inA !== -1;
      const myTeam = isA ? m.teamA : m.teamB;
      const oppTeam = isA ? m.teamB : m.teamA;
      const myIdx = isA ? inA : inB;
      const myPlayer = myTeam[myIdx];
      const myId = String(myPlayer?.id || '').trim();
      const myNorm = normName(myPlayer?.name || '');
      const isSelfPlayer = (candidate: RosterPlayer | undefined | null): boolean => {
        if (!candidate) return false;
        const cid = String(candidate.id || '').trim();
        const cNorm = normName(candidate.name);
        if (targetOpenId && cid && cid === targetOpenId) return true;
        if (myId && !isPlaceholderPlayerId(myId) && cid && cid === myId) return true;
        if (target && cNorm && cNorm === target) return true;
        if (myNorm && cNorm && cNorm === myNorm) return true;
        return false;
      };

      const partner = myTeam[myIdx === 0 ? 1 : 0];
      const myScore = isA ? m.scoreA : m.scoreB;
      const oppScore = isA ? m.scoreB : m.scoreA;
      const win = myScore > oppScore;

      base.matchesPlayed += 1;
      if (win) {
        base.wins += 1;
        if (myScore - oppScore <= 2) {
          base.clutchWins += 1;
        }
      } else {
        base.losses += 1;
      }
      base.pointsFor += myScore;
      base.pointsAgainst += oppScore;

      const partnerCleanName = String(partner?.name || '').trim();
      const hasValidPartner = Boolean(partner && partnerCleanName && !isSelfPlayer(partner));
      if (hasValidPartner && partner) {
        const key = getPlayerAggregateKey(partner);
        if (key) {
          const cur = partnerMap.get(key) || {
            partnerName: partnerCleanName,
            matches: 0,
            wins: 0,
            losses: 0,
            pointDiff: 0
          };
          cur.matches += 1;
          if (win) cur.wins += 1;
          else cur.losses += 1;
          cur.pointDiff += myScore - oppScore;
          partnerMap.set(key, cur);
        }
      }

      const validOpponents: string[] = [];
      const seenOppKeys = new Set<string>();
      for (const opp of oppTeam) {
        const oppName = String(opp?.name || '').trim();
        if (!oppName) continue;
        validOpponents.push(oppName);
        if (isSelfPlayer(opp)) continue;
        const oppKey = getPlayerAggregateKey(opp);
        if (!oppKey || seenOppKeys.has(oppKey)) continue;
        seenOppKeys.add(oppKey);
        const cur = rivalMap.get(oppKey) || { name: oppName, games: 0, wins: 0 };
        cur.games += 1;
        if (win) cur.wins += 1;
        rivalMap.set(oppKey, cur);
      }

      records.push({
        tournamentId: snap.id,
        tournamentName: snap.name,
        matchId: m.id,
        partnerName: hasValidPartner ? partnerCleanName : '单打',
        opponentNames:
          validOpponents.length >= 2
            ? [validOpponents[0], validOpponents[1]]
            : [validOpponents[0] || '对手', ''],
        myScore,
        oppScore,
        win,
        finishedAt: snap.finishedAt,
        orderKey: idx
      });
    });

    if (participatedInSnap) {
      base.tournamentsCompleted += 1;
    }
  }

  base.pointDiff = base.pointsFor - base.pointsAgainst;
  base.winRate =
    base.matchesPlayed > 0 ? Number((base.wins / base.matchesPlayed).toFixed(4)) : 0;
  base.avgPointDiff =
    base.matchesPlayed > 0 ? Number((base.pointDiff / base.matchesPlayed).toFixed(1)) : 0;

  // Newest first (avoid finishedAt * 10000 exceeding MAX_SAFE_INTEGER)
  records.sort((a, b) => b.finishedAt - a.finishedAt || b.orderKey - a.orderKey);
  base.recentMatches = records.map(({ orderKey: _unused, ...rest }) => rest);

  // Last 10
  const top10 = base.recentMatches.slice(0, 10);
  const last10Wins = top10.filter((r) => r.win).length;
  base.last10 = {
    wins: last10Wins,
    losses: top10.length - last10Wins,
    results: top10.map((r) => r.win)
  };

  // Current streak (from newest)
  if (base.recentMatches.length > 0) {
    const firstWin = base.recentMatches[0].win;
    let count = 0;
    for (const r of base.recentMatches) {
      if (r.win === firstWin) count += 1;
      else break;
    }
    base.currentStreak = { type: firstWin ? 'win' : 'loss', count };
  }

  // Best win streak (chronological)
  let run = 0;
  let best = 0;
  for (let i = base.recentMatches.length - 1; i >= 0; i -= 1) {
    if (base.recentMatches[i].win) {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  base.bestWinStreak = best;

  // Partner synergy sorted by Laplace-smoothed confidence score desc, then winRate, matches, pointDiff
  const confidenceScore = (p: { wins: number; matches: number }) => (p.wins + 1) / (p.matches + 2);
  base.partnerSynergy = Array.from(partnerMap.values())
    .map((p) => ({
      ...p,
      winRate: p.matches > 0 ? Number((p.wins / p.matches).toFixed(4)) : 0
    }))
    .sort((a, b) => {
      const scoreDiff = confidenceScore(b) - confidenceScore(a);
      if (Math.abs(scoreDiff) > 1e-9) return scoreDiff;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.matches !== a.matches) return b.matches - a.matches;
      return b.pointDiff - a.pointDiff;
    });

  // Top rival: lowest winRate among opponents faced >= 2 times, tie-break by more games
  const rivals = Array.from(rivalMap.values())
    .filter((r) => r.games >= 2)
    .map((r) => ({
      name: r.name,
      games: r.games,
      wins: r.wins,
      winRate: Number((r.wins / r.games).toFixed(4))
    }))
    .sort((a, b) => {
      if (a.winRate !== b.winRate) return a.winRate - b.winRate;
      if (b.games !== a.games) return b.games - a.games;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
  base.topRival = rivals[0] || null;

  return base;
}

export function formatPerformanceShareText(stats: PerformanceStats): string {
  const windowLabel = stats.window === 'last_30_days' ? '近 30 天' : '全部历史';
  const pct = `${Math.round(stats.winRate * 100)}%`;
  const diff = stats.pointDiff > 0 ? `+${stats.pointDiff}` : `${stats.pointDiff}`;
  const streak =
    stats.currentStreak.type === 'win'
      ? `${stats.currentStreak.count} 连胜`
      : stats.currentStreak.type === 'loss'
      ? `${stats.currentStreak.count} 连败`
      : '暂无连胜';
  const lines = [
    `【${stats.playerName || '我的'}羽球战绩卡 · ${windowLabel}】`,
    `胜率 ${pct}（${stats.wins}胜 ${stats.losses}负 · ${stats.tournamentsCompleted}场球局）`,
    `净胜分 ${diff} · 当前状态：${streak} · 最高 ${stats.bestWinStreak} 连胜`
  ];
  const topPartner = stats.partnerSynergy[0];
  if (topPartner) {
    lines.push(
      `黄金搭档：${topPartner.partnerName}（合拍 ${topPartner.matches} 场 · 胜率 ${Math.round(
        topPartner.winRate * 100
      )}%）`
    );
  }
  return lines.join('\n');
}
