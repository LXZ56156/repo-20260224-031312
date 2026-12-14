import type { PlayerGender } from './rosterImport';

export interface RosterPlayer {
  id: string;
  name: string;
  gender: PlayerGender;
}

export interface DoublesMatch {
  id: string;
  round: number;
  court: number;
  teamA: [RosterPlayer, RosterPlayer];
  teamB: [RosterPlayer, RosterPlayer];
  scoreA: number;
  scoreB: number;
  status: 'pending' | 'playing' | 'finished';
}

export interface PlayerStanding {
  player: RosterPlayer;
  played: number;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDiff: number;
  winRate: number;
}

export interface ScheduleOptions {
  preferMixedDoubles?: boolean;
}

/**
 * 确定性双打轮转排阵器：
 * - 优先均衡每个人的上场次数，尽量减少重复搭档
 * - 可选开启混双性别均衡，优先让两边男女配置对称（如 1男1女 vs 1男1女）
 */
export function generateDoublesSchedule(
  players: RosterPlayer[],
  courtCount: number,
  roundsCount: number,
  options: ScheduleOptions = {}
): DoublesMatch[] {
  if (players.length < 4 || roundsCount <= 0) return [];
  const preferMixed = Boolean(options.preferMixedDoubles);
  const effectiveCourts = Math.max(1, Math.min(courtCount, Math.floor(players.length / 4)));
  const playCount = new Map<string, number>();
  const partnerCount = new Map<string, number>();

  for (const p of players) playCount.set(p.id, 0);

  const pairKey = (a: string, b: string) => (a < b ? `${a}::${b}` : `${b}::${a}`);
  const getPartnerPenalty = (a: string, b: string) => partnerCount.get(pairKey(a, b)) || 0;
  const getGenderMismatchPenalty = (
    teamA: [RosterPlayer, RosterPlayer],
    teamB: [RosterPlayer, RosterPlayer]
  ) => {
    if (!preferMixed) return 0;
    const malesA = teamA.filter((p) => p.gender === 'male').length;
    const malesB = teamB.filter((p) => p.gender === 'male').length;
    const femalesA = teamA.filter((p) => p.gender === 'female').length;
    const femalesB = teamB.filter((p) => p.gender === 'female').length;
    return Math.abs(malesA - malesB) * 2 + Math.abs(femalesA - femalesB) * 2;
  };

  const matches: DoublesMatch[] = [];

  for (let round = 1; round <= roundsCount; round += 1) {
    // Sort by least played first, with deterministic round-based tie-breaker
    const sorted = [...players].sort((a, b) => {
      const diff = (playCount.get(a.id) || 0) - (playCount.get(b.id) || 0);
      if (diff !== 0) return diff;
      const idxA = (players.indexOf(a) + round * 3) % players.length;
      const idxB = (players.indexOf(b) + round * 3) % players.length;
      return idxA - idxB;
    });

    const roundPool = sorted.slice(0, effectiveCourts * 4);

    for (let c = 0; c < effectiveCourts; c += 1) {
      const group = roundPool.slice(c * 4, c * 4 + 4);
      if (group.length < 4) break;

      // Pick the pairing among 3 possible 2v2 splits with minimal repeat-partner penalty
      const splits: Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]> = [
        [
          [group[0], group[1]],
          [group[2], group[3]]
        ],
        [
          [group[0], group[2]],
          [group[1], group[3]]
        ],
        [
          [group[0], group[3]],
          [group[1], group[2]]
        ]
      ];

      let bestSplit = splits[0];
      let bestCost = Infinity;
      for (const split of splits) {
        const cost =
          getPartnerPenalty(split[0][0].id, split[0][1].id) +
          getPartnerPenalty(split[1][0].id, split[1][1].id) +
          getGenderMismatchPenalty(split[0], split[1]);
        if (cost < bestCost) {
          bestCost = cost;
          bestSplit = split;
        }
      }

      const [teamA, teamB] = bestSplit;
      for (const p of [...teamA, ...teamB]) {
        playCount.set(p.id, (playCount.get(p.id) || 0) + 1);
      }
      const keyA = pairKey(teamA[0].id, teamA[1].id);
      const keyB = pairKey(teamB[0].id, teamB[1].id);
      partnerCount.set(keyA, (partnerCount.get(keyA) || 0) + 1);
      partnerCount.set(keyB, (partnerCount.get(keyB) || 0) + 1);

      matches.push({
        id: `r${round}_c${c + 1}`,
        round,
        court: c + 1,
        teamA,
        teamB,
        scoreA: 0,
        scoreB: 0,
        status: round === 1 ? 'playing' : 'pending'
      });
    }
  }

  return matches;
}

export function computeStandings(
  players: RosterPlayer[],
  matches: DoublesMatch[]
): PlayerStanding[] {
  const map = new Map<string, PlayerStanding>();
  for (const p of players) {
    map.set(p.id, {
      player: p,
      played: 0,
      wins: 0,
      losses: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      pointDiff: 0,
      winRate: 0
    });
  }

  for (const m of matches) {
    if (m.status !== 'finished' || m.scoreA === m.scoreB) continue;
    const aWon = m.scoreA > m.scoreB;
    for (const p of m.teamA) {
      const row = map.get(p.id);
      if (!row) continue;
      row.played += 1;
      if (aWon) row.wins += 1;
      else row.losses += 1;
      row.pointsFor += m.scoreA;
      row.pointsAgainst += m.scoreB;
    }
    for (const p of m.teamB) {
      const row = map.get(p.id);
      if (!row) continue;
      row.played += 1;
      if (!aWon) row.wins += 1;
      else row.losses += 1;
      row.pointsFor += m.scoreB;
      row.pointsAgainst += m.scoreA;
    }
  }

  const rows = Array.from(map.values()).map((row) => ({
    ...row,
    pointDiff: row.pointsFor - row.pointsAgainst,
    winRate: row.played > 0 ? Math.round((row.wins / row.played) * 100) : 0
  }));

  return rows.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.pointDiff !== a.pointDiff) return b.pointDiff - a.pointDiff;
    if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
    return a.player.name.localeCompare(b.player.name, 'zh-CN');
  });
}
