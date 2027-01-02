import { useSyncExternalStore } from 'react';
import { cycleGender, type PlayerGender } from '@/core/rosterImport';
import {
  computeSquadTotals,
  computeStandings,
  generateModeSchedule,
  getDynamicScoreCap,
  type DoublesMatch,
  type PlayerSquad,
  type PlayerStanding,
  type RosterPlayer
} from '@/core/rotation';
import type { CompletedTournamentSnapshot } from '@/core/performanceStats';
import {
  formatRelativeTimeLabel,
  normalizeCloudDocToCompletedSnapshot,
  parseTimestampMs
} from '@/core/cloudNormalizer';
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
const HISTORY_MIGRATION_MARKER_KEY = 'badminton_v7_legacy_history_migrated_v1';
const LEGACY_HISTORY_MAP_KEY = 'local_completed_tournament_map_v2';
const LEGACY_COMPLETED_IDS_KEY = 'local_completed_tournament_ids_v1';
const LEGACY_SNAPSHOT_PREFIX = 'local_tournament_snapshot_';
const MAX_HISTORY_ITEMS = 100;
const SCORE_PERSIST_DEBOUNCE_MS = 250;

let lastStorageError: string | null = null;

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

function formatStorageError(err: unknown): string {
  return err instanceof Error && err.message ? err.message : String(err || 'storage_write_failed');
}

function writeStorageRaw(key: string, value: unknown): boolean {
  try {
    const wxApi = getWx();
    if (wxApi && typeof wxApi.setStorageSync === 'function') {
      wxApi.setStorageSync(key, value);
      return true;
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(key, JSON.stringify(value));
      return true;
    }
    return true;
  } catch (err) {
    lastStorageError = formatStorageError(err);
    return false;
  }
}

function persistState(next: ActiveTournamentState): void {
  try {
    const wxApi = getWx();
    if (wxApi && typeof wxApi.setStorageSync === 'function') {
      wxApi.setStorageSync(STORAGE_KEY, next);
      lastStorageError = null;
      return;
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      lastStorageError = null;
    }
  } catch (err) {
    lastStorageError = formatStorageError(err);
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

function normalizeLegacyRecordToSnapshot(
  entry: Record<string, unknown>,
  fallbackId?: string
): CompletedTournamentSnapshot | null {
  const id = String(entry.id || entry._id || fallbackId || '').trim();
  if (!id) return null;

  if (Array.isArray(entry.matches) && Array.isArray(entry.players)) {
    const modeRaw = String(entry.mode || 'multi_rotate').trim();
    const mode: MatchMode =
      modeRaw === 'fixed_pair_rr' || modeRaw === 'squad_doubles' ? modeRaw : 'multi_rotate';
    const finishedAt =
      parseTimestampMs(entry.finishedAt) ||
      parseTimestampMs(entry.updatedAt) ||
      parseTimestampMs(entry.updatedAtTs) ||
      parseTimestampMs(entry.createdAt) ||
      Date.now();
    const name = String(entry.name || '').trim() || MODE_LABELS[mode];
    const modeLabel = String(entry.modeLabel || '').trim() || MODE_LABELS[mode];
    const updatedAtLabel =
      String(entry.updatedAtLabel || '').trim() || formatRelativeTimeLabel(finishedAt, 'finished');
    return {
      id,
      name,
      mode,
      modeLabel,
      courtCount:
        typeof entry.courtCount === 'number' && Number.isFinite(entry.courtCount) && entry.courtCount > 0
          ? Math.floor(entry.courtCount)
          : 1,
      pointsPerGame:
        entry.pointsPerGame === 11 || entry.pointsPerGame === 15 ? entry.pointsPerGame : 21,
      finishedAt,
      updatedAtLabel,
      players: entry.players as RosterPlayer[],
      matches: entry.matches as DoublesMatch[]
    };
  }

  return normalizeCloudDocToCompletedSnapshot(entry.id || entry._id ? entry : { ...entry, id });
}

function collectLegacyCompletedHistory(): CompletedTournamentSnapshot[] {
  const entries: Array<{ rec: Record<string, unknown>; fallbackId?: string }> = [];

  try {
    const rawMap = readStorageRaw(LEGACY_HISTORY_MAP_KEY);
    if (rawMap) {
      const parsed = typeof rawMap === 'string' ? JSON.parse(rawMap) : rawMap;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object') {
            entries.push({ rec: item as Record<string, unknown> });
          }
        }
      } else if (parsed && typeof parsed === 'object') {
        for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
          if (val && typeof val === 'object') {
            entries.push({ rec: val as Record<string, unknown>, fallbackId: key });
          }
        }
      }
    }
  } catch {
    // ignore corrupted legacy map
  }

  try {
    const rawIds = readStorageRaw(LEGACY_COMPLETED_IDS_KEY);
    const parsedIds = typeof rawIds === 'string' ? JSON.parse(rawIds) : rawIds;
    if (Array.isArray(parsedIds)) {
      for (const rawId of parsedIds) {
        const id = String(rawId || '').trim();
        if (!id) continue;
        const rawSnap = readStorageRaw(`${LEGACY_SNAPSHOT_PREFIX}${id}`);
        if (!rawSnap) continue;
        const parsedSnap = typeof rawSnap === 'string' ? JSON.parse(rawSnap) : rawSnap;
        if (parsedSnap && typeof parsedSnap === 'object') {
          entries.push({ rec: parsedSnap as Record<string, unknown>, fallbackId: id });
        }
      }
    }
  } catch {
    // ignore corrupted legacy ids/snapshots
  }

  const migrated: CompletedTournamentSnapshot[] = [];
  const seen = new Set<string>();
  for (const { rec, fallbackId } of entries) {
    const snap = normalizeLegacyRecordToSnapshot(rec, fallbackId);
    if (snap && snap.id && !seen.has(snap.id)) {
      seen.add(snap.id);
      migrated.push(snap);
    }
  }
  return migrated;
}

