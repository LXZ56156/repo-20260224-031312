import { describe, expect, it } from 'vitest';
import {
  countTournamentStatuses,
  filterAndSortTournaments,
  type FilterableTournamentItem
} from './tournamentList';

const SAMPLE: FilterableTournamentItem[] = [
  { id: 't1', status: 'draft', playerCount: 8 },
  { id: 't2', status: 'running', playerCount: 12 },
  { id: 't3', status: 'finished', playerCount: 16 },
  { id: 't4', status: 'running', playerCount: 8 }
];

describe('tournamentList', () => {
  it('counts statuses accurately across all buckets', () => {
    expect(countTournamentStatuses(SAMPLE)).toEqual({
      all: 4,
      running: 2,
      draft: 1,
      finished: 1
    });
  });

  it('filters by status while preserving updated order', () => {
    expect(filterAndSortTournaments(SAMPLE, 'running', 'updated').map((i) => i.id)).toEqual([
      't2',
      't4'
    ]);
    expect(filterAndSortTournaments(SAMPLE, 'draft', 'updated').map((i) => i.id)).toEqual(['t1']);
    expect(filterAndSortTournaments(SAMPLE, 'finished', 'updated').map((i) => i.id)).toEqual([
      't3'
    ]);
  });

  it('sorts by players descending with stable tie-breaking', () => {
    expect(filterAndSortTournaments(SAMPLE, 'all', 'players').map((i) => i.id)).toEqual([
      't3',
      't2',
      't1',
      't4'
    ]);
  });

  it('sorts by status priority running -> draft -> finished stably', () => {
    expect(filterAndSortTournaments(SAMPLE, 'all', 'status').map((i) => i.id)).toEqual([
      't2',
      't4',
      't1',
      't3'
    ]);
  });
});
