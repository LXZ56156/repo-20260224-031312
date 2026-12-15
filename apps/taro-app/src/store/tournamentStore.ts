import { useSyncExternalStore } from 'react';
import { cycleGender, type PlayerGender } from '@/core/rosterImport';
import {
  computeSquadTotals,
  computeStandings,
  generateModeSchedule,
  type DoublesMatch,
  type PlayerSquad,
  type PlayerStanding,
  type RosterPlayer
} from '@/core/rotation';

export type MatchMode = 'multi_rotate' | 'fixed_pair_rr' | 'squad_doubles';
export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export const MODE_LABELS: Record<MatchMode, string> = {
  multi_rotate: '多人轮转',
  fixed_pair_rr: '固搭循环',
  squad_doubles: '小队双打'
};

export interface ActiveTournamentState {
  id: string;
  cloudId?: string;
  name: string;
  mode: MatchMode;
  modeLabel: string;
  courtCount: number;
  roundsCount: number;
  pointsPerGame: 11 | 15 | 21;
  preferMixedDoubles: boolean;
  status: 'draft' | 'running' | 'finished';
  syncStatus: SyncStatus;
  syncMessage?: string;
  players: RosterPlayer[];
  matches: DoublesMatch[];
  updatedAt: number;
}

const STORAGE_KEY = 'badminton_v7_active_tournament_v1';

const DEFAULT_PLAYERS: RosterPlayer[] = [
  { id: 'p1', name: '林子轩', gender: 'male', squad: 'A' },
  { id: 'p2', name: '陈思琪', gender: 'female', squad: 'A' },
  { id: 'p3', name: '阿杰', gender: 'male', squad: 'A' },
  { id: 'p4', name: '小周', gender: 'female', squad: 'A' },
  { id: 'p5', name: '老王', gender: 'male', squad: 'B' },
  { id: 'p6', name: '晓敏', gender: 'female', squad: 'B' },
  { id: 'p7', name: '大飞', gender: 'male', squad: 'B' },
  { id: 'p8', name: '佳佳', gender: 'female', squad: 'B' }
];

function quickFinishScores(pointsPerGame: 11 | 15 | 21): [number, number] {
  if (pointsPerGame === 11) return [11, 7];
  if (pointsPerGame === 15) return [15, 11];
  return [21, 15];
}

function createDefaultState(): ActiveTournamentState {
  const matches = generateModeSchedule('multi_rotate', DEFAULT_PLAYERS, 2, 4, {
    preferMixedDoubles: true
  });
  if (matches[0]) {
    matches[0].scoreA = 21;
    matches[0].scoreB = 17;
    matches[0].status = 'finished';
  }
  if (matches[1]) {
    matches[1].scoreA = 18;
    matches[1].scoreB = 21;
    matches[1].status = 'finished';
  }
  if (matches[2]) {
    matches[2].scoreA = 14;
    matches[2].scoreB = 12;
    matches[2].status = 'playing';
  }
  if (matches[3]) {
    matches[3].status = 'playing';
  }

  return {
    id: 'mock_sat_01',
    name: '周六晚佛山羽协 8 人双打轮转',
    mode: 'multi_rotate',
    modeLabel: MODE_LABELS.multi_rotate,
    courtCount: 2,
    roundsCount: 4,
    pointsPerGame: 21,
    preferMixedDoubles: true,
    status: 'running',
    syncStatus: 'local',
    syncMessage: '本地记录',
    players: DEFAULT_PLAYERS,
    matches,
    updatedAt: Date.now()
  };
}

interface MiniProgramWx {
  getStorageSync?: (key: string) => unknown;
  setStorageSync?: (key: string, data: unknown) => void;
}

function getWx(): MiniProgramWx | undefined {
  return (globalThis as { wx?: MiniProgramWx }).wx;
}

function normalizeLoadedState(raw: ActiveTournamentState): ActiveTournamentState {
  return {
    ...raw,
    pointsPerGame: raw.pointsPerGame ?? 21,
    preferMixedDoubles: raw.preferMixedDoubles ?? true,
    syncStatus: raw.syncStatus ?? 'local',
    players: raw.players.map((p, idx) => ({
      ...p,
      squad: p.squad ?? (idx % 2 === 0 ? 'A' : 'B')
    }))
  };
}

