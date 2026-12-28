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
import type { CompletedTournamentSnapshot } from '@/core/performanceStats';
import { normalizeCloudDocToCompletedSnapshot } from '@/core/cloudNormalizer';
import {
  substitutePlayerInMatches,
  swapMatchPartners,
  type SubstitutionScope
} from '@/core/substitution';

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
  creatorId?: string;
  coManagers?: string[];
  playerIds?: string[];
  version?: number;
  isSingles?: boolean;
}

const STORAGE_KEY = 'badminton_v7_active_tournament_v1';
const HISTORY_STORAGE_KEY = 'badminton_v7_completed_history_v1';
const LEGACY_HISTORY_MAP_KEY = 'local_completed_tournament_map_v2';
const SCORE_PERSIST_DEBOUNCE_MS = 250;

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

interface MiniProgramWx {
  getStorageSync?: (key: string) => unknown;
  setStorageSync?: (key: string, data: unknown) => void;
}

function getWx(): MiniProgramWx | undefined {
  return (globalThis as { wx?: MiniProgramWx }).wx;
}

function isWeappRuntime(): boolean {
  const wxApi = getWx();
  const hasWxStorage = Boolean(wxApi && typeof wxApi.getStorageSync === 'function');
  const hasBrowserLocation =
    typeof (globalThis as { window?: { location?: unknown } }).window?.location !== 'undefined';
  return hasWxStorage && !hasBrowserLocation;
}

function createEmptyState(): ActiveTournamentState {
  return {
    id: '',
    cloudId: undefined,
    name: '',
    mode: 'multi_rotate',
    modeLabel: MODE_LABELS.multi_rotate,
    courtCount: 2,
    roundsCount: 4,
    pointsPerGame: 21,
    preferMixedDoubles: true,
    status: 'draft',
    syncStatus: 'local',
    syncMessage: '',
    players: [],
    matches: [],
    updatedAt: 0
  };
}

function createDefaultState(): ActiveTournamentState {
  if (isWeappRuntime()) {
    return createEmptyState();
  }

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

function readStorageRaw(key: string): unknown {
  try {
    const wxApi = getWx();
    if (wxApi && typeof wxApi.getStorageSync === 'function') {
      return wxApi.getStorageSync(key);
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      const text = globalThis.localStorage.getItem(key);
      if (text) return JSON.parse(text);
    }
  } catch {
    // ignore storage read errors
  }
  return null;
}

function migrateLegacyCompletedHistory(): CompletedTournamentSnapshot[] {
  try {
    const raw = readStorageRaw(LEGACY_HISTORY_MAP_KEY);
    if (!raw) return [];
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return [];

    const entries: Array<Record<string, unknown>> = [];
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item === 'object') {
          entries.push(item as Record<string, unknown>);
        }
      }
    } else {
      for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
        if (val && typeof val === 'object') {
          const rec = val as Record<string, unknown>;
          entries.push(rec.id || rec._id ? rec : { ...rec, id: key });
        }
      }
    }

    const migrated: CompletedTournamentSnapshot[] = [];
    const seen = new Set<string>();
    for (const entry of entries) {
      let snap: CompletedTournamentSnapshot | null = null;
      if (Array.isArray(entry.matches) && Array.isArray(entry.players) && typeof entry.id === 'string') {
        const modeRaw = String(entry.mode || 'multi_rotate');
        const mode: MatchMode =
          modeRaw === 'fixed_pair_rr' || modeRaw === 'squad_doubles' ? modeRaw : 'multi_rotate';
        const finishedAt =
          typeof entry.finishedAt === 'number' && Number.isFinite(entry.finishedAt)
            ? entry.finishedAt
            : Date.now();
        snap = {
          id: entry.id,
          name: String(entry.name || MODE_LABELS[mode]),
          mode,
          modeLabel: String(entry.modeLabel || MODE_LABELS[mode]),
          courtCount:
            typeof entry.courtCount === 'number' && entry.courtCount > 0 ? entry.courtCount : 1,
          pointsPerGame:
            entry.pointsPerGame === 11 || entry.pointsPerGame === 15 ? entry.pointsPerGame : 21,
          finishedAt,
          updatedAtLabel: String(entry.updatedAtLabel || '已完赛'),
          players: entry.players as RosterPlayer[],
          matches: entry.matches as DoublesMatch[]
        };
      } else {
        snap = normalizeCloudDocToCompletedSnapshot(entry);
      }

      if (snap && snap.id && !seen.has(snap.id)) {
        seen.add(snap.id);
        migrated.push(snap);
      }
    }

    if (migrated.length > 0) {
      migrated.sort((a, b) => b.finishedAt - a.finishedAt);
      persistCompletedHistory(migrated);
    }
    return migrated;
  } catch {
    return [];
  }
}

