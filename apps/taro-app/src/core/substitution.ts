import type { DoublesMatch, RosterPlayer } from './rotation';

export type SubstitutionScope = 'single_match' | 'all_unfinished';

export interface SubstitutionResult {
  matches: DoublesMatch[];
  updatedCount: number;
  skippedCount: number;
}

/**
 * 在单场未完赛对局中，将左队第2位与右队第2位互换（一键重新平衡双打搭档），
 * 仅作用于未完赛场次，绝不修改已完赛比分记录。
 */
export function swapMatchPartners(
  matches: DoublesMatch[],
  matchId: string
): { matches: DoublesMatch[]; swapped: boolean } {
  let swapped = false;
  const next = matches.map((m) => {
    if (m.id !== matchId || m.status === 'finished') return m;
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
 */
export function substitutePlayerInMatches(
  matches: DoublesMatch[],
  oldPlayerId: string,
  newPlayer: RosterPlayer,
  scope: SubstitutionScope,
  targetMatchId?: string
): SubstitutionResult {
  if (!oldPlayerId || !newPlayer || oldPlayerId === newPlayer.id) {
    return { matches, updatedCount: 0, skippedCount: 0 };
  }

  let updatedCount = 0;
  let skippedCount = 0;

  const next = matches.map((m) => {
    if (m.status === 'finished') return m;
    if (scope === 'single_match' && m.id !== targetMatchId) return m;

    const ids = [m.teamA[0].id, m.teamA[1].id, m.teamB[0].id, m.teamB[1].id];
    if (!ids.includes(oldPlayerId)) return m;

    if (ids.includes(newPlayer.id)) {
      skippedCount += 1;
      return m;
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
 * 返回当前场次未上场的替补候选球友列表。
 */
export function getBenchPlayersForMatch(
  allPlayers: RosterPlayer[],
  match: DoublesMatch
): RosterPlayer[] {
  const onCourt = new Set([
    match.teamA[0].id,
    match.teamA[1].id,
    match.teamB[0].id,
    match.teamB[1].id
  ]);
  return allPlayers.filter((p) => !onCourt.has(p.id));
}
