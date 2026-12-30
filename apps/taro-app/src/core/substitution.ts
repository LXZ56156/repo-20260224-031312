import type { DoublesMatch, RosterPlayer, ScheduleMode } from './rotation';

export type TournamentMode = ScheduleMode;
export type SubstitutionScope = 'single_match' | 'all_unfinished';

export interface SubstitutionResult {
  matches: DoublesMatch[];
  updatedCount: number;
  skippedCount: number;
}

export function isPlaceholderPlayer(player: RosterPlayer | undefined | null): boolean {
  if (!player) return true;
  if (!String(player.name || '').trim()) return true;
  return player.id.endsWith('__single_pad') || player.id.startsWith('__empty_slot') || player.id.startsWith('__slot_');
}

/**
 * 在单场未完赛对局中，将左队第2位与右队第2位互换（一键重新平衡双打搭档），
 * 仅作用于未完赛场次，绝不修改已完赛比分记录。
 * - 小队对抗模式禁止跨阵营互换；固搭循环模式禁止拆散固定搭档；单打空占位禁止互换。
 */
export function swapMatchPartners(
  matches: DoublesMatch[],
  matchId: string,
  mode?: ScheduleMode
): { matches: DoublesMatch[]; swapped: boolean } {
  if (mode === 'squad_doubles' || mode === 'fixed_pair_rr') {
    return { matches, swapped: false };
  }
  let swapped = false;
  const next = matches.map((m) => {
    if (m.id !== matchId || m.status === 'finished' || m.status === 'canceled') return m;
    if (isPlaceholderPlayer(m.teamA[1]) || isPlaceholderPlayer(m.teamB[1])) return m;
    swapped = true;
    return {
      ...m,
      teamA: [m.teamA[0], m.teamB[1]] as [RosterPlayer, RosterPlayer],
      teamB: [m.teamB[0], m.teamA[1]] as [RosterPlayer, RosterPlayer]
    };
  });
  return { matches: next, swapped };
}

/**
 * 现场替补换人：
 * - 仅替换未完赛场次中的 oldPlayerId，严格保护所有已完赛历史记录。
 * - 若新球友 newPlayer 已在同一场比赛中出场，为避免「同场重复出现同一人」，自动跳过该场并计入 skippedCount。
 * - 小队对抗模式下禁止跨阵营替补。
 */
export function substitutePlayerInMatches(
  matches: DoublesMatch[],
  oldPlayerId: string,
  newPlayer: RosterPlayer,
  scope: SubstitutionScope,
  targetMatchId?: string,
  mode?: ScheduleMode
): SubstitutionResult {
  if (!oldPlayerId || !newPlayer || isPlaceholderPlayer(newPlayer) || oldPlayerId === newPlayer.id) {
    return { matches, updatedCount: 0, skippedCount: 0 };
  }

  let updatedCount = 0;
  let skippedCount = 0;

  const next = matches.map((m) => {
    if (m.status === 'finished' || m.status === 'canceled') return m;
    if (scope === 'single_match' && m.id !== targetMatchId) return m;

    const allOnCourt = [m.teamA[0], m.teamA[1], m.teamB[0], m.teamB[1]];
    const oldPlayer = allOnCourt.find((p) => p.id === oldPlayerId);
    if (!oldPlayer || isPlaceholderPlayer(oldPlayer)) return m;

    const ids = allOnCourt.map((p) => p.id);
    if (ids.includes(newPlayer.id)) {
      skippedCount += 1;
      return m;
    }

    if (mode === 'squad_doubles') {
      const oldInA = m.teamA[0].id === oldPlayerId || m.teamA[1].id === oldPlayerId;
      const expectedSquad = oldInA ? 'A' : 'B';
      const newSquad = newPlayer.squad ?? 'A';
      if (newSquad !== expectedSquad) {
        skippedCount += 1;
        return m;
      }
    }

    updatedCount += 1;
    const replace = (p: RosterPlayer) => (p.id === oldPlayerId ? newPlayer : p);
    return {
      ...m,
      teamA: [replace(m.teamA[0]), replace(m.teamA[1])] as [RosterPlayer, RosterPlayer],
      teamB: [replace(m.teamB[0]), replace(m.teamB[1])] as [RosterPlayer, RosterPlayer]
    };
  });

  return { matches: next, updatedCount, skippedCount };
}

/**
 * 返回当前场次未上场的替补候选球友列表（过滤空占位）。
 * 当 mode === 'squad_doubles' 且指定 outPlayerId 时，仅返回同阵营（同 squad）的板凳球友。
 */
export function getBenchPlayersForMatch(
  allPlayers: RosterPlayer[],
  match: DoublesMatch,
  mode?: TournamentMode,
  outPlayerId?: string
): RosterPlayer[] {
  const onCourt = new Set([
    match.teamA[0].id,
    match.teamA[1].id,
    match.teamB[0].id,
    match.teamB[1].id
  ]);
  const bench = allPlayers.filter((p) => !isPlaceholderPlayer(p) && !onCourt.has(p.id));

  if (mode === 'squad_doubles' && outPlayerId) {
    let expectedSquad: 'A' | 'B' | undefined;
    if (match.teamA[0].id === outPlayerId || match.teamA[1].id === outPlayerId) {
      expectedSquad = 'A';
    } else if (match.teamB[0].id === outPlayerId || match.teamB[1].id === outPlayerId) {
      expectedSquad = 'B';
    } else {
      expectedSquad = allPlayers.find((p) => p.id === outPlayerId)?.squad;
    }
    if (expectedSquad) {
      return bench.filter((p) => (p.squad ?? 'A') === expectedSquad);
    }
  }

  return bench;
}
