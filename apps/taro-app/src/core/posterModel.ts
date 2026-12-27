import type { PlayerStanding, SquadTotals } from './rotation';

export interface PosterPodiumEntry {
  rank: 1 | 2 | 3;
  badge: string;
  name: string;
  recordLabel: string;
  diffLabel: string;
}

export interface PosterRowEntry {
  rank: number;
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
  const title = (input.name || '羽球双打战报').trim();
  const subtitle = `${input.modeLabel} · ${input.pointsPerGame}分制 · ${input.courtCount}片场地`;
  const totalPlayers = input.standings.length;
  const statsLine = `已完成 ${input.finishedMatches}/${input.totalMatches} 局 · 共 ${totalPlayers} 位球友`;

  const squadBanner = input.squadTotals
    ? `红队 ${input.squadTotals.winsA} 胜 (${input.squadTotals.pointsA}分)  VS  蓝队 ${input.squadTotals.winsB} 胜 (${input.squadTotals.pointsB}分)`
    : undefined;

  const podium: PosterPodiumEntry[] = input.standings.slice(0, 3).map((row, idx) => {
    const rank = (idx + 1) as 1 | 2 | 3;
    const badge = rank === 1 ? '冠军 #1' : rank === 2 ? '亚军 #2' : '季军 #3';
    return {
      rank,
      badge,
      name: row.player.name,
      recordLabel: `${row.wins}胜${row.losses}负`,
      diffLabel: formatDiff(row.pointDiff)
    };
  });

  const rows: PosterRowEntry[] = input.standings.slice(0, MAX_POSTER_ROWS).map((row, idx) => ({
    rank: idx + 1,
    name: row.player.name,
    gender: row.player.gender,
    recordLabel: `${row.wins}-${row.losses}`,
    diffLabel: formatDiff(row.pointDiff),
    positive: row.pointDiff >= 0
  }));

  const omittedCount = Math.max(0, totalPlayers - rows.length);

  const footerNote = input.updatedAtLabel
    ? `羽球轮转助手 · ${input.updatedAtLabel}`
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
