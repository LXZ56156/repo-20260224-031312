export type TournamentStatusFilter = 'all' | 'running' | 'draft' | 'finished';
export type TournamentSortMode = 'updated' | 'players' | 'status';

export interface FilterableTournamentItem {
  id: string;
  status: 'draft' | 'running' | 'finished';
  playerCount: number;
}

export interface TournamentStatusCounts {
  all: number;
  running: number;
  draft: number;
  finished: number;
}

const STATUS_PRIORITY: Record<'running' | 'draft' | 'finished', number> = {
  running: 0,
  draft: 1,
  finished: 2
};

export function countTournamentStatuses<T extends FilterableTournamentItem>(
  items: readonly T[]
): TournamentStatusCounts {
  let running = 0;
  let draft = 0;
  let finished = 0;
  for (const item of items) {
    if (item.status === 'running') running += 1;
    else if (item.status === 'draft') draft += 1;
    else if (item.status === 'finished') finished += 1;
  }
  return {
    all: items.length,
    running,
    draft,
    finished
  };
}

export function filterAndSortTournaments<T extends FilterableTournamentItem>(
  items: readonly T[],
  filter: TournamentStatusFilter,
  sortMode: TournamentSortMode
): T[] {
  const indexed = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => filter === 'all' || item.status === filter);

  if (sortMode === 'updated') {
    return indexed.map(({ item }) => item);
  }

  indexed.sort((a, b) => {
    if (sortMode === 'players') {
      const diff = b.item.playerCount - a.item.playerCount;
      return diff !== 0 ? diff : a.idx - b.idx;
    }
    const statusDiff = STATUS_PRIORITY[a.item.status] - STATUS_PRIORITY[b.item.status];
    return statusDiff !== 0 ? statusDiff : a.idx - b.idx;
  });

  return indexed.map(({ item }) => item);
}
