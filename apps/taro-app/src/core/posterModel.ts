import type { PlayerStanding, SquadTotals } from './rotation';

export interface PosterPodiumEntry {
  rank: 1 | 2 | 3;
  tied?: boolean;
  badge: string;
  name: string;
  recordLabel: string;
  diffLabel: string;
}

export interface PosterRowEntry {
  rank: number;
  tied?: boolean;
  name: string;
  gender: 'male' | 'female' | 'unknown';
  recordLabel: string;
  diffLabel: string;
  positive: boolean;
}

export interface TournamentPosterData {
  title: string;
  subtitle: string;
  statsLine: string;
  squadBanner?: string;
  podium: PosterPodiumEntry[];
  rows: PosterRowEntry[];
  totalPlayers: number;
  omittedCount: number;
  footerNote: string;
}

const MAX_POSTER_ROWS = 12;

function formatDiff(diff: number): string {
  return diff > 0 ? `+${diff}` : `${diff}`;
}

function isSameStandingTie(a: PlayerStanding, b: PlayerStanding): boolean {
  return a.wins === b.wins && a.pointDiff === b.pointDiff && a.pointsFor === b.pointsFor;
}

function computeCompetitionRanks(standings: PlayerStanding[]): Array<{ rank: number; tied: boolean }> {
  const ranks: number[] = [];
  const rankCounts = new Map<number, number>();
  standings.forEach((row, idx) => {
    const rank = idx === 0 ? 1 : isSameStandingTie(row, standings[idx - 1]) ? ranks[idx - 1] : idx + 1;
    ranks.push(rank);
    rankCounts.set(rank, (rankCounts.get(rank) || 0) + 1);
  });
  return ranks.map((rank) => ({
    rank,
    tied: (rankCounts.get(rank) || 0) > 1
  }));
}

function buildPodiumBadge(rank: 1 | 2 | 3, tied: boolean): string {
  const prefix = tied ? '并列' : '';
  if (rank === 1) return `${prefix}冠军 #1`;
  if (rank === 2) return `${prefix}亚军 #2`;
  return `${prefix}季军 #3`;
}

export function buildTournamentPosterData(input: {
  name: string;
  modeLabel: string;
  pointsPerGame: number;
  courtCount: number;
  finishedMatches: number;
  totalMatches: number;
  standings: PlayerStanding[];
  squadTotals?: SquadTotals | null;
  updatedAtLabel?: string;
}): TournamentPosterData {
  const title = String(input.name || '').trim() || '羽球双打战报';
  const modeLabel = String(input.modeLabel || '').trim() || '多人轮转';
  const subtitle = `${modeLabel} · ${input.pointsPerGame}分制 · ${input.courtCount}片场地`;
  const totalPlayers = input.standings.length;
  const statsLine = `已完成 ${input.finishedMatches}/${input.totalMatches} 局 · 共 ${totalPlayers} 位球友`;

  const squadBanner = input.squadTotals
    ? `红队 ${input.squadTotals.winsA} 胜 (${input.squadTotals.pointsA}分)  VS  蓝队 ${input.squadTotals.winsB} 胜 (${input.squadTotals.pointsB}分)`
    : undefined;

  const rankedMeta = computeCompetitionRanks(input.standings);

  const podium: PosterPodiumEntry[] =
    input.finishedMatches > 0
      ? input.standings.slice(0, 3).map((row, idx) => {
          const meta = rankedMeta[idx];
          const rank = Math.min(3, Math.max(1, meta.rank)) as 1 | 2 | 3;
          return {
            rank,
            ...(meta.tied ? { tied: true } : {}),
            badge: buildPodiumBadge(rank, meta.tied),
            name: row.player.name,
            recordLabel: `${row.wins}胜${row.losses}负`,
            diffLabel: formatDiff(row.pointDiff)
          };
        })
      : [];

  const rows: PosterRowEntry[] = input.standings.slice(0, MAX_POSTER_ROWS).map((row, idx) => {
    const meta = rankedMeta[idx];
    return {
      rank: meta.rank,
      ...(meta.tied ? { tied: true } : {}),
      name: row.player.name,
      gender: row.player.gender,
      recordLabel: `${row.wins}-${row.losses}`,
      diffLabel: formatDiff(row.pointDiff),
      positive: row.pointDiff >= 0
    };
  });

  const omittedCount = Math.max(0, totalPlayers - rows.length);

  const cleanUpdatedAt = String(input.updatedAtLabel || '').trim();
  const footerNote = cleanUpdatedAt
    ? `羽球轮转助手 · ${cleanUpdatedAt}`
    : '羽球轮转助手 · 战报归档';

  return {
    title,
    subtitle,
    statsLine,
    squadBanner,
    podium,
    rows,
    totalPlayers,
    omittedCount,
    footerNote
  };
}
