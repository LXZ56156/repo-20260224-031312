import type { PlayerGender } from './rosterImport';

export type ScheduleMode = 'multi_rotate' | 'fixed_pair_rr' | 'squad_doubles';
export type PlayerSquad = 'A' | 'B';

/**
 * 依据分制返回单局录分绝对上限（与云函数 submitScore/lib/score.js 对齐）：
 * - 11分制：11 分封顶
 * - 15分制：15 分封顶
 * - 21分制：30 分封顶（20平后领先2分，30分封顶）
 */
export function getScoreCapForPointsPerGame(pointsPerGame: 11 | 15 | 21): number {
  if (pointsPerGame === 11) return 11;
  if (pointsPerGame === 15) return 15;
  return 30;
}

/**
 * 依据当前双方比分返回实时 +1 上限（防止 21分制未进入 20 平前误按到 22+）：
 * - 11/15分制：固定 11/15 分
 * - 21分制：对手 < 20 时上限 21；对手 >= 20（进入平分加赛）后放宽至 30 分封顶
 */
export function getDynamicScoreCap(
  pointsPerGame: 11 | 15 | 21,
  opponentScore: number
): number {
  if (pointsPerGame === 11) return 11;
  if (pointsPerGame === 15) return 15;
  return opponentScore >= 20 ? 30 : 21;
}

export interface RosterPlayer {
  id: string;
  name: string;
  gender: PlayerGender;
  squad?: PlayerSquad;
}