let legacyHistoryMigrated = false;

function loadCompletedHistory(): CompletedTournamentSnapshot[] {
  try {
    const wxApi = getWx();
    if (wxApi && typeof wxApi.getStorageSync === 'function') {
      const raw = wxApi.getStorageSync(HISTORY_STORAGE_KEY);
      if (Array.isArray(raw) && raw.length > 0) return raw as CompletedTournamentSnapshot[];
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      const text = globalThis.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (text) {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as CompletedTournamentSnapshot[];
        }
      }
    }
  } catch {
    // ignore in non-browser/test runtime
  }
  if (!legacyHistoryMigrated) {
    legacyHistoryMigrated = true;
    const migrated = migrateLegacyCompletedHistory();
    if (migrated.length > 0) return migrated;
  }
  return [];
}

function persistCompletedHistory(items: CompletedTournamentSnapshot[]): void {
  try {
    const trimmed = items.slice(0, 30);
    const wxApi = getWx();
    if (wxApi && typeof wxApi.setStorageSync === 'function') {
      wxApi.setStorageSync(HISTORY_STORAGE_KEY, trimmed);
      return;
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // ignore in test runtime
  }
}

function recordCompletedSnapshotIfFinished(next: ActiveTournamentState): void {
  const existing = loadCompletedHistory();
  if (next.status !== 'finished') {
    // 若用户将已完赛局撤销回进行中，同步清理历史快照，避免脏记录残留
    if (existing.some((item) => item.id === next.id)) {
      persistCompletedHistory(existing.filter((item) => item.id !== next.id));
    }
    return;
  }
  if (next.matches.length === 0) return;
  const finishedAt = next.updatedAt > 0 ? next.updatedAt : Date.now();
  const d = new Date(finishedAt);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const snap: CompletedTournamentSnapshot = {
    id: next.id,
    name: next.name,
    mode: next.mode,
    modeLabel: next.modeLabel,
    courtCount: next.courtCount,
    pointsPerGame: next.pointsPerGame,
    finishedAt,
    updatedAtLabel: `${mm}-${dd} 已完赛`,
    players: next.players,
    matches: next.matches
  };
  const filtered = existing.filter((item) => item.id !== snap.id);
  persistCompletedHistory([snap, ...filtered]);
}

let state: ActiveTournamentState = loadInitialState();
// 启动时尝试迁移旧版完赛记录（幂等、安全 try-catch）
loadCompletedHistory();
const listeners = new Set<() => void>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function flushPersistState(next: ActiveTournamentState): void {
  if (persistTimer !== null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  persistState(next);
}

function schedulePersistState(next: ActiveTournamentState): void {
  if (persistTimer !== null) {
    clearTimeout(persistTimer);
  }
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistState(next);
  }, SCORE_PERSIST_DEBOUNCE_MS);
}