function loadInitialState(): ActiveTournamentState {
  try {
    const wxApi = getWx();
    if (wxApi && typeof wxApi.getStorageSync === 'function') {
      const raw = wxApi.getStorageSync(STORAGE_KEY);
      if (raw && typeof raw === 'object' && Array.isArray((raw as ActiveTournamentState).players)) {
        return normalizeLoadedState(raw as ActiveTournamentState);
      }
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      const text = globalThis.localStorage.getItem(STORAGE_KEY);
      if (text) {
        const parsed = JSON.parse(text) as ActiveTournamentState;
        if (parsed && Array.isArray(parsed.players)) return normalizeLoadedState(parsed);
      }
    }
  } catch {
    // ignore in non-browser/test runtime
  }
  return createDefaultState();
}

function persistState(next: ActiveTournamentState): void {
  try {
    const wxApi = getWx();
    if (wxApi && typeof wxApi.setStorageSync === 'function') {
      wxApi.setStorageSync(STORAGE_KEY, next);
      return;
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore in test runtime
  }
}

let state: ActiveTournamentState = loadInitialState();
const listeners = new Set<() => void>();

function setState(updater: (prev: ActiveTournamentState) => ActiveTournamentState): void {
  state = updater(state);
  persistState(state);
  listeners.forEach((fn) => fn());
}

export const tournamentStore = {
  getState(): ActiveTournamentState {
    return state;
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  resetToDefault(): void {
    setState(() => createDefaultState());
  },

  setSyncState(syncStatus: SyncStatus, syncMessage?: string, cloudId?: string): void {
    setState((prev) => ({
      ...prev,
      syncStatus,
      syncMessage,
      cloudId: cloudId ?? prev.cloudId
    }));
  },

  createDraftTournament(input: {
    name?: string;
    mode: MatchMode;
    courtCount?: number;
    roundsCount?: number;
    pointsPerGame?: 11 | 15 | 21;
    preferMixedDoubles?: boolean;
    keepPlayers?: boolean;
  }): void {
    const mode = input.mode;
    const courtCount = Math.max(1, Math.min(4, input.courtCount ?? 2));
    const roundsCount = Math.max(1, Math.min(12, input.roundsCount ?? 4));
    const pointsPerGame = input.pointsPerGame ?? 21;
    const preferMixedDoubles = input.preferMixedDoubles ?? true;
    const defaultName = `${MODE_LABELS[mode]} · ${courtCount}片场`;

    setState((prev) => {
      const seedPlayers = input.keepPlayers
        ? prev.players
        : DEFAULT_PLAYERS.slice(0, mode === 'multi_rotate' ? 4 : 8);
      return {
        id: `t_${Date.now()}`,
        cloudId: undefined,
        name: (input.name || '').trim() || defaultName,
        mode,
        modeLabel: MODE_LABELS[mode],
        courtCount,
        roundsCount,
        pointsPerGame,
        preferMixedDoubles,
        status: 'draft',
        syncStatus: 'local',
        syncMessage: '本地草稿',
        players: seedPlayers.map((p, idx) => ({
          ...p,
          squad: p.squad ?? (idx % 2 === 0 ? 'A' : 'B')
        })),
        matches: [],
        updatedAt: Date.now()
      };
    });
  },

  appendPlayers(newPlayers: Array<{ name: string; gender: PlayerGender }>): number {
    let addedCount = 0;
    setState((prev) => {
      const existing = new Set(prev.players.map((p) => p.name.trim().toLowerCase()));
      const additions: RosterPlayer[] = [];
      let countA = prev.players.filter((p) => p.squad === 'A').length;
      let countB = prev.players.filter((p) => p.squad === 'B').length;

      newPlayers.forEach((item, idx) => {
        const clean = item.name.trim();
        if (!clean || existing.has(clean.toLowerCase())) return;
        existing.add(clean.toLowerCase());
        const squad: PlayerSquad = countA <= countB ? 'A' : 'B';
        if (squad === 'A') countA += 1;
        else countB += 1;
        additions.push({
          id: `p_${Date.now()}_${idx}`,
          name: clean,
          gender: item.gender,
          squad
        });
      });
      addedCount = additions.length;
      if (additions.length === 0) return prev;
      return {
        ...prev,
        players: [...prev.players, ...additions],
        updatedAt: Date.now()
      };
    });
    return addedCount;
  },

  togglePlayerGender(id: string): void {
    setState((prev) => ({
      ...prev,
      players: prev.players.map((p) =>
        p.id === id ? { ...p, gender: cycleGender(p.gender) } : p
      ),
      updatedAt: Date.now()
    }));
  },

  togglePlayerSquad(id: string): void {
    setState((prev) => ({
      ...prev,
      players: prev.players.map((p) =>
        p.id === id ? { ...p, squad: p.squad === 'A' ? 'B' : 'A' } : p
      ),
      updatedAt: Date.now()
    }));
  },

  autoBalanceSquads(): void {
    setState((prev) => ({
      ...prev,
      players: prev.players.map((p, idx) => ({
        ...p,
        squad: idx % 2 === 0 ? 'A' : 'B'
      })),
      updatedAt: Date.now()
    }));
  },

  rotatePairOrder(): void {
    setState((prev) => {
      if (prev.players.length < 4) return prev;
      const next = [...prev.players];
      const moved = next.splice(1, 1)[0];
      next.push(moved);
      return {
        ...prev,
        players: next,
        updatedAt: Date.now()
      };
    });
  },

  removePlayer(id: string): void {
    setState((prev) => ({
      ...prev,
      players: prev.players.filter((p) => p.id !== id),
      updatedAt: Date.now()
    }));
  },

  startTournament(): { ok: boolean; error?: string } {
    if (state.players.length < 4) {
      return { ok: false, error: '至少需要 4 人才能开赛' };
    }
    if (state.mode === 'squad_doubles') {
      const countA = state.players.filter((p) => (p.squad ?? 'A') === 'A').length;
      const countB = state.players.filter((p) => p.squad === 'B').length;
      if (countA < 2 || countB < 2) {
        return { ok: false, error: '红队与蓝队每队至少需要 2 人' };
      }
    }
    setState((prev) => {
      const matches = generateModeSchedule(
        prev.mode,
        prev.players,
        prev.courtCount,
        prev.roundsCount,
        { preferMixedDoubles: prev.preferMixedDoubles }
      );
      return {
        ...prev,
        status: 'running',
        matches,
        updatedAt: Date.now()
      };
    });
    return { ok: true };
  },

  updateMatchScore(id: string, deltaA: number, deltaB: number): void {
    setState((prev) => {
      const matches = prev.matches.map((m) =>
        m.id === id
          ? {
              ...m,
              status: 'playing' as const,
              scoreA: Math.max(0, Math.min(30, m.scoreA + deltaA)),
              scoreB: Math.max(0, Math.min(30, m.scoreB + deltaB))
            }
          : m
      );
      return { ...prev, status: 'running', matches, updatedAt: Date.now() };
    });
  },

  quickFinishMatch(id: string, winner: 'A' | 'B'): void {
    setState((prev) => {
      const [winPts, losePts] = quickFinishScores(prev.pointsPerGame);
      const matches = prev.matches.map((m) =>
        m.id === id
          ? {
              ...m,
              scoreA: winner === 'A' ? winPts : losePts,
              scoreB: winner === 'B' ? winPts : losePts,
              status: 'finished' as const
            }
          : m
      );
      const allDone = matches.length > 0 && matches.every((m) => m.status === 'finished');
      return {
        ...prev,
        status: allDone ? 'finished' : 'running',
        matches,
        updatedAt: Date.now()
      };
    });
  },

  toggleMatchFinished(id: string): void {
    setState((prev) => {
      const matches = prev.matches.map((m) =>
        m.id === id
          ? {
              ...m,
              status: (m.status === 'finished' ? 'playing' : 'finished') as
                | 'playing'
                | 'finished'
            }
          : m
      );
      const allDone = matches.length > 0 && matches.every((m) => m.status === 'finished');
      return {
        ...prev,
        status: allDone ? 'finished' : 'running',
        matches,
        updatedAt: Date.now()
      };
    });
  }
};

export function useActiveTournament(): ActiveTournamentState {
  return useSyncExternalStore(tournamentStore.subscribe, tournamentStore.getState);
}

export function buildShareReportText(
  tournament: ActiveTournamentState,
  standings?: PlayerStanding[]
): string {
  const rows = standings || computeStandings(tournament.players, tournament.matches);
  const finished = tournament.matches.filter((m) => m.status === 'finished').length;
  const lines = [
    `【${tournament.name}】战报`,
    `赛制：${tournament.modeLabel}（${tournament.pointsPerGame}分制）· ${tournament.players.length}人 · 已完赛 ${finished}/${tournament.matches.length} 场`
  ];
  if (tournament.mode === 'squad_doubles') {
    const squad = computeSquadTotals(tournament.matches);
    lines.push(`红蓝对抗：红队 ${squad.winsA} 胜（${squad.pointsA}分） vs 蓝队 ${squad.winsB} 胜（${squad.pointsB}分）`);
  }
  lines.push('— 实时战绩榜 —');
  rows.forEach((row, idx) => {
    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
    const diff = row.pointDiff > 0 ? `+${row.pointDiff}` : `${row.pointDiff}`;
    lines.push(`${medal} ${row.player.name}  ${row.wins}胜${row.losses}负（净胜 ${diff}）`);
  });
  return lines.join('\n');
}