export interface DoublesMatch {
  id: string;
  round: number;
  court: number;
  cloudRoundIndex?: number;
  cloudMatchIndex?: number;
  teamA: [RosterPlayer, RosterPlayer];
  teamB: [RosterPlayer, RosterPlayer];
  scoreA: number;
  scoreB: number;
  status: 'pending' | 'playing' | 'finished' | 'canceled';
  /** 最近得分轨迹（最多保留 12 球，用于双色势头波峰条，纯前端轻量可选字段） */
  rallyHistory?: Array<'A' | 'B'>;
  /** 最近一次发球/得分方（用于极简双打半场发球线框） */
  lastServer?: 'A' | 'B';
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

export interface SquadTotals {
  winsA: number;
  winsB: number;
  pointsA: number;
  pointsB: number;
  finishedMatches: number;
}

export interface ScheduleOptions {
  preferMixedDoubles?: boolean;
  existingMatches?: DoublesMatch[];
}

function buildUniqueMatchId(round: number, court: number, existingIds: Set<string>): string {
  const base = `r${round}_c${court}`;
  if (!existingIds.has(base)) {
    existingIds.add(base);
    return base;
  }
  let suffix = 2;
  while (existingIds.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  const unique = `${base}_${suffix}`;
  existingIds.add(unique);
  return unique;
}

function seedStatsFromMatches(
  existingMatches: DoublesMatch[] | undefined,
  playCount: Map<string, number>,
  partnerCount: Map<string, number>,
  pairKey: (a: string, b: string) => string,
  existingIds: Set<string>,
  pairLastRound?: Map<string, number>,
  matchupCount?: Map<string, number>
): number {
  if (!Array.isArray(existingMatches) || existingMatches.length === 0) return 0;
  let maxRound = 0;
  for (const m of existingMatches) {
    if (m.id) existingIds.add(m.id);
    if (m.round > maxRound) maxRound = m.round;
    if (m.status === 'canceled') continue;
    for (const p of [...m.teamA, ...m.teamB]) {
      if (p.id && playCount.has(p.id)) {
        playCount.set(p.id, (playCount.get(p.id) || 0) + 1);
      }
    }
    const hasA = Boolean(m.teamA[0]?.id && m.teamA[1]?.id);
    const hasB = Boolean(m.teamB[0]?.id && m.teamB[1]?.id);
    let kA = '';
    let kB = '';
    if (hasA) {
      kA = pairKey(m.teamA[0].id, m.teamA[1].id);
      partnerCount.set(kA, (partnerCount.get(kA) || 0) + 1);
      if (pairLastRound) {
        pairLastRound.set(kA, Math.max(pairLastRound.get(kA) || 0, m.round));
      }
    }
    if (hasB) {
      kB = pairKey(m.teamB[0].id, m.teamB[1].id);
      partnerCount.set(kB, (partnerCount.get(kB) || 0) + 1);
      if (pairLastRound) {
        pairLastRound.set(kB, Math.max(pairLastRound.get(kB) || 0, m.round));
      }
    }
    if (hasA && hasB && matchupCount) {
      const mk = kA < kB ? `${kA} vs ${kB}` : `${kB} vs ${kA}`;
      matchupCount.set(mk, (matchupCount.get(mk) || 0) + 1);
    }
  }
  return maxRound;
}

/**
 * 确定性双打轮转排阵器（多人轮转 multi_rotate）：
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
  const pairLastRound = new Map<string, number>();
  const matchupCount = new Map<string, number>();
  const existingIds = new Set<string>();

  for (const p of players) playCount.set(p.id, 0);

  const pairKey = (a: string, b: string) => (a < b ? `${a}::${b}` : `${b}::${a}`);
  const matchupKey = (teamA: [RosterPlayer, RosterPlayer], teamB: [RosterPlayer, RosterPlayer]) => {
    const kA = pairKey(teamA[0].id, teamA[1].id);
    const kB = pairKey(teamB[0].id, teamB[1].id);
    return kA < kB ? `${kA} vs ${kB}` : `${kB} vs ${kA}`;
  };
  const roundOffset = seedStatsFromMatches(
    options.existingMatches,
    playCount,
    partnerCount,
    pairKey,
    existingIds,
    pairLastRound,
    matchupCount
  );
  const hasMixedGenderOptimization =
    preferMixed &&
    players.some((p) => p.gender === 'male') &&
    players.some((p) => p.gender === 'female');

  const getPartnerPenalty = (a: RosterPlayer, b: RosterPlayer, effectiveRound: number) => {
    const key = pairKey(a.id, b.id);
    const count = partnerCount.get(key) || 0;
    let penalty = count * (count + 1) * 50;
    if (
      preferMixed &&
      a.gender !== 'unknown' &&
      b.gender !== 'unknown' &&
      a.gender === b.gender
    ) {
      penalty += 0.5;
    }
    const lastRound = pairLastRound.get(key) || 0;
    if (lastRound > 0) {
      const gap = Math.max(1, effectiveRound - lastRound);
      penalty += Math.max(0, 8 - gap) * 0.05;
    }
    return penalty;
  };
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
  const getMatchupPenalty = (
    teamA: [RosterPlayer, RosterPlayer],
    teamB: [RosterPlayer, RosterPlayer]
  ) => {
    const count = matchupCount.get(matchupKey(teamA, teamB)) || 0;
    return count * 1.5;
  };

  const pairFourTeamsIntoTwoMatches = (
    teams: Array<[RosterPlayer, RosterPlayer]>
  ): {
    pairings: Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]>;
    genderCost: number;
  } => {
    const candidates: Array<Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]>> = [
      [
        [teams[0], teams[1]],
        [teams[2], teams[3]]
      ],
      [
        [teams[0], teams[2]],
        [teams[1], teams[3]]
      ],
      [
        [teams[0], teams[3]],
        [teams[1], teams[2]]
      ]
    ];
    let bestPairings = candidates[0];
    let bestGenderCost = Infinity;
    for (const cand of candidates) {
      const cost =
        getGenderMismatchPenalty(cand[0][0], cand[0][1]) +
        getGenderMismatchPenalty(cand[1][0], cand[1][1]) +
        getMatchupPenalty(cand[0][0], cand[0][1]) +
        getMatchupPenalty(cand[1][0], cand[1][1]);
      if (cost < bestGenderCost) {
        bestGenderCost = cost;
        bestPairings = cand;
      }
    }
    return { pairings: bestPairings, genderCost: bestGenderCost };
  };

  const buildBestEightPlayerRound = (
    pool: RosterPlayer[],
    effectiveRound: number
  ): Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]> => {
    let bestPairings: Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]> = [
      [
        [pool[0], pool[1]],
        [pool[2], pool[3]]
      ],
      [
        [pool[4], pool[5]],
        [pool[6], pool[7]]
      ]
    ];
    let bestCost = Infinity;

    for (let i = 1; i < 8; i += 1) {
      const p1: [RosterPlayer, RosterPlayer] = [pool[0], pool[i]];
      const c1 = getPartnerPenalty(p1[0], p1[1], effectiveRound);
      if (c1 >= bestCost) continue;

      const rem6: RosterPlayer[] = [];
      for (let k = 1; k < 8; k += 1) {
        if (k !== i) rem6.push(pool[k]);
      }

      for (let j = 1; j < 6; j += 1) {
        const p2: [RosterPlayer, RosterPlayer] = [rem6[0], rem6[j]];
        const c2 = c1 + getPartnerPenalty(p2[0], p2[1], effectiveRound);
        if (c2 >= bestCost) continue;

        const rem4: RosterPlayer[] = [];
        for (let k = 1; k < 6; k += 1) {
          if (k !== j) rem4.push(rem6[k]);
        }

        const splits4: Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]> = [
          [
            [rem4[0], rem4[1]],
            [rem4[2], rem4[3]]
          ],
          [
            [rem4[0], rem4[2]],
            [rem4[1], rem4[3]]
          ],
          [
            [rem4[0], rem4[3]],
            [rem4[1], rem4[2]]
          ]
        ];

        for (const [p3, p4] of splits4) {
          const partnerCost =
            c2 +
            getPartnerPenalty(p3[0], p3[1], effectiveRound) +
            getPartnerPenalty(p4[0], p4[1], effectiveRound);
          if (partnerCost >= bestCost) continue;

          const { pairings, genderCost } = pairFourTeamsIntoTwoMatches([p1, p2, p3, p4]);
          const totalCost = partnerCost + genderCost;
          if (totalCost < bestCost) {
            bestCost = totalCost;
            bestPairings = pairings;
          }
        }
      }
    }

    return bestPairings;
  };

  const buildGreedyPoolRound = (
    pool: RosterPlayer[],
    effectiveRound: number
  ): Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]> => {
    const remaining = [...pool];
    const teams: Array<[RosterPlayer, RosterPlayer]> = [];

    while (remaining.length >= 2) {
      const first = remaining.shift()!;
      let bestIdx = 0;
      let bestCost = Infinity;
      for (let i = 0; i < remaining.length; i += 1) {
        const cand = remaining[i];
        const cost = getPartnerPenalty(first, cand, effectiveRound);
        if (cost < bestCost) {
          bestCost = cost;
          bestIdx = i;
        }
      }
      const second = remaining.splice(bestIdx, 1)[0];
      teams.push([first, second]);
    }

    const pairings: Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]> = [];
    const availTeams = [...teams];
    while (availTeams.length >= 2) {
      const teamA = availTeams.shift()!;
      let bestIdx = 0;
      let bestCost = Infinity;
      for (let i = 0; i < availTeams.length; i += 1) {
        const cost =
          getGenderMismatchPenalty(teamA, availTeams[i]) +
          getMatchupPenalty(teamA, availTeams[i]);
        if (cost < bestCost) {
          bestCost = cost;
          bestIdx = i;
        }
      }
      const teamB = availTeams.splice(bestIdx, 1)[0];
      pairings.push([teamA, teamB]);
    }
    return pairings;
  };

  const matches: DoublesMatch[] = [];

  for (let round = 1; round <= roundsCount; round += 1) {
    const effectiveRound = roundOffset + round;
    let roundPairings: Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]>;

    if (
      players.length === 8 &&
      effectiveCourts === 2 &&
      roundOffset === 0 &&
      round <= 7 &&
      !hasMixedGenderOptimization
    ) {
      // K8 1-factorization (Circle Method): guarantees 0 duplicate partners across rounds 1..7
      const r = (round - 1) % 7;
      const teams: Array<[RosterPlayer, RosterPlayer]> = [
        [players[7], players[r]],
        [players[(r + 1) % 7], players[(r + 6) % 7]],
        [players[(r + 2) % 7], players[(r + 5) % 7]],
        [players[(r + 3) % 7], players[(r + 4) % 7]]
      ];
      roundPairings = pairFourTeamsIntoTwoMatches(teams).pairings;
    } else {
      // Sort by least played first, with deterministic round-based tie-breaker
      const sorted = [...players].sort((a, b) => {
        const diff = (playCount.get(a.id) || 0) - (playCount.get(b.id) || 0);
        if (diff !== 0) return diff;
        const idxA = (players.indexOf(a) + effectiveRound * 5) % players.length;
        const idxB = (players.indexOf(b) + effectiveRound * 5) % players.length;
        return idxA - idxB;
      });

      const roundPool = sorted.slice(0, effectiveCourts * 4);

      if (roundPool.length === 8) {
        roundPairings = buildBestEightPlayerRound(roundPool, effectiveRound);
      } else if (roundPool.length === 4) {
        const splits: Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]> = [
          [
            [roundPool[0], roundPool[1]],
            [roundPool[2], roundPool[3]]
          ],
          [
            [roundPool[0], roundPool[2]],
            [roundPool[1], roundPool[3]]
          ],
          [
            [roundPool[0], roundPool[3]],
            [roundPool[1], roundPool[2]]
          ]
        ];
        let bestSplit = splits[0];
        let bestCost = Infinity;
        for (const split of splits) {
          const cost =
            getPartnerPenalty(split[0][0], split[0][1], effectiveRound) +
            getPartnerPenalty(split[1][0], split[1][1], effectiveRound) +
            getGenderMismatchPenalty(split[0], split[1]) +
            getMatchupPenalty(split[0], split[1]);
          if (cost < bestCost) {
            bestCost = cost;
            bestSplit = split;
          }
        }
        roundPairings = [bestSplit];
      } else {
        roundPairings = buildGreedyPoolRound(roundPool, effectiveRound);
      }
    }

    roundPairings.forEach(([teamA, teamB], c) => {
      for (const p of [...teamA, ...teamB]) {
        playCount.set(p.id, (playCount.get(p.id) || 0) + 1);
      }
      const keyA = pairKey(teamA[0].id, teamA[1].id);
      const keyB = pairKey(teamB[0].id, teamB[1].id);
      partnerCount.set(keyA, (partnerCount.get(keyA) || 0) + 1);
      partnerCount.set(keyB, (partnerCount.get(keyB) || 0) + 1);
      pairLastRound.set(keyA, effectiveRound);
      pairLastRound.set(keyB, effectiveRound);
      const mk = matchupKey(teamA, teamB);
      matchupCount.set(mk, (matchupCount.get(mk) || 0) + 1);

      matches.push({
        id: buildUniqueMatchId(effectiveRound, c + 1, existingIds),
        round: effectiveRound,
        court: c + 1,
        teamA,
        teamB,
        scoreA: 0,
        scoreB: 0,
        status: effectiveRound === 1 ? 'playing' : 'pending'
      });
    });
  }

  return matches;
}

export interface FixedPairPartition {
  pairs: Array<[RosterPlayer, RosterPlayer]>;
  unpairedPlayer: RosterPlayer | null;
}

/**
 * 将名单按顺序两两配对，奇数人数时清晰标识末位轮空球友
 */
export function getFixedPairPartition(players: RosterPlayer[]): FixedPairPartition {
  if (!Array.isArray(players) || players.length === 0) {
    return { pairs: [], unpairedPlayer: null };
  }
  const pairCount = Math.floor(players.length / 2);
  const pairs: Array<[RosterPlayer, RosterPlayer]> = [];
  for (let i = 0; i < pairCount; i += 1) {
    pairs.push([players[i * 2], players[i * 2 + 1]]);
  }
  const unpairedPlayer = players.length % 2 === 1 ? players[players.length - 1] : null;
  return { pairs, unpairedPlayer };
}

/**
 * 固定搭档循环赛排阵器（fixed_pair_rr）：
 * - 按名单两两成对（0&1, 2&3, ...）形成固定双打组合，全程不拆对
 * - 使用圆桌法（Circle Method）生成无重复对阵的循环赛轮次
 */
export function generateFixedPairSchedule(
  players: RosterPlayer[],
  courtCount: number,
  roundsCount: number,
  options: ScheduleOptions = {}
): DoublesMatch[] {
  const { pairs } = getFixedPairPartition(players);
  if (pairs.length < 2 || roundsCount <= 0) return [];

  // Circle method needs even number of slots (add null bye if odd)
  const slots: Array<[RosterPlayer, RosterPlayer] | null> = [...pairs];
  if (slots.length % 2 === 1) {
    slots.push(null);
  }
  const n = slots.length;
  const maxCourts = Math.max(1, Math.min(courtCount, Math.floor(pairs.length / 2)));

  // Pre-build a full circle-method matchup queue, splitting each cycle round into court-sized batches
  // so no pairings are dropped when courtCount < pairs.length / 2.
  const rotation = slots.slice(1);
  const existingIds = new Set<string>();
  let existingRounds = 0;
  if (Array.isArray(options.existingMatches)) {
    for (const item of options.existingMatches) {
      if (item.id) existingIds.add(item.id);
      if (item.round > existingRounds) existingRounds = item.round;
    }
  }
  const batchesNeeded = existingRounds + roundsCount;
  const allBatches: Array<Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]>> = [];

  while (allBatches.length < batchesNeeded) {
    const line = [slots[0], ...rotation];
    const roundPairings: Array<[[RosterPlayer, RosterPlayer], [RosterPlayer, RosterPlayer]]> = [];
    for (let i = 0; i < n / 2; i += 1) {
      const teamA = line[i];
      const teamB = line[n - 1 - i];
      if (!teamA || !teamB) continue;
      roundPairings.push([teamA, teamB]);
    }
    for (let start = 0; start < roundPairings.length; start += maxCourts) {
      allBatches.push(roundPairings.slice(start, start + maxCourts));
    }
    const last = rotation.pop();
    if (last !== undefined) {
      rotation.unshift(last);
    }
  }

  const matches: DoublesMatch[] = [];
  const selectedBatches = allBatches.slice(existingRounds, existingRounds + roundsCount);
  selectedBatches.forEach((batch, idx) => {
    const round = existingRounds + idx + 1;
    batch.forEach(([teamA, teamB], cIdx) => {
      matches.push({
        id: buildUniqueMatchId(round, cIdx + 1, existingIds),
        round,
        court: cIdx + 1,
        teamA,
        teamB,
        scoreA: 0,
        scoreB: 0,
        status: round === 1 ? 'playing' : 'pending'
      });
    });
  });

  return matches;
}

/**
 * 小队双打对抗排阵器（squad_doubles）：
 * - 红队 (squad === 'A') vs 蓝队 (squad === 'B')，未指定小队时按奇偶自动均衡分配
 * - 每场严格保证 teamA 来自红队、teamB 来自蓝队，同时均衡队内出场次数与减少重复搭档
 */
export function generateSquadDoublesSchedule(
  players: RosterPlayer[],
  courtCount: number,
  roundsCount: number,
  options: ScheduleOptions = {}
): DoublesMatch[] {
  if (players.length < 4 || roundsCount <= 0) return [];

  const squadA: RosterPlayer[] = [];
  const squadB: RosterPlayer[] = [];

  players.forEach((p, idx) => {
    const target = p.squad ?? (idx % 2 === 0 ? 'A' : 'B');
    if (target === 'A') squadA.push({ ...p, squad: 'A' });
    else squadB.push({ ...p, squad: 'B' });
  });

  if (squadA.length < 2 || squadB.length < 2) return [];

  const maxCourts = Math.max(
    1,
    Math.min(courtCount, Math.floor(squadA.length / 2), Math.floor(squadB.length / 2))
  );

  const playCount = new Map<string, number>();
  const partnerCount = new Map<string, number>();
  const existingIds = new Set<string>();
  for (const p of [...squadA, ...squadB]) playCount.set(p.id, 0);

  const pairKey = (a: string, b: string) => (a < b ? `${a}::${b}` : `${b}::${a}`);
  const roundOffset = seedStatsFromMatches(
    options.existingMatches,
    playCount,
    partnerCount,
    pairKey,
    existingIds
  );

  const pickPairsFromSquad = (
    squad: RosterPlayer[],
    count: number,
    round: number
  ): Array<[RosterPlayer, RosterPlayer]> => {
    const sorted = [...squad].sort((a, b) => {
      const diff = (playCount.get(a.id) || 0) - (playCount.get(b.id) || 0);
      if (diff !== 0) return diff;
      const idxA = (squad.indexOf(a) + round) % squad.length;
      const idxB = (squad.indexOf(b) + round) % squad.length;
      return idxA - idxB;
    });

    const selected = sorted.slice(0, count * 2);
    const remaining = [...selected];
    const result: Array<[RosterPlayer, RosterPlayer]> = [];

    while (remaining.length >= 2) {
      const first = remaining.shift()!;
      let bestIdx = 0;
      let bestPenalty = Infinity;
      for (let i = 0; i < remaining.length; i += 1) {
        const penalty = partnerCount.get(pairKey(first.id, remaining[i].id)) || 0;
        if (penalty < bestPenalty) {
          bestPenalty = penalty;
          bestIdx = i;
        }
      }
      const second = remaining.splice(bestIdx, 1)[0];
      result.push([first, second]);
    }
    return result;
  };

  const matches: DoublesMatch[] = [];

  for (let round = 1; round <= roundsCount; round += 1) {
    const effectiveRound = roundOffset + round;
    const pairsA = pickPairsFromSquad(squadA, maxCourts, effectiveRound);
    const pairsB = pickPairsFromSquad(squadB, maxCourts, effectiveRound);
    const courtsThisRound = Math.min(pairsA.length, pairsB.length);

    for (let c = 0; c < courtsThisRound; c += 1) {
      const teamA = pairsA[c];
      const teamB = pairsB[c];
      for (const p of [...teamA, ...teamB]) {
        playCount.set(p.id, (playCount.get(p.id) || 0) + 1);
      }
      const keyA = pairKey(teamA[0].id, teamA[1].id);
      const keyB = pairKey(teamB[0].id, teamB[1].id);
      partnerCount.set(keyA, (partnerCount.get(keyA) || 0) + 1);
      partnerCount.set(keyB, (partnerCount.get(keyB) || 0) + 1);

      matches.push({
        id: buildUniqueMatchId(effectiveRound, c + 1, existingIds),
        round: effectiveRound,
        court: c + 1,
        teamA,
        teamB,
        scoreA: 0,
        scoreB: 0,
        status: effectiveRound === 1 ? 'playing' : 'pending'
      });
    }
  }

  return matches;
}

/** 统一赛制排阵入口 */
export function generateModeSchedule(
  mode: ScheduleMode,
  players: RosterPlayer[],
  courtCount: number,
  roundsCount: number,
  options: ScheduleOptions = {}
): DoublesMatch[] {
  if (mode === 'fixed_pair_rr') {
    return generateFixedPairSchedule(players, courtCount, roundsCount, options);
  }
  if (mode === 'squad_doubles') {
    return generateSquadDoublesSchedule(players, courtCount, roundsCount, options);
  }
  return generateDoublesSchedule(players, courtCount, roundsCount, options);
}

export function computeSquadTotals(matches: DoublesMatch[]): SquadTotals {
  let winsA = 0;
  let winsB = 0;
  let pointsA = 0;
  let pointsB = 0;
  let finishedMatches = 0;

  for (const m of matches) {
    if (
      m.status !== 'finished' ||
      !Number.isFinite(m.scoreA) ||
      !Number.isFinite(m.scoreB) ||
      m.scoreA === m.scoreB
    ) {
      continue;
    }
    finishedMatches += 1;
    pointsA += m.scoreA;
    pointsB += m.scoreB;
    if (m.scoreA > m.scoreB) winsA += 1;
    else if (m.scoreB > m.scoreA) winsB += 1;
  }

  return { winsA, winsB, pointsA, pointsB, finishedMatches };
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
    if (m.status !== 'finished' || !Number.isFinite(m.scoreA) || !Number.isFinite(m.scoreB) || m.scoreA === m.scoreB) continue;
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

export interface LobbyReadinessResult {
  ready: boolean;
  activeCourts: number;
  benchPerRound: number;
  summary: string;
  warning?: string;
}

/**
 * 返回指定轮次没有任何出场记录的轮空球友列表（保持 players 原始顺序）
 */
export function getRoundBenchPlayers(
  players: RosterPlayer[],
  matches: DoublesMatch[],
  round: number
): RosterPlayer[] {
  if (!Array.isArray(players) || players.length === 0) return [];
  const activeIds = new Set<string>();
  if (Array.isArray(matches)) {
    for (const m of matches) {
      if (!m || m.round !== round || m.status === 'canceled') continue;
      for (const p of [...m.teamA, ...m.teamB]) {
        if (p?.id) activeIds.add(p.id);
      }
    }
  }
  return players.filter((p) => !activeIds.has(p.id));
}

/**
 * 评估开赛大厅就绪状态（双打每片场需 4 人），并按赛制补充小队失衡与固搭奇数轮空提示
 */
export function evaluateLobbyReadiness(
  playerCount: number,
  courtCount: number,
  roundsCount: number,
  mode: ScheduleMode,
  players?: RosterPlayer[]
): LobbyReadinessResult {
  void roundsCount;
  const safePlayers = Math.max(
    0,
    Math.floor(
      Number.isFinite(playerCount)
        ? playerCount
        : Array.isArray(players)
        ? players.length
        : 0
    )
  );
  const safeCourts = Math.max(1, Math.floor(Number.isFinite(courtCount) ? courtCount : 1));
  let activeCourts = Math.min(safeCourts, Math.floor(safePlayers / 4));
  let benchPerRound = Math.max(0, safePlayers - activeCourts * 4);

  if (safePlayers < 4) {
    return {
      ready: false,
      activeCourts: 0,
      benchPerRound: safePlayers,
      summary: `当前 ${safePlayers} 人 · 至少需 4 人开赛`,
      warning: '至少需 4 人开赛'
    };
  }

  if (mode === 'squad_doubles' && Array.isArray(players) && players.length > 0) {
    let countA = 0;
    let countB = 0;
    players.forEach((p, idx) => {
      const squad = p.squad ?? (idx % 2 === 0 ? 'A' : 'B');
      if (squad === 'A') countA += 1;
      else countB += 1;
    });
    if (countA < 2 || countB < 2) {
      return {
        ready: false,
        activeCourts: 0,
        benchPerRound: safePlayers,
        summary: `红队 ${countA}人 / 蓝队 ${countB}人 · 每队至少需 2 人`,
        warning: '红蓝两队每队至少需 2 人才能开赛'
      };
    }
    activeCourts = Math.min(safeCourts, Math.floor(countA / 2), Math.floor(countB / 2));
    benchPerRound = Math.max(0, safePlayers - activeCourts * 4);
    const benchSuffix = benchPerRound > 0 ? ` · 每轮轮空${benchPerRound}人` : '';
    const summary = `已就绪 · ${safePlayers}人 · ${activeCourts}片场地${benchSuffix}`;
    let warning: string | undefined;
    if (countA !== countB && activeCourts < safeCourts) {
      warning = `红${countA}人/蓝${countB}人人数不均，当前仅开${activeCourts}片场地`;
    } else if (countA !== countB) {
      warning = `红队${countA}人、蓝队${countB}人，建议均衡分队`;
    } else if (activeCourts < safeCourts) {
      warning = `${safePlayers}人开${activeCourts}片场地 · 满${safeCourts}片需${safeCourts * 4}人`;
    }
    return {
      ready: true,
      activeCourts,
      benchPerRound,
      summary,
      ...(warning ? { warning } : {})
    };
  }

  const benchSuffix = benchPerRound > 0 ? ` · 每轮轮空${benchPerRound}人` : '';
  const summary = `已就绪 · ${safePlayers}人 · ${activeCourts}片场地${benchSuffix}`;

  if (mode === 'fixed_pair_rr' && safePlayers % 2 === 1) {
    const tailName =
      Array.isArray(players) && players.length === safePlayers
        ? String(players[safePlayers - 1]?.name || '').trim()
        : '';
    const targetLabel = tailName ? `末位「${tailName}」` : '末位 1 人';
    return {
      ready: true,
      activeCourts,
      benchPerRound,
      summary,
      warning: `固搭需两两配对，${targetLabel}将轮空，建议凑偶数或切换多人轮转`
    };
  }

  const warning =
    activeCourts < safeCourts
      ? `${safePlayers}人开${activeCourts}片场地 · 满${safeCourts}片需${safeCourts * 4}人`
      : undefined;

  return {
    ready: true,
    activeCourts,
    benchPerRound,
    summary,
    ...(warning ? { warning } : {})
  };
}