function setState(
  updater: (prev: ActiveTournamentState) => ActiveTournamentState,
  options?: { debouncePersist?: boolean }
): void {
  state = updater(state);
  if (options?.debouncePersist) {
    schedulePersistState(state);
  } else {
    flushPersistState(state);
    recordCompletedSnapshotIfFinished(state);
  }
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

  getCompletedHistory(): CompletedTournamentSnapshot[] {
    return loadCompletedHistory();
  },

  removeTournamentFromLocalCache(id: string): void {
    const cleanId = String(id || '').trim();
    if (!cleanId) return;
    const existing = loadCompletedHistory();
    if (existing.some((item) => item.id === cleanId)) {
      persistCompletedHistory(existing.filter((item) => item.id !== cleanId));
    }
    if (state.id === cleanId || state.cloudId === cleanId) {
      setState(() => (isWeappRuntime() ? createEmptyState() : createDefaultState()));
    }
  },

  updateDraftSettings(patch: {
    name?: string;
    courtCount?: number;
    pointsPerGame?: 11 | 15 | 21;
    roundsCount?: number;
    preferMixedDoubles?: boolean;
  }): void {
    setState((prev) => ({
      ...prev,
      name: patch.name !== undefined ? patch.name.trim() || prev.name : prev.name,
      courtCount:
        patch.courtCount !== undefined
          ? Math.max(1, Math.min(10, patch.courtCount))
          : prev.courtCount,
      pointsPerGame: patch.pointsPerGame ?? prev.pointsPerGame,
      roundsCount:
        patch.roundsCount !== undefined
          ? Math.max(1, Math.min(12, patch.roundsCount))
          : prev.roundsCount,
      preferMixedDoubles:
        patch.preferMixedDoubles !== undefined
          ? Boolean(patch.preferMixedDoubles)
          : prev.preferMixedDoubles,
      updatedAt: Date.now()
    }));
  },

  cloneTournamentAsDraft(snapshot: CompletedTournamentSnapshot): void {
    setState(() => ({
      id: `t_${Date.now()}`,
      cloudId: undefined,
      name: `${snapshot.name}（再来一局）`,
      mode: snapshot.mode,
      modeLabel: MODE_LABELS[snapshot.mode],
      courtCount: Math.max(1, Math.min(4, snapshot.courtCount)),
      roundsCount: Math.max(1, Math.min(12, Math.ceil(snapshot.matches.length / Math.max(1, snapshot.courtCount)))),
      pointsPerGame: snapshot.pointsPerGame,
      preferMixedDoubles: true,
      status: 'draft',
      syncStatus: 'local',
      syncMessage: '本地草稿',
      players: snapshot.players.map((p, idx) => ({
        ...p,
        id: `p_${Date.now()}_${idx}`,
        squad: p.squad ?? (idx % 2 === 0 ? 'A' : 'B')
      })),
      matches: [],
      updatedAt: Date.now()
    }));
  },

  hydrateFromCloudDoc(next: ActiveTournamentState): void {
    if (
      state.cloudId &&
      next.cloudId &&
      state.cloudId === next.cloudId &&
      typeof state.version === 'number' &&
      typeof next.version === 'number' &&
      next.version < state.version
    ) {
      return;
    }
    setState(() => ({
      ...next,
      creatorId: next.creatorId,
      coManagers: next.coManagers,
      playerIds: next.playerIds,
      version: next.version,
      isSingles: next.isSingles,
      updatedAt: next.updatedAt || Date.now()
    }));
  },

  loadTournamentSummaryIntoActive(summary: {
    id: string;
    name: string;
    mode: MatchMode;
    modeLabel?: string;
    status: 'draft' | 'running' | 'finished';
    courtCount: number;
    players: Array<{ id: string; name: string; gender: PlayerGender }>;
  }): void {
    setState((prev) => {
      const isMock = summary.id.startsWith('mock_');
      if (
        prev.id === summary.id &&
        (prev.cloudId === summary.id || prev.players.length >= 4 || prev.matches.length > 0)
      ) {
        return prev;
      }
      const roster: RosterPlayer[] =
        summary.players.length > 0
          ? summary.players.map((p, idx) => ({
              ...p,
              squad: idx % 2 === 0 ? 'A' : 'B'
            }))
          : isMock
          ? DEFAULT_PLAYERS
          : [];
      const courtCount = Math.max(1, Math.min(10, summary.courtCount || 2));
      const matches =
        summary.status === 'draft' || !isMock || roster.length < 4
          ? []
          : generateModeSchedule(summary.mode, roster, courtCount, 4, {
              preferMixedDoubles: true
            });
      if (isMock && summary.status === 'running' && matches.length >= 2) {
        matches[0].scoreA = 21;
        matches[0].scoreB = 16;
        matches[0].status = 'finished';
        matches[1].scoreA = 14;
        matches[1].scoreB = 12;
        matches[1].status = 'playing';
      }
      return {
        id: summary.id,
        cloudId: isMock ? undefined : summary.id,
        name: summary.name,
        mode: summary.mode,
        modeLabel: summary.modeLabel || MODE_LABELS[summary.mode],
        courtCount,
        roundsCount: 4,
        pointsPerGame: 21,
        preferMixedDoubles: true,
        status: summary.status,
        syncStatus: isMock ? 'local' : 'synced',
        syncMessage: isMock ? (summary.status === 'draft' ? '本地草稿' : '本地记录') : '已同步云端',
        players: roster,
        matches,
        updatedAt: Date.now()
      };
    });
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
    seedPlayers?: RosterPlayer[];
    cloudId?: string;
  }): void {
    const mode = input.mode;
    const courtCount = Math.max(1, Math.min(10, input.courtCount ?? 2));
    const roundsCount = Math.max(1, Math.min(12, input.roundsCount ?? 4));
    const pointsPerGame = input.pointsPerGame ?? 21;
    const preferMixedDoubles = input.preferMixedDoubles ?? true;
    const defaultName = `${MODE_LABELS[mode]} · ${courtCount}片场`;

    setState((prev) => {
      const seedPlayers = Array.isArray(input.seedPlayers)
        ? input.seedPlayers
        : input.keepPlayers
        ? prev.players
        : isWeappRuntime()
        ? []
        : DEFAULT_PLAYERS.slice(0, mode === 'multi_rotate' ? 4 : 8);
      return {
        id: input.cloudId || `t_${Date.now()}`,
        cloudId: input.cloudId,
        name: (input.name || '').trim() || defaultName,
        mode,
        modeLabel: MODE_LABELS[mode],
        courtCount,
        roundsCount,
        pointsPerGame,
        preferMixedDoubles,
        status: 'draft',
        syncStatus: input.cloudId ? 'synced' : 'local',
        syncMessage: input.cloudId ? '云端已建局' : '本地草稿',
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

  swapPlayerPositions(indexA: number, indexB: number): void {
    setState((prev) => {
      if (
        !Number.isInteger(indexA) ||
        !Number.isInteger(indexB) ||
        indexA === indexB ||
        indexA < 0 ||
        indexB < 0 ||
        indexA >= prev.players.length ||
        indexB >= prev.players.length
      ) {
        return prev;
      }
      const next = [...prev.players];
      const temp = next[indexA];
      next[indexA] = next[indexB];
      next[indexB] = temp;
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
    setState(
      (prev) => {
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
      },
      { debouncePersist: true }
    );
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
  },

  addExtraRound(): { ok: boolean; added: number; error?: string } {
    if (state.players.length < 4) {
      return { ok: false, added: 0, error: '至少需要 4 人才能加赛' };
    }
    let added = 0;
    setState((prev) => {
      const nextRoundNum =
        prev.matches.reduce((maxR, m) => Math.max(maxR, m.round), 0) + 1;
      const fresh = generateModeSchedule(
        prev.mode,
        prev.players,
        prev.courtCount,
        1,
        { preferMixedDoubles: prev.preferMixedDoubles, existingMatches: prev.matches }
      ).map((m, idx) => ({
        ...m,
        id: `m_r${nextRoundNum}_c${idx + 1}_${Date.now()}`,
        round: nextRoundNum
      }));
      added = fresh.length;
      if (fresh.length === 0) return prev;
      return {
        ...prev,
        roundsCount: Math.max(prev.roundsCount, nextRoundNum),
        status: 'running',
        matches: [...prev.matches, ...fresh],
        updatedAt: Date.now()
      };
    });
    return { ok: added > 0, added };
  },

  finishTournamentNow(): void {
    setState((prev) => ({
      ...prev,
      status: 'finished',
      updatedAt: Date.now()
    }));
  },

  swapMatchPartners(matchId: string): boolean {
    let swapped = false;
    setState((prev) => {
      const res = swapMatchPartners(prev.matches, matchId, prev.mode);
      swapped = res.swapped;
      if (!res.swapped) return prev;
      return {
        ...prev,
        matches: res.matches,
        updatedAt: Date.now()
      };
    });
    return swapped;
  },

  substitutePlayer(
    oldPlayerId: string,
    newPlayerId: string,
    scope: SubstitutionScope,
    targetMatchId?: string
  ): { updatedCount: number; skippedCount: number } {
    let result = { updatedCount: 0, skippedCount: 0 };
    setState((prev) => {
      const newPlayer = prev.players.find((p) => p.id === newPlayerId);
      if (!newPlayer) return prev;
      const res = substitutePlayerInMatches(
        prev.matches,
        oldPlayerId,
        newPlayer,
        scope,
        targetMatchId,
        prev.mode
      );
      result = { updatedCount: res.updatedCount, skippedCount: res.skippedCount };
      if (res.updatedCount === 0) return prev;
      return {
        ...prev,
        matches: res.matches,
        updatedAt: Date.now()
      };
    });
    return result;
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