function readPersistedHistoryArray(): CompletedTournamentSnapshot[] {
  try {
    const wxApi = getWx();
    if (wxApi && typeof wxApi.getStorageSync === 'function') {
      const raw = wxApi.getStorageSync(HISTORY_STORAGE_KEY);
      if (Array.isArray(raw)) return raw as CompletedTournamentSnapshot[];
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      const text = globalThis.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (text) {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) return parsed as CompletedTournamentSnapshot[];
      }
    }
  } catch {
    // ignore in non-browser/test runtime
  }
  return [];
}

function loadCompletedHistory(): CompletedTournamentSnapshot[] {
  const current = readPersistedHistoryArray();
  const marker = readStorageRaw(HISTORY_MIGRATION_MARKER_KEY);
  if (marker === '1' || marker === true) {
    return current;
  }

  const legacyItems = collectLegacyCompletedHistory();
  if (legacyItems.length === 0) {
    if (current.length > 0) {
      writeStorageRaw(HISTORY_MIGRATION_MARKER_KEY, '1');
    }
    return current;
  }

  const byId = new Map<string, CompletedTournamentSnapshot>();
  for (const item of current) {
    if (item && item.id) byId.set(item.id, item);
  }
  for (const item of legacyItems) {
    if (item && item.id && !byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  const merged = Array.from(byId.values()).sort((a, b) => b.finishedAt - a.finishedAt);
  const { ok, persisted } = persistCompletedHistory(merged);
  if (ok) {
    writeStorageRaw(HISTORY_MIGRATION_MARKER_KEY, '1');
    return persisted;
  }
  const stored = readPersistedHistoryArray();
  return stored.length > 0 ? stored : merged.slice(0, MAX_HISTORY_ITEMS);
}

function persistCompletedHistory(items: CompletedTournamentSnapshot[]): {
  ok: boolean;
  persisted: CompletedTournamentSnapshot[];
} {
  const wxApi = getWx();
  const hasWx = Boolean(wxApi && typeof wxApi.setStorageSync === 'function');
  const hasLocal = typeof globalThis.localStorage !== 'undefined';
  const initialCandidate = items.slice(0, MAX_HISTORY_ITEMS);
  if (!hasWx && !hasLocal) {
    return { ok: true, persisted: initialCandidate };
  }

  const writeAttempt = (payload: CompletedTournamentSnapshot[]): void => {
    if (hasWx && wxApi && typeof wxApi.setStorageSync === 'function') {
      wxApi.setStorageSync(HISTORY_STORAGE_KEY, payload);
      return;
    }
    if (hasLocal) {
      globalThis.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(payload));
    }
  };

  let candidate = initialCandidate;
  while (true) {
    try {
      writeAttempt(candidate);
      lastStorageError = null;
      return { ok: true, persisted: candidate };
    } catch (err) {
      lastStorageError = formatStorageError(err);
      if (candidate.length <= 1) {
        return { ok: false, persisted: [] };
      }
      const dropCount = Math.max(1, Math.min(10, Math.ceil(candidate.length * 0.2)));
      candidate = candidate.slice(0, Math.max(1, candidate.length - dropCount));
    }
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

  flushPersist(): void {
    flushPersistState(state);
  },

  getLastStorageError(): string | null {
    return lastStorageError;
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
    const baseName = String(snapshot.name || '').trim() || MODE_LABELS[snapshot.mode];
    setState(() => ({
      id: `t_${Date.now()}`,
      cloudId: undefined,
      name: `${baseName}（再来一局）`,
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
      const cleanModeLabel = String(summary.modeLabel || '').trim() || MODE_LABELS[summary.mode];
      const cleanName = String(summary.name || '').trim() || cleanModeLabel;
      return {
        id: summary.id,
        cloudId: isMock ? undefined : summary.id,
        name: cleanName,
        mode: summary.mode,
        modeLabel: cleanModeLabel,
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
    const defaultName = `${MODE_LABELS[mode]} · ${courtCount}片场地`;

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
        name: String(input.name || '').trim() || defaultName,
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
        const matches = prev.matches.map((m) => {
          if (m.id !== id) return m;
          const rawNextA = Math.max(0, m.scoreA + deltaA);
          const rawNextB = Math.max(0, m.scoreB + deltaB);
          const capA = getDynamicScoreCap(prev.pointsPerGame, Math.max(m.scoreB, rawNextB));
          const capB = getDynamicScoreCap(prev.pointsPerGame, Math.max(m.scoreA, rawNextA));
          const nextA = Math.max(0, Math.min(capA, rawNextA));
          const nextB = Math.max(0, Math.min(capB, rawNextB));
          const actualDeltaA = nextA - m.scoreA;
          const actualDeltaB = nextB - m.scoreB;
          let rallyHistory = Array.isArray(m.rallyHistory) ? [...m.rallyHistory] : [];
          let lastServer = m.lastServer;

          if (actualDeltaA > 0 && actualDeltaB === 0) {
            const count = Math.min(actualDeltaA, 12);
            for (let i = 0; i < count; i += 1) rallyHistory.push('A');
            lastServer = 'A';
          } else if (actualDeltaB > 0 && actualDeltaA === 0) {
            const count = Math.min(actualDeltaB, 12);
            for (let i = 0; i < count; i += 1) rallyHistory.push('B');
            lastServer = 'B';
          } else if (actualDeltaA < 0 && actualDeltaB === 0) {
            const removeCount = Math.min(Math.abs(actualDeltaA), 12);
            for (let r = 0; r < removeCount; r += 1) {
              const idx = rallyHistory.lastIndexOf('A');
              if (idx >= 0) rallyHistory.splice(idx, 1);
            }
          } else if (actualDeltaB < 0 && actualDeltaA === 0) {
            const removeCount = Math.min(Math.abs(actualDeltaB), 12);
            for (let r = 0; r < removeCount; r += 1) {
              const idx = rallyHistory.lastIndexOf('B');
              if (idx >= 0) rallyHistory.splice(idx, 1);
            }
          }
          if (rallyHistory.length > 12) {
            rallyHistory = rallyHistory.slice(-12);
          }

          return {
            ...m,
            status: 'playing' as const,
            scoreA: nextA,
            scoreB: nextB,
            rallyHistory,
            lastServer
          };
        });
        return { ...prev, status: 'running', matches, updatedAt: Date.now() };
      },
      { debouncePersist: true }
    );
  },

  setMatchServer(id: string, server: 'A' | 'B'): void {
    setState((prev) => ({
      ...prev,
      matches: prev.matches.map((m) =>
        m.id === id ? { ...m, lastServer: server } : m
      ),
      updatedAt: Date.now()
    }));
  },

  restoreMatchSnapshot(
    id: string,
    snapshot: {
      scoreA: number;
      scoreB: number;
      status: DoublesMatch['status'];
      rallyHistory?: Array<'A' | 'B'>;
      lastServer?: 'A' | 'B';
    }
  ): void {
    setState((prev) => {
      const matches = prev.matches.map((m) =>
        m.id === id
          ? {
              ...m,
              scoreA: snapshot.scoreA,
              scoreB: snapshot.scoreB,
              status: snapshot.status,
              rallyHistory: snapshot.rallyHistory,
              lastServer: snapshot.lastServer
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
      const existingIds = new Set(prev.matches.map((m) => m.id));
      const fresh = generateModeSchedule(
        prev.mode,
        prev.players,
        prev.courtCount,
        1,
        { preferMixedDoubles: prev.preferMixedDoubles, existingMatches: prev.matches }
      ).map((m, idx) => {
        let id = m.id;
        if (!id || existingIds.has(id)) {
          let seq = 1;
          do {
            id = `m_r${m.round}_c${idx + 1}_${seq}`;
            seq += 1;
          } while (existingIds.has(id));
        }
        existingIds.add(id);
        return { ...m, id };
      });
      added = fresh.length;
      if (fresh.length === 0) return prev;
      const maxRound = fresh.reduce((mx, m) => Math.max(mx, m.round), prev.roundsCount);
      return {
        ...prev,
        roundsCount: Math.max(prev.roundsCount, maxRound),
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

export function flushPersist(): void {
  tournamentStore.flushPersist();
}

export function getLastStorageError(): string | null {
  return tournamentStore.getLastStorageError();
}

export function useActiveTournament(): ActiveTournamentState {
  return useSyncExternalStore(tournamentStore.subscribe, tournamentStore.getState);
}

export function buildShareReportText(
  tournament: ActiveTournamentState,
  standings?: PlayerStanding[]
): string {
  const rows = standings || computeStandings(tournament.players, tournament.matches);
  const finished = tournament.matches.filter((m) => m.status === 'finished').length;
  const cleanTitle =
    String(tournament.name || '').trim() || tournament.modeLabel || '羽球赛事';
  const lines = [
    `【${cleanTitle}】战报`,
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
