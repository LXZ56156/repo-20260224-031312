import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, ScrollView, Text, View } from '@tarojs/components';
import Taro, {
  useDidHide,
  useDidShow,
  useRouter,
  useShareAppMessage,
  useShareTimeline
} from '@tarojs/taro';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Cloud,
  Droplets,
  History,
  Share2,
  X
} from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  AppButton,
  PillTag,
  SectionHeader,
  SurfaceCard
} from '@/components/ui';
import {
  buildWaterSettlementText,
  computeWaterBalanceSummary,
  computeWaterSettlementPlan,
  type WaterEntry,
  type WaterPlayer
} from '@/core/waterCalc';
import { copyTextWithToast } from '@/platform/clipboard';
import { cloudWaterSession, isH5Preview } from '@/platform/cloud';
import { useActiveTournament } from '@/store/tournamentStore';
import { COLORS, PLACEHOLDER_STYLE } from '../../theme/tokens';

interface PersistedWaterState {
  entries: WaterEntry[];
  extraPlayers: WaterPlayer[];
}

interface CloudWaterParticipantRaw {
  id?: string;
  name?: string;
}

interface CloudWaterV2EntryRaw {
  id?: string;
  rootEntryId?: string;
  category?: string;
  status?: string;
  createdAtMs?: number;
  actorNameSnapshot?: string;
  payload?: {
    winnerIds?: string[];
    loserIds?: string[];
    unitsPerPlayer?: number;
  } | null;
}

interface CloudWaterV1EntryRaw {
  id?: string;
  type?: string;
  winnerIds?: string[];
  loserIds?: string[];
  unitsPerPlayer?: number;
  createdAtMs?: number;
}

interface CloudWaterV2RoomRaw {
  id?: string;
  activeRoundId?: string;
  roomVersion?: number;
  participants?: CloudWaterParticipantRaw[];
}

interface CloudWaterV2RoundRaw {
  id?: string;
  title?: string;
}

interface CloudWaterV1SessionRaw {
  id?: string;
  title?: string;
  version?: number;
  participants?: CloudWaterParticipantRaw[];
  entries?: CloudWaterV1EntryRaw[];
}

interface CloudWaterPayload {
  room?: CloudWaterV2RoomRaw | null;
  round?: CloudWaterV2RoundRaw | null;
  entries?: CloudWaterV2EntryRaw[];
  session?: CloudWaterV1SessionRaw | null;
  legacySession?: CloudWaterV1SessionRaw | null;
}

interface CloudLedgerSummary {
  id: string;
  title: string;
  participantCount: number;
  recordCount: number;
  updatedAtMs: number;
  legacy: boolean;
}

interface CloudLedgerListPayload {
  ledgers?: Array<{
    id?: string;
    title?: string;
    participantCount?: number;
    recordCount?: number;
    updatedAtMs?: number;
    legacy?: boolean;
  }>;
}

interface WaterEntryWithCloud extends WaterEntry {
  cloudRootEntryId?: string;
}

interface NormalizedCloudRoom {
  roomId: string;
  mode: 'v2' | 'v1';
  title: string;
  roundId: string;
  version: number;
  players: WaterPlayer[];
  entries: WaterEntryWithCloud[];
}

type PendingWaterOp =
  | {
      opId: string;
      kind: 'addPlayer';
      tempPlayerId: string;
      name: string;
    }
  | {
      opId: string;
      kind: 'recordGame';
      tempEntryId: string;
      winners: string[];
      losers: string[];
      stake: number;
      createdAt: number;
    }
  | {
      opId: string;
      kind: 'undoEntry';
      entryId: string;
      cloudRootEntryId?: string;
    };

const POLL_INTERVAL_MS = 8000;
const STANDALONE_WATER_STORAGE_KEY = 'badminton_v7_water_standalone';

function normalizeDisplayName(raw: string | undefined, fallback = '未命名球友'): string {
  const clean = String(raw || '').trim();
  return clean || fallback;
}

function mergeCloudSnapshotWithPending(
  base: NormalizedCloudRoom,
  ops: PendingWaterOp[]
): NormalizedCloudRoom {
  if (ops.length === 0) return base;

  const players: WaterPlayer[] = base.players.map((p) => ({ ...p }));
  let entries: WaterEntryWithCloud[] = base.entries.map((e) => ({ ...e }));

  const tempIdToName = new Map<string, string>();
  const nameLowerToId = new Map<string, string>();
  for (const p of players) {
    const key = p.name.trim().toLowerCase();
    if (key && !nameLowerToId.has(key)) {
      nameLowerToId.set(key, p.id);
    }
  }

  for (const op of ops) {
    if (op.kind === 'addPlayer') {
      const cleanName = normalizeDisplayName(op.name);
      const lower = cleanName.toLowerCase();
      tempIdToName.set(op.tempPlayerId, cleanName);
      if (!nameLowerToId.has(lower)) {
        players.push({ id: op.tempPlayerId, name: cleanName });
        nameLowerToId.set(lower, op.tempPlayerId);
      }
    }
  }

  const resolvePlayerId = (id: string): string => {
    const tempName = tempIdToName.get(id);
    if (tempName) {
      const mapped = nameLowerToId.get(tempName.toLowerCase());
      if (mapped) return mapped;
    }
    return id;
  };

  for (const op of ops) {
    if (op.kind === 'recordGame') {
      if (!entries.some((e) => e.id === op.tempEntryId)) {
        entries = [
          {
            id: op.tempEntryId,
            winners: op.winners.map(resolvePlayerId),
            losers: op.losers.map(resolvePlayerId),
            stake: op.stake,
            note: '离线暂存',
            createdAt: op.createdAt
          },
          ...entries
        ];
      }
    } else if (op.kind === 'undoEntry') {
      entries = entries.filter(
        (e) =>
          e.id !== op.entryId &&
          !(op.cloudRootEntryId && e.cloudRootEntryId === op.cloudRootEntryId)
      );
    }
  }

  return {
    ...base,
    players,
    entries
  };
}

function createInitialH5Entries(basePlayers: WaterPlayer[], h5: boolean): WaterEntry[] {
  if (!h5 || basePlayers.length < 4) return [];
  return [
    {
      id: 'w_init_1',
      winners: basePlayers.slice(0, 2).map((p) => p.id),
      losers: basePlayers.slice(2, 4).map((p) => p.id),
      stake: 1,
      note: '首局热身',
      createdAt: Date.now() - 600000
    }
  ];
}

function loadWaterStateForKey(
  key: string,
  basePlayers: WaterPlayer[],
  h5: boolean
): PersistedWaterState {
  try {
    const saved = Taro.getStorageSync(key);
    if (Array.isArray(saved)) {
      return { entries: saved as WaterEntry[], extraPlayers: [] };
    }
    if (saved && typeof saved === 'object') {
      const obj = saved as Partial<PersistedWaterState>;
      const entries = Array.isArray(obj.entries) ? obj.entries : [];
      const extraPlayers = Array.isArray(obj.extraPlayers)
        ? obj.extraPlayers.filter(
            (p): p is WaterPlayer =>
              Boolean(p && typeof p.id === 'string' && typeof p.name === 'string')
          )
        : [];
      return { entries, extraPlayers };
    }
  } catch {
    // ignore storage read error
  }
  return {
    entries: createInitialH5Entries(basePlayers, h5),
    extraPlayers: []
  };
}

function normalizeCloudRoomPayload(
  payload: CloudWaterPayload | undefined,
  fallbackRoomId = ''
): NormalizedCloudRoom | null {
  if (!payload || typeof payload !== 'object') return null;

  if (payload.room && typeof payload.room === 'object') {
    const roomId = String(payload.room.id || fallbackRoomId).trim();
    if (!roomId) return null;
    const players: WaterPlayer[] = (Array.isArray(payload.room.participants)
      ? payload.room.participants
      : []
    )
      .map((p) => ({
        id: String(p?.id || '').trim(),
        name: String(p?.name || '').trim()
      }))
      .filter((p) => Boolean(p.id && p.name));

    const entries: WaterEntryWithCloud[] = (Array.isArray(payload.entries)
      ? payload.entries
      : []
    )
      .filter(
        (item) =>
          item &&
          item.category === 'game' &&
          item.status === 'active' &&
          item.payload &&
          Array.isArray(item.payload.winnerIds) &&
          Array.isArray(item.payload.loserIds)
      )
      .map((item) => ({
        id: String(item.id || '').trim(),
        cloudRootEntryId: String(item.rootEntryId || item.id || '').trim(),
        winners: (item.payload?.winnerIds || []).map((id) => String(id || '').trim()).filter(Boolean),
        losers: (item.payload?.loserIds || []).map((id) => String(id || '').trim()).filter(Boolean),
        stake: Math.max(1, Number(item.payload?.unitsPerPlayer || 1)),
        note: item.actorNameSnapshot ? `${item.actorNameSnapshot} 记` : undefined,
        createdAt: Number(item.createdAtMs || 0)
      }))
      .filter((e) => Boolean(e.id && e.winners.length > 0 && e.losers.length > 0))
      .sort((a, b) => b.createdAt - a.createdAt);

    return {
      roomId,
      mode: 'v2',
      title: String(payload.round?.title || '云端水账').trim() || '云端水账',
      roundId: String(payload.round?.id || payload.room.activeRoundId || '').trim(),
      version: Number(payload.room.roomVersion || 0),
      players,
      entries
    };
  }

  const session = payload.session || payload.legacySession;
  if (session && typeof session === 'object') {
    const roomId = String(session.id || fallbackRoomId).trim();
    if (!roomId) return null;
    const players: WaterPlayer[] = (Array.isArray(session.participants)
      ? session.participants
      : []
    )
      .map((p) => ({
        id: String(p?.id || '').trim(),
        name: String(p?.name || '').trim()
      }))
      .filter((p) => Boolean(p.id && p.name));

    const entries: WaterEntryWithCloud[] = (Array.isArray(session.entries)
      ? session.entries
      : []
    )
      .filter((item) => item && item.type === 'game')
      .map((item) => ({
        id: String(item.id || '').trim(),
        winners: (Array.isArray(item.winnerIds) ? item.winnerIds : [])
          .map((id) => String(id || '').trim())
          .filter(Boolean),
        losers: (Array.isArray(item.loserIds) ? item.loserIds : [])
          .map((id) => String(id || '').trim())
          .filter(Boolean),
        stake: Math.max(1, Number(item.unitsPerPlayer || 1)),
        createdAt: Number(item.createdAtMs || 0)
      }))
      .filter((e) => Boolean(e.id && e.winners.length > 0 && e.losers.length > 0))
      .sort((a, b) => b.createdAt - a.createdAt);

    return {
      roomId,
      mode: 'v1',
      title: String(session.title || '云端水账').trim() || '云端水账',
      roundId: '',
      version: Number(session.version || 0),
      players,
      entries
    };
  }

  return null;
}

function formatLedgerTime(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${m}-${day} ${hh}:${mm}`;
}

export default function WaterPage() {
  const router = useRouter();
  const tournament = useActiveTournament();
  const h5 = isH5Preview();

  const initialRouteRoomId = useMemo(
    () =>
      String(
        router.params?.roomId || router.params?.sessionId || router.params?.id || ''
      ).trim(),
    [router.params]
  );

  const basePlayers: WaterPlayer[] = useMemo(
    () =>
      tournament.players.map((p) => ({
        id: p.id,
        name: normalizeDisplayName(p.name)
      })),
    [tournament.players]
  );

  const storageKey = useMemo(() => {
    const tid = String(tournament.id || '').trim();
    return tid ? `badminton_v7_water_${tid}` : STANDALONE_WATER_STORAGE_KEY;
  }, [tournament.id]);

  const loadedKeyRef = useRef(storageKey);
  const localIdSeqRef = useRef(0);
  const roomEpochRef = useRef(0);
  const fetchSeqRef = useRef(0);
  const flushingPendingRef = useRef(false);
  const recordingRef = useRef(false);
  const undoingRef = useRef(false);
  const addingPlayerRef = useRef(false);
  const hasShownOnceRef = useRef(false);
  const cloudRoomIdRef = useRef('');
  const cloudBaseRef = useRef<NormalizedCloudRoom | null>(null);
  const pendingOpsRef = useRef<PendingWaterOp[]>([]);

  const initialState = useMemo(
    () => loadWaterStateForKey(storageKey, basePlayers, h5),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [entries, setEntries] = useState<WaterEntryWithCloud[]>(initialState.entries);
  const [extraPlayers, setExtraPlayers] = useState<WaterPlayer[]>(initialState.extraPlayers);
  const [cloudRoomId, setCloudRoomId] = useState<string>('');
  const [cloudMode, setCloudMode] = useState<'local' | 'v2' | 'v1'>('local');
  const [cloudTitle, setCloudTitle] = useState<string>('');
  const [cloudRoundId, setCloudRoundId] = useState<string>('');
  const [cloudVersion, setCloudVersion] = useState<number>(0);
  const [cloudPlayers, setCloudPlayers] = useState<WaterPlayer[]>([]);
  const [cloudBusy, setCloudBusy] = useState<boolean>(false);
  const [pendingOps, setPendingOps] = useState<PendingWaterOp[]>([]);
  const [isPageVisible, setIsPageVisible] = useState<boolean>(true);
  const [ledgerDrawerOpen, setLedgerDrawerOpen] = useState<boolean>(false);
  const [ledgers, setLedgers] = useState<CloudLedgerSummary[]>([]);
  const [ledgersLoading, setLedgersLoading] = useState<boolean>(false);

  const [newPlayerName, setNewPlayerName] = useState('');
  const [winners, setWinners] = useState<string[]>([]);
  const [losers, setLosers] = useState<string[]>([]);
  const [stake, setStake] = useState(1);
  const [conflictHint, setConflictHint] = useState('');
  const conflictTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    cloudRoomIdRef.current = cloudRoomId;
  }, [cloudRoomId]);

  useEffect(() => {
    return () => {
      if (conflictTimerRef.current) clearTimeout(conflictTimerRef.current);
    };
  }, []);

  const updatePendingOps = useCallback(
    (updater: (prev: PendingWaterOp[]) => PendingWaterOp[]) => {
      const next = updater(pendingOpsRef.current);
      pendingOpsRef.current = next;
      setPendingOps(next);
      return next;
    },
    []
  );

  const applyCloudSnapshot = useCallback(
    (snapshot: NormalizedCloudRoom, opsOverride?: PendingWaterOp[]) => {
      cloudBaseRef.current = snapshot;
      const ops = opsOverride ?? pendingOpsRef.current;
      const merged = mergeCloudSnapshotWithPending(snapshot, ops);

      setCloudRoomId(merged.roomId);
      setCloudMode(merged.mode);
      setCloudTitle(merged.title);
      setCloudRoundId(merged.roundId);
      setCloudVersion(merged.version);
      setCloudPlayers(merged.players);
      setEntries(merged.entries);

      // 刷新名单后自动清理已不在最新名单内的 winners / losers 失效 ID
      const validIds = new Set(merged.players.map((p) => p.id));
      setWinners((prev) => {
        const filtered = prev.filter((id) => validIds.has(id));
        return filtered.length === prev.length ? prev : filtered;
      });
      setLosers((prev) => {
        const filtered = prev.filter((id) => validIds.has(id));
        return filtered.length === prev.length ? prev : filtered;
      });
    },
    []
  );

  const fetchRawCloudRoom = useCallback(
    async (
      cleanId: string
    ): Promise<{ snapshot: NormalizedCloudRoom | null; error?: string }> => {
      const v2Res = await cloudWaterSession<CloudWaterPayload>('get', {
        apiVersion: 2,
        roomId: cleanId
      });
      if (v2Res.ok) {
        const parsed = normalizeCloudRoomPayload(v2Res.data, cleanId);
        if (parsed) return { snapshot: parsed };
      }
      const v1Res = await cloudWaterSession<CloudWaterPayload>('get', {
        sessionId: cleanId
      });
      if (v1Res.ok) {
        const parsed = normalizeCloudRoomPayload(v1Res.data, cleanId);
        if (parsed) return { snapshot: parsed };
      }
      return {
        snapshot: null,
        error: v2Res.error || v1Res.error
      };
    },
    []
  );

  const fetchCloudRoom = useCallback(
    async (roomId: string, silent = false): Promise<boolean> => {
      const cleanId = String(roomId || '').trim();
      if (!cleanId || h5) return false;
      const epoch = roomEpochRef.current;
      const fetchSeq = ++fetchSeqRef.current;
      if (!silent) setCloudBusy(true);
      try {
        const initial = await fetchRawCloudRoom(cleanId);
        if (epoch !== roomEpochRef.current || fetchSeq !== fetchSeqRef.current) return false;

        let latestSnapshot = initial.snapshot;
        if (!latestSnapshot) {
          if (!silent) {
            Taro.showToast({
              title:
                initial.error ||
                (pendingOpsRef.current.length > 0
                  ? '网络仍不可用，离线记录已保留'
                  : '云端水账暂不可用，请稍后重试'),
              icon: 'none'
            });
          }
          return false;
        }

        // 若当前仍处于同一房间且有离线暂存队列，先按序互斥补发，再与云端合并展示
        if (pendingOpsRef.current.length > 0 && cloudRoomIdRef.current === cleanId) {
          if (flushingPendingRef.current) {
            applyCloudSnapshot(latestSnapshot);
            return true;
          }

          flushingPendingRef.current = true;
          let progressed = false;
          try {
            while (pendingOpsRef.current.length > 0) {
              if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== cleanId) {
                return false;
              }
              const currentQueue = pendingOpsRef.current;
              const op = currentQueue[0];
              const tempIdToName = new Map<string, string>();
              for (const item of currentQueue) {
                if (item.kind === 'addPlayer') {
                  tempIdToName.set(item.tempPlayerId, item.name.trim());
                }
              }
              const nameToRealId = new Map<string, string>();
              for (const p of latestSnapshot.players) {
                nameToRealId.set(p.name.trim().toLowerCase(), p.id);
              }

              if (op.kind === 'addPlayer') {
                const cleanName = op.name.trim();
                const consumeAddPlayer = (realId: string): PendingWaterOp[] =>
                  updatePendingOps((prev) =>
                    prev
                      .filter((item) => item.opId !== op.opId)
                      .map((nextOp) =>
                        nextOp.kind === 'recordGame'
                          ? {
                              ...nextOp,
                              winners: nextOp.winners.map((id) =>
                                id === op.tempPlayerId ? realId : id
                              ),
                              losers: nextOp.losers.map((id) =>
                                id === op.tempPlayerId ? realId : id
                              )
                            }
                          : nextOp
                      )
                  );

                const existingRealId = nameToRealId.get(cleanName.toLowerCase());
                if (existingRealId) {
                  const nextOps = consumeAddPlayer(existingRealId);
                  applyCloudSnapshot(latestSnapshot, nextOps);
                  progressed = true;
                  continue;
                }
                const addRes =
                  latestSnapshot.mode === 'v2'
                    ? await cloudWaterSession<CloudWaterPayload>('addParticipants', {
                        apiVersion: 2,
                        roomId: latestSnapshot.roomId,
                        names: [cleanName],
                        expectedRoomVersion: latestSnapshot.version,
                        clientRequestId: op.opId
                      })
                    : await cloudWaterSession<CloudWaterPayload>('addParticipants', {
                        sessionId: latestSnapshot.roomId,
                        names: [cleanName],
                        expectedVersion: latestSnapshot.version,
                        clientRequestId: op.opId
                      });
                if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== cleanId) {
                  return false;
                }
                if (!addRes.ok) break;
                const updated = normalizeCloudRoomPayload(addRes.data, cleanId);
                if (updated) {
                  latestSnapshot = updated;
                } else {
                  const refetched = await fetchRawCloudRoom(cleanId);
                  if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== cleanId) {
                    return false;
                  }
                  if (refetched.snapshot) latestSnapshot = refetched.snapshot;
                }
                const syncedRealId = latestSnapshot.players.find(
                  (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase()
                )?.id;
                if (!syncedRealId) {
                  // 未解析到云端真实 ID，保留在队头待下次重试，避免后续依赖 op 永久卡死
                  break;
                }
                const nextOps = consumeAddPlayer(syncedRealId);
                applyCloudSnapshot(latestSnapshot, nextOps);
                progressed = true;
              } else if (op.kind === 'recordGame') {
                const resolveId = (rawId: string): string => {
                  const tempName = tempIdToName.get(rawId);
                  if (tempName) {
                    return nameToRealId.get(tempName.toLowerCase()) || '';
                  }
                  return latestSnapshot!.players.some((p) => p.id === rawId) ? rawId : '';
                };
                const resolvedWinners = op.winners.map(resolveId).filter(Boolean);
                const resolvedLosers = op.losers.map(resolveId).filter(Boolean);
                if (
                  resolvedWinners.length !== op.winners.length ||
                  resolvedLosers.length !== op.losers.length
                ) {
                  // 依赖球友尚未同步成功，暂停本轮后续补发
                  break;
                }
                const recRes =
                  latestSnapshot.mode === 'v2' && latestSnapshot.roundId
                    ? await cloudWaterSession<CloudWaterPayload>('recordGame', {
                        apiVersion: 2,
                        roomId: latestSnapshot.roomId,
                        roundId: latestSnapshot.roundId,
                        winnerIds: resolvedWinners,
                        loserIds: resolvedLosers,
                        unitsPerPlayer: op.stake,
                        clientRequestId: op.opId
                      })
                    : await cloudWaterSession<CloudWaterPayload>('recordGame', {
                        sessionId: latestSnapshot.roomId,
                        winnerIds: resolvedWinners,
                        loserIds: resolvedLosers,
                        unitsPerPlayer: op.stake,
                        expectedVersion: latestSnapshot.version,
                        clientRequestId: op.opId
                      });
                if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== cleanId) {
                  return false;
                }
                if (!recRes.ok) break;
                const nextOps = updatePendingOps((prev) =>
                  prev.filter((item) => item.opId !== op.opId)
                );
                progressed = true;
                const refetched = await fetchRawCloudRoom(cleanId);
                if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== cleanId) {
                  return false;
                }
                if (refetched.snapshot) latestSnapshot = refetched.snapshot;
                applyCloudSnapshot(latestSnapshot, nextOps);
              } else if (op.kind === 'undoEntry') {
                const stillExists = latestSnapshot.entries.some(
                  (e) =>
                    e.id === op.entryId ||
                    (op.cloudRootEntryId && e.cloudRootEntryId === op.cloudRootEntryId)
                );
                if (!stillExists) {
                  const nextOps = updatePendingOps((prev) =>
                    prev.filter((item) => item.opId !== op.opId)
                  );
                  applyCloudSnapshot(latestSnapshot, nextOps);
                  progressed = true;
                  continue;
                }
                const undoRes =
                  latestSnapshot.mode === 'v2' && latestSnapshot.roundId
                    ? await cloudWaterSession<CloudWaterPayload>('reverseEntry', {
                        apiVersion: 2,
                        roomId: latestSnapshot.roomId,
                        roundId: latestSnapshot.roundId,
                        rootEntryId: op.cloudRootEntryId || op.entryId,
                        expectedEntryId: op.entryId,
                        clientRequestId: op.opId
                      })
                    : await cloudWaterSession<CloudWaterPayload>('undoLast', {
                        sessionId: latestSnapshot.roomId,
                        expectedVersion: latestSnapshot.version,
                        clientRequestId: op.opId
                      });
                if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== cleanId) {
                  return false;
                }
                if (!undoRes.ok) break;
                const nextOps = updatePendingOps((prev) =>
                  prev.filter((item) => item.opId !== op.opId)
                );
                progressed = true;
                const refetched = await fetchRawCloudRoom(cleanId);
                if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== cleanId) {
                  return false;
                }
                if (refetched.snapshot) latestSnapshot = refetched.snapshot;
                applyCloudSnapshot(latestSnapshot, nextOps);
              }
            }
          } finally {
            flushingPendingRef.current = false;
          }

          if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== cleanId) {
            return false;
          }
          const remainingCount = pendingOpsRef.current.length;
          applyCloudSnapshot(latestSnapshot, pendingOpsRef.current);
          if (!silent) {
            if (remainingCount === 0 && progressed) {
              Taro.showToast({ title: '离线账目已全部同步', icon: 'success' });
            } else if (remainingCount > 0) {
              Taro.showToast({
                title: `仍有 ${remainingCount} 项待同步，已保留本地`,
                icon: 'none'
              });
            }
          }
          return true;
        }

        applyCloudSnapshot(latestSnapshot);
        return true;
      } finally {
        if (!silent && epoch === roomEpochRef.current) {
          setCloudBusy(false);
        }
      }
    },
    [h5, fetchRawCloudRoom, applyCloudSnapshot, updatePendingOps]
  );

  useDidShow(() => {
    setIsPageVisible(true);
    if (!hasShownOnceRef.current) {
      hasShownOnceRef.current = true;
      return;
    }
    const activeRoomId = cloudRoomIdRef.current;
    if (!h5 && activeRoomId) {
      void fetchCloudRoom(activeRoomId, true).catch(() => undefined);
    }
  });

  useDidHide(() => setIsPageVisible(false));

  useEffect(() => {
    if (!h5 && initialRouteRoomId) {
      fetchCloudRoom(initialRouteRoomId, false).catch(() => undefined);
    }
  }, [h5, initialRouteRoomId, fetchCloudRoom]);

  useEffect(() => {
    if (h5 || !cloudRoomId || !isPageVisible) return undefined;
    const timer = setInterval(() => {
      fetchCloudRoom(cloudRoomId, true).catch(() => undefined);
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [h5, cloudRoomId, isPageVisible, fetchCloudRoom]);

  useShareAppMessage(() => ({
    title: cloudRoomId
      ? `${cloudTitle || '快速打水'} · 邀你一起记水账`
      : '快速打水 · 邀你一起记水账',
    path: cloudRoomId
      ? `/pages/water/index?roomId=${encodeURIComponent(cloudRoomId)}`
      : '/pages/water/index'
  }));

  useShareTimeline(() => ({
    title: cloudRoomId
      ? `${cloudTitle || '快速打水'} · 邀你一起记水账`
      : '快速打水 · 邀你一起记水账',
    query: cloudRoomId ? `roomId=${encodeURIComponent(cloudRoomId)}` : ''
  }));

  const flashConflictHint = (msg: string) => {
    setConflictHint(msg);
    if (conflictTimerRef.current) clearTimeout(conflictTimerRef.current);
    conflictTimerRef.current = setTimeout(() => setConflictHint(''), 2400);
    Taro.showToast({ title: msg, icon: 'none', duration: 2000 });
  };

  const localPlayers: WaterPlayer[] = useMemo(() => {
    const seen = new Set(basePlayers.map((p) => p.id));
    return [...basePlayers, ...extraPlayers.filter((p) => !seen.has(p.id))];
  }, [basePlayers, extraPlayers]);

  const players: WaterPlayer[] = useMemo(
    () => (cloudRoomId ? cloudPlayers : localPlayers),
    [cloudRoomId, cloudPlayers, localPlayers]
  );

  useEffect(() => {
    if (cloudRoomId) return;
    if (loadedKeyRef.current !== storageKey) {
      loadedKeyRef.current = storageKey;
      const next = loadWaterStateForKey(storageKey, basePlayers, h5);
      setEntries(next.entries);
      setExtraPlayers(next.extraPlayers);
      setWinners([]);
      setLosers([]);
      return;
    }
    try {
      const payload: PersistedWaterState = { entries, extraPlayers };
      Taro.setStorageSync(storageKey, payload);
    } catch {
      // ignore storage write error
    }
  }, [cloudRoomId, storageKey, entries, extraPlayers, basePlayers, h5]);

  const handleEnableCloudCollab = async () => {
    if (h5) {
      Taro.showToast({ title: '云端协作需在微信小程序真机体验', icon: 'none' });
      return;
    }
    if (cloudBusy) return;
    const epoch = ++roomEpochRef.current;
    fetchSeqRef.current += 1;
    setCloudBusy(true);
    try {
      const ownerName = localPlayers[0]?.name || '我';
      let res = await cloudWaterSession<CloudWaterPayload>('createLedger', {
        apiVersion: 2,
        ownerName
      });
      if (epoch !== roomEpochRef.current) return;
      let snapshot = res.ok ? normalizeCloudRoomPayload(res.data) : null;
      if (!snapshot) {
        res = await cloudWaterSession<CloudWaterPayload>('create', { ownerName });
        if (epoch !== roomEpochRef.current) return;
        snapshot = res.ok ? normalizeCloudRoomPayload(res.data) : null;
      }
      if (!snapshot) {
        Taro.showToast({
          title: res.error || '云端账本创建失败，已保留单机记账',
          icon: 'none'
        });
        return;
      }

      const existingLower = new Set(
        snapshot.players.map((p) => p.name.trim().toLowerCase())
      );
      const missingNames = localPlayers
        .map((p) => p.name.trim())
        .filter((name) => name && !existingLower.has(name.toLowerCase()));
      if (missingNames.length > 0) {
        const addRes =
          snapshot.mode === 'v2'
            ? await cloudWaterSession<CloudWaterPayload>('addParticipants', {
                apiVersion: 2,
                roomId: snapshot.roomId,
                names: missingNames,
                expectedRoomVersion: snapshot.version
              })
            : await cloudWaterSession<CloudWaterPayload>('addParticipants', {
                sessionId: snapshot.roomId,
                names: missingNames,
                expectedVersion: snapshot.version
              });
        if (epoch !== roomEpochRef.current) return;
        if (addRes.ok) {
          const updated = normalizeCloudRoomPayload(addRes.data, snapshot.roomId);
          if (updated) snapshot = updated;
        }
      }

      updatePendingOps(() => []);
      applyCloudSnapshot(snapshot, []);
      setWinners([]);
      setLosers([]);
      setConflictHint('');
      setLedgerDrawerOpen(false);
      Taro.showToast({ title: '已开启云端协作，可转发邀球友', icon: 'success' });
    } finally {
      if (epoch === roomEpochRef.current) {
        setCloudBusy(false);
      }
    }
  };

  const handleSwitchToLocal = () => {
    roomEpochRef.current += 1;
    fetchSeqRef.current += 1;
    cloudBaseRef.current = null;
    updatePendingOps(() => []);
    if (conflictTimerRef.current) {
      clearTimeout(conflictTimerRef.current);
      conflictTimerRef.current = null;
    }
    setCloudBusy(false);
    setCloudRoomId('');
    setCloudMode('local');
    setCloudTitle('');
    setCloudRoundId('');
    setCloudVersion(0);
    setCloudPlayers([]);
    const restored = loadWaterStateForKey(storageKey, basePlayers, h5);
    setEntries(restored.entries);
    setExtraPlayers(restored.extraPlayers);
    setWinners([]);
    setLosers([]);
    setStake(1);
    setConflictHint('');
    Taro.showToast({ title: '已切回单机记账', icon: 'none' });
  };

  const handleToggleLedgerDrawer = async () => {
    if (h5) {
      Taro.showToast({ title: '历史云账本需在微信小程序真机查看', icon: 'none' });
      return;
    }
    const nextOpen = !ledgerDrawerOpen;
    setLedgerDrawerOpen(nextOpen);
    if (!nextOpen) return;
    setLedgersLoading(true);
    try {
      const res = await cloudWaterSession<CloudLedgerListPayload>('listLedgers', {
        apiVersion: 2
      });
      if (res.ok && Array.isArray(res.data?.ledgers)) {
        const list: CloudLedgerSummary[] = res.data.ledgers
          .map((item) => ({
            id: String(item?.id || '').trim(),
            title: String(item?.title || '云端水账').trim(),
            participantCount: Number(item?.participantCount || 0),
            recordCount: Number(item?.recordCount || 0),
            updatedAtMs: Number(item?.updatedAtMs || 0),
            legacy: Boolean(item?.legacy)
          }))
          .filter((item) => Boolean(item.id));
        setLedgers(list);
      } else {
        setLedgers([]);
        if (res.error) {
          Taro.showToast({ title: res.error, icon: 'none' });
        }
      }
    } finally {
      setLedgersLoading(false);
    }
  };

  const handleSelectLedger = async (ledgerId: string) => {
    roomEpochRef.current += 1;
    fetchSeqRef.current += 1;
    cloudBaseRef.current = null;
    updatePendingOps(() => []);
    setLedgerDrawerOpen(false);
    setWinners([]);
    setLosers([]);
    setConflictHint('');
    await fetchCloudRoom(ledgerId, false);
  };

  const handleAddWaterPlayer = async () => {
    if (addingPlayerRef.current) return;
    const clean = newPlayerName.trim();
    if (!clean) return;
    if (
      players.some(
        (p) => String(p.name || '').trim().toLowerCase() === clean.toLowerCase()
      )
    ) {
      Taro.showToast({ title: '该球友已在名单中', icon: 'none' });
      return;
    }

    addingPlayerRef.current = true;
    try {
      if (cloudRoomId && !h5) {
        const targetRoomId = cloudRoomId;
        const epoch = roomEpochRef.current;
        localIdSeqRef.current += 1;
        const opNow = Date.now();
        const opId = `op_${opNow}_${localIdSeqRef.current}`;
        const res =
          cloudMode === 'v2'
            ? await cloudWaterSession<CloudWaterPayload>('addParticipants', {
                apiVersion: 2,
                roomId: targetRoomId,
                names: [clean],
                expectedRoomVersion: cloudVersion,
                clientRequestId: opId
              })
            : await cloudWaterSession<CloudWaterPayload>('addParticipants', {
                sessionId: targetRoomId,
                names: [clean],
                expectedVersion: cloudVersion,
                clientRequestId: opId
              });
        if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== targetRoomId) {
          return;
        }
        if (res.ok) {
          setNewPlayerName('');
          const refreshed = await fetchCloudRoom(targetRoomId, true);
          if (!refreshed) {
            const parsed = normalizeCloudRoomPayload(res.data, targetRoomId);
            if (parsed) applyCloudSnapshot(parsed);
          }
          Taro.showToast({ title: `已添加 ${clean}`, icon: 'none' });
          return;
        }

        const tempPlayerId = `wp_${opNow}_${localIdSeqRef.current}`;
        const op: PendingWaterOp = {
          opId,
          kind: 'addPlayer',
          tempPlayerId,
          name: clean
        };
        const nextOps = updatePendingOps((prev) => [...prev, op]);
        if (cloudBaseRef.current) {
          applyCloudSnapshot(cloudBaseRef.current, nextOps);
        } else {
          setCloudPlayers((prev) => [...prev, { id: tempPlayerId, name: clean }]);
        }
        setNewPlayerName('');
        Taro.showToast({ title: '网络波动，已离线暂存球友', icon: 'none' });
        return;
      }

      localIdSeqRef.current += 1;
      setExtraPlayers((prev) => [
        ...prev,
        { id: `wp_${Date.now()}_${localIdSeqRef.current}`, name: clean }
      ]);
      setNewPlayerName('');
    } finally {
      addingPlayerRef.current = false;
    }
  };

  const balanceSummary = useMemo(
    () => computeWaterBalanceSummary(players, entries),
    [players, entries]
  );

  const balances = balanceSummary.rows;

  const settlementPlan = useMemo(
    () => computeWaterSettlementPlan(balances),
    [balances]
  );

  const nameById = useMemo(
    () => new Map(players.map((p) => [p.id, normalizeDisplayName(p.name)])),
    [players]
  );

  const formatEntryPlayerName = useCallback(
    (id: string) => nameById.get(id) || '已移出球友',
    [nameById]
  );

  const togglePick = (id: string, side: 'winner' | 'loser') => {
    const playerName = nameById.get(id) || '该球友';
    if (side === 'winner') {
      if (losers.includes(id)) {
        flashConflictHint(`${playerName}已在负方，不可同时选为胜方`);
        return;
      }
      setConflictHint('');
      setWinners((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id]
      );
    } else {
      if (winners.includes(id)) {
        flashConflictHint(`${playerName}已在胜方，不可同时选为负方`);
        return;
      }
      setConflictHint('');
      setLosers((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id]
      );
    }
  };

  const handleReuseLast = () => {
    const latest = entries[0];
    if (!latest) return;
    const validIds = new Set(players.map((p) => p.id));
    const nextWinners = latest.winners.filter((id) => validIds.has(id)).slice(0, 2);
    const nextLosers = latest.losers
      .filter((id) => validIds.has(id) && !nextWinners.includes(id))
      .slice(0, 2);
    setWinners(nextWinners);
    setLosers(nextLosers);
    setStake(latest.stake);
    setConflictHint('');
    Taro.showToast({ title: '已沿用上局阵容', icon: 'none' });
  };

  const handleSwapSides = () => {
    if (winners.length > 0 || losers.length > 0) {
      const prevWinners = [...winners];
      const prevLosers = [...losers];
      setWinners(prevLosers);
      setLosers(prevWinners);
      setConflictHint('');
      return;
    }
    const latest = entries[0];
    if (!latest) return;
    const validIds = new Set(players.map((p) => p.id));
    const nextWinners = latest.losers.filter((id) => validIds.has(id)).slice(0, 2);
    const nextLosers = latest.winners
      .filter((id) => validIds.has(id) && !nextWinners.includes(id))
      .slice(0, 2);
    setWinners(nextWinners);
    setLosers(nextLosers);
    setStake(latest.stake);
    setConflictHint('');
    Taro.showToast({ title: '已反转上局胜负', icon: 'none' });
  };

  const handleRecord = async () => {
    if (recordingRef.current) return;
    if (winners.length === 0 || losers.length === 0 || winners.length !== losers.length) {
      Taro.showToast({ title: '请各选 1 人或 2 人（1v1 / 2v2）', icon: 'none' });
      return;
    }

    recordingRef.current = true;
    try {
      const pickedWinners = [...winners];
      const pickedLosers = [...losers];

      if (cloudRoomId && !h5) {
        const targetRoomId = cloudRoomId;
        const epoch = roomEpochRef.current;
        localIdSeqRef.current += 1;
        const now = Date.now();
        const opId = `op_${now}_${localIdSeqRef.current}`;
        const pendingTempPlayerIds = new Set(
          pendingOpsRef.current
            .filter((op): op is Extract<PendingWaterOp, { kind: 'addPlayer' }> => op.kind === 'addPlayer')
            .map((op) => op.tempPlayerId)
        );
        const dependsOnPendingPlayer = [...pickedWinners, ...pickedLosers].some((id) =>
          pendingTempPlayerIds.has(id)
        );

        let cloudOk = false;
        if (!dependsOnPendingPlayer) {
          const res =
            cloudMode === 'v2' && cloudRoundId
              ? await cloudWaterSession<CloudWaterPayload>('recordGame', {
                  apiVersion: 2,
                  roomId: targetRoomId,
                  roundId: cloudRoundId,
                  winnerIds: pickedWinners,
                  loserIds: pickedLosers,
                  unitsPerPlayer: stake,
                  clientRequestId: opId
                })
              : await cloudWaterSession<CloudWaterPayload>('recordGame', {
                  sessionId: targetRoomId,
                  winnerIds: pickedWinners,
                  loserIds: pickedLosers,
                  unitsPerPlayer: stake,
                  expectedVersion: cloudVersion,
                  clientRequestId: opId
                });
          if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== targetRoomId) {
            return;
          }
          cloudOk = Boolean(res.ok);
        }

        if (cloudOk) {
          setWinners([]);
          setLosers([]);
          setConflictHint('');
          await fetchCloudRoom(targetRoomId, true);
          Taro.showToast({ title: `已云端记 +${stake} 瓶`, icon: 'success' });
          return;
        }

        const tempEntryId = `w_${now}_${localIdSeqRef.current}`;
        const op: PendingWaterOp = {
          opId,
          kind: 'recordGame',
          tempEntryId,
          winners: pickedWinners,
          losers: pickedLosers,
          stake,
          createdAt: now
        };
        const nextOps = updatePendingOps((prev) => [...prev, op]);
        if (cloudBaseRef.current) {
          applyCloudSnapshot(cloudBaseRef.current, nextOps);
        } else {
          setEntries((prev) => [
            {
              id: tempEntryId,
              winners: pickedWinners,
              losers: pickedLosers,
              stake,
              note: '离线暂存',
              createdAt: now
            },
            ...prev
          ]);
        }
        setWinners([]);
        setLosers([]);
        setConflictHint('');
        Taro.showToast({ title: '网络波动，已离线暂存', icon: 'none' });
        return;
      }

      localIdSeqRef.current += 1;
      setEntries((prev) => [
        {
          id: `w_${Date.now()}_${localIdSeqRef.current}`,
          winners: pickedWinners,
          losers: pickedLosers,
          stake,
          createdAt: Date.now()
        },
        ...prev
      ]);
      setWinners([]);
      setLosers([]);
      setConflictHint('');
      Taro.showToast({ title: `已记 +${stake} 瓶`, icon: 'success' });
    } finally {
      recordingRef.current = false;
    }
  };

  const handleUndo = async () => {
    if (undoingRef.current || entries.length === 0) return;
    undoingRef.current = true;
    try {
      const latest = entries[0];

      if (cloudRoomId && !h5) {
        const targetRoomId = cloudRoomId;
        const epoch = roomEpochRef.current;

        // 若撤销的是尚未同步到云端的离线暂存记录，直接从 pending 队列移除即可
        const pendingRecordMatch = pendingOpsRef.current.find(
          (op) => op.kind === 'recordGame' && op.tempEntryId === latest.id
        );
        if (pendingRecordMatch) {
          const nextOps = updatePendingOps((prev) =>
            prev.filter((op) => op.opId !== pendingRecordMatch.opId)
          );
          if (cloudBaseRef.current) {
            applyCloudSnapshot(cloudBaseRef.current, nextOps);
          } else {
            setEntries((prev) => prev.filter((item) => item.id !== latest.id));
          }
          Taro.showToast({ title: '已撤销离线暂存记录', icon: 'none' });
          return;
        }

        localIdSeqRef.current += 1;
        const opId = `op_${Date.now()}_${localIdSeqRef.current}`;
        const res =
          cloudMode === 'v2' && cloudRoundId
            ? await cloudWaterSession<CloudWaterPayload>('reverseEntry', {
                apiVersion: 2,
                roomId: targetRoomId,
                roundId: cloudRoundId,
                rootEntryId: latest.cloudRootEntryId || latest.id,
                expectedEntryId: latest.id,
                clientRequestId: opId
              })
            : await cloudWaterSession<CloudWaterPayload>('undoLast', {
                sessionId: targetRoomId,
                expectedVersion: cloudVersion,
                clientRequestId: opId
              });
        if (epoch !== roomEpochRef.current || cloudRoomIdRef.current !== targetRoomId) {
          return;
        }
        if (res.ok) {
          await fetchCloudRoom(targetRoomId, true);
          Taro.showToast({ title: '已撤销上一笔', icon: 'none' });
          return;
        }

        const op: PendingWaterOp = {
          opId,
          kind: 'undoEntry',
          entryId: latest.id,
          cloudRootEntryId: latest.cloudRootEntryId
        };
        const nextOps = updatePendingOps((prev) => [...prev, op]);
        if (cloudBaseRef.current) {
          applyCloudSnapshot(cloudBaseRef.current, nextOps);
        } else {
          setEntries((prev) => prev.slice(1));
        }
        Taro.showToast({ title: '网络波动，撤销已离线暂存', icon: 'none' });
        return;
      }

      setEntries((prev) => prev.slice(1));
      Taro.showToast({ title: '已撤销上一笔', icon: 'none' });
    } finally {
      undoingRef.current = false;
    }
  };

  const handleReset = () => {
    if (entries.length === 0) return;
    Taro.showModal({
      title: '确认清空水账',
      content: `确定要清空当前 ${entries.length} 笔打水记录吗？此操作不可撤销。`,
      confirmText: '确认清空',
      confirmColor: COLORS.accent.rose,
      success: (res) => {
        if (res.confirm) {
          setEntries([]);
          Taro.showToast({ title: '已清空当前水账', icon: 'none' });
        }
      }
    });
  };

  const handleCopy = () => {
    const title = cloudRoomId ? cloudTitle || '快速打水' : tournament.name;
    const text = buildWaterSettlementText(
      title,
      '瓶水',
      balances,
      balanceSummary.totalEntryCount,
      {
        validEntryCount: balanceSummary.validEntryCount,
        skippedEntryCount: balanceSummary.skippedEntryCount
      }
    );
    copyTextWithToast(text, '打水结算已复制', 'success');
  };

  const canRecord =
    winners.length > 0 && losers.length > 0 && winners.length === losers.length;
  const canSwap = winners.length > 0 || losers.length > 0 || entries.length > 0;
  const entryCountLabel =
    balanceSummary.skippedEntryCount > 0
      ? `有效 ${balanceSummary.validEntryCount}/${balanceSummary.totalEntryCount} 笔 · ${players.length} 人`
      : `${balanceSummary.validEntryCount} 笔 · ${players.length} 人`;

  const renderPickerGrid = (side: 'winner' | 'loser') => {
    const isWinner = side === 'winner';
    const items = (
      <View className={`grid grid-cols-3 gap-2 pt-0.5 ${players.length > 9 ? 'pr-0.5' : ''}`}>
        {players.map((p) => {
          const active = isWinner ? winners.includes(p.id) : losers.includes(p.id);
          const disabledByOpposite = isWinner ? losers.includes(p.id) : winners.includes(p.id);
          const displayName = normalizeDisplayName(p.name);
          return (
            <View
              key={`${isWinner ? 'w' : 'l'}_${p.id}`}
              onClick={() => togglePick(p.id, side)}
              className={`h-[42px] px-2.5 rounded-full flex items-center justify-center gap-1 transition-all duration-150 tap-pill min-w-0 ${
                active
                  ? isWinner
                    ? 'bg-brand-500 text-white shadow-card'
                    : 'bg-accent-rose text-white shadow-card'
                  : disabledByOpposite
                  ? 'bg-court-soft/60 text-court-muted/60'
                  : 'bg-court-soft border border-black/[0.03] text-court-ink'
              }`}
            >
              {active && (
                <View className='flex-shrink-0 flex items-center justify-center'>
                  {isWinner ? (
                    <Check size={12} color={COLORS.court.surface} strokeWidth={2.6} />
                  ) : (
                    <X size={12} color={COLORS.court.surface} strokeWidth={2.6} />
                  )}
                </View>
              )}
              <Text className='text-[12px] font-bold min-w-0 truncate leading-none'>
                {displayName}
              </Text>
              {disabledByOpposite && (
                <View
                  className={`w-[18px] h-[18px] rounded-full flex items-center justify-center flex-shrink-0 ${
                    isWinner ? 'bg-rose-100' : 'bg-brand-100'
                  }`}
                >
                  <Text
                    className={`text-[11px] font-bold leading-none ${
                      isWinner ? 'text-accent-rose' : 'text-brand-700'
                    }`}
                  >
                    {isWinner ? '负' : '胜'}
                  </Text>
                </View>
              )}
            </View>
          );
        })}
      </View>
    );

    if (players.length > 9) {
      return (
        <ScrollView scrollY enhanced showScrollbar={false} className='h-[168px]'>
          {items}
        </ScrollView>
      );
    }
    return items;
  };

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar title='快速打水' showBack />

      <View className='px-5 pt-3 flex flex-col gap-4'>
        {/* 顶部水账汇总与协作控制卡 */}
        <SurfaceCard variant='hero-dark' className='p-4 flex flex-col gap-3 reveal reveal-1'>
          <View className='flex items-center justify-between gap-2'>
            <View className='flex items-center gap-2.5 min-w-0 flex-1'>
              <View className='w-9 h-9 rounded-[11px] bg-brand-50 border border-brand-200/70 flex items-center justify-center flex-shrink-0'>
                <Droplets size={17} color={COLORS.brand[600]} strokeWidth={1.9} />
              </View>
              <View className='min-w-0 flex-1'>
                <Text className='block text-[15px] font-bold text-court-ink truncate'>
                  {cloudRoomId ? cloudTitle || '云端水账' : '快速水账'}
                </Text>
                <Text className='block text-[12px] text-court-muted tabular-nums mt-0.5 truncate'>
                  {entryCountLabel}
                </Text>
              </View>
            </View>
            <View className='flex items-center gap-1.5 flex-shrink-0'>
              {entries.length > 0 && !cloudRoomId && (
                <PillTag size='sm' tone='muted' onClick={handleReset}>
                  清空
                </PillTag>
              )}
              <PillTag size='sm' tone='brand' onClick={handleCopy}>
                复制结算
              </PillTag>
            </View>
          </View>

          <View className='flex flex-wrap items-center justify-between gap-x-2 gap-y-2'>
            {cloudRoomId && pendingOps.length > 0 ? (
              <View
                onClick={() => {
                  if (!cloudBusy) {
                    void fetchCloudRoom(cloudRoomId, false);
                  }
                }}
                className='h-[28px] px-2.5 rounded-full bg-amber-50 border border-amber-200/80 inline-flex items-center gap-1.5 max-w-full tap-pill'
              >
                <View className='flex-shrink-0 flex items-center justify-center'>
                  <Cloud size={13} color={COLORS.accent.gold} strokeWidth={2} />
                </View>
                <Text className='text-[12px] font-semibold text-accent-gold truncate tabular-nums leading-none'>
                  {cloudBusy
                    ? '同步中…'
                    : `离线暂存 ${pendingOps.length} 项 · 点此重试`}
                </Text>
              </View>
            ) : (
              <View className='flex items-center gap-1.5 min-w-0'>
                <View className='flex-shrink-0 flex items-center justify-center'>
                  <Cloud
                    size={14}
                    color={cloudRoomId ? COLORS.brand[600] : COLORS.court.muted}
                    strokeWidth={1.9}
                  />
                </View>
                <Text
                  className={`text-[12px] font-semibold truncate ${
                    cloudRoomId ? 'text-brand-700' : 'text-court-muted'
                  }`}
                >
                  {cloudRoomId ? '云端协作 · 自动同步' : '单机记账'}
                </Text>
              </View>
            )}

            <View className='flex items-center gap-1.5 flex-wrap ml-auto'>
              {cloudRoomId ? (
                <>
                  <Button
                    openType='share'
                    className='!m-0 !p-0 !w-auto !bg-transparent !border-0 after:!border-0'
                    style={{ background: 'transparent', lineHeight: 'normal', width: 'auto' }}
                  >
                    <View className='inline-flex items-center justify-center gap-1 h-[28px] px-3 rounded-full bg-brand-500 text-white text-[12px] font-semibold'>
                      <View className='flex-shrink-0 flex items-center justify-center'>
                        <Share2 size={11} color={COLORS.court.surface} strokeWidth={2.2} />
                      </View>
                      <Text className='leading-none whitespace-nowrap text-white'>邀球友</Text>
                    </View>
                  </Button>
                  <PillTag size='sm' tone='muted' onClick={handleSwitchToLocal}>
                    切回单机
                  </PillTag>
                </>
              ) : (
                <PillTag
                  size='sm'
                  tone='brand'
                  active
                  onClick={handleEnableCloudCollab}
                >
                  {cloudBusy ? '开启中…' : '开启协作'}
                </PillTag>
              )}

              <PillTag size='sm' tone='muted' onClick={handleToggleLedgerDrawer}>
                <View className='flex-shrink-0 flex items-center justify-center'>
                  <History size={11} color={COLORS.court.muted} strokeWidth={2} />
                </View>
                <Text className='leading-none whitespace-nowrap'>历史账本</Text>
              </PillTag>
            </View>
          </View>
        </SurfaceCard>

        {/* 历史云账本轻量列表抽屉 */}
        {ledgerDrawerOpen && (
          <SurfaceCard className='p-4 flex flex-col gap-2.5'>
            <View className='flex items-center justify-between'>
              <Text className='text-[14px] font-bold text-court-ink'>历史云账本</Text>
              <PillTag
                size='sm'
                tone='muted'
                onClick={() => setLedgerDrawerOpen(false)}
              >
                收起
              </PillTag>
            </View>

            {ledgersLoading ? (
              <View className='py-4 text-center'>
                <Text className='text-[12px] text-court-muted'>正在加载历史账本…</Text>
              </View>
            ) : ledgers.length === 0 ? (
              <View className='py-4 text-center rounded-control bg-court-soft/60'>
                <Text className='text-[12px] text-court-muted'>暂无云端历史账本</Text>
              </View>
            ) : ledgers.length > 4 ? (
              <ScrollView scrollY enhanced showScrollbar={false} className='h-[220px]'>
                <View className='flex flex-col gap-2 pr-0.5'>
                  {ledgers.map((item) => {
                    const active = item.id === cloudRoomId;
                    return (
                      <View
                        key={item.id}
                        onClick={() => handleSelectLedger(item.id)}
                        className={`px-3.5 py-2.5 rounded-control flex items-center justify-between gap-2 active:opacity-80 ${
                          active
                            ? 'bg-brand-50 border border-brand-200/80'
                            : 'bg-court-soft/75'
                        }`}
                      >
                        <View className='min-w-0 flex-1'>
                          <Text className='block text-[13px] font-bold text-court-ink truncate'>
                            {item.title}
                          </Text>
                          <Text className='block text-[12px] text-court-muted tabular-nums mt-0.5'>
                            {item.participantCount} 人 · {item.recordCount} 笔
                            {item.updatedAtMs ? ` · ${formatLedgerTime(item.updatedAtMs)}` : ''}
                          </Text>
                        </View>
                        <Text
                          className={`text-[12px] font-bold whitespace-nowrap flex-shrink-0 ${
                            active ? 'text-brand-700' : 'text-court-muted'
                          }`}
                        >
                          {active ? '当前' : '切换'}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
            ) : (
              <View className='flex flex-col gap-2'>
                {ledgers.map((item) => {
                  const active = item.id === cloudRoomId;
                  return (
                    <View
                      key={item.id}
                      onClick={() => handleSelectLedger(item.id)}
                      className={`px-3.5 py-2.5 rounded-control flex items-center justify-between gap-2 active:opacity-80 ${
                        active
                          ? 'bg-brand-50 border border-brand-200/80'
                          : 'bg-court-soft/75'
                      }`}
                    >
                      <View className='min-w-0 flex-1'>
                        <Text className='block text-[13px] font-bold text-court-ink truncate'>
                          {item.title}
                        </Text>
                        <Text className='block text-[12px] text-court-muted tabular-nums mt-0.5'>
                          {item.participantCount} 人 · {item.recordCount} 笔
                          {item.updatedAtMs ? ` · ${formatLedgerTime(item.updatedAtMs)}` : ''}
                        </Text>
                      </View>
                      <Text
                        className={`text-[12px] font-bold whitespace-nowrap flex-shrink-0 ${
                          active ? 'text-brand-700' : 'text-court-muted'
                        }`}
                      >
                        {active ? '当前' : '切换'}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </SurfaceCard>
        )}

        {/* 首屏核心：快记一局 */}
        <SurfaceCard variant='hero' className='p-5 flex flex-col gap-4 reveal reveal-2'>
          <View className='flex items-center justify-between gap-2'>
            <Text className='text-[16px] font-bold text-court-ink'>快记一局</Text>
            <View className='flex items-center gap-1.5'>
              {[1, 2, 3].map((n) => (
                <PillTag
                  key={n}
                  size='sm'
                  tone='brand'
                  active={stake === n}
                  onClick={() => setStake(n)}
                >
                  {n}瓶
                </PillTag>
              ))}
            </View>
          </View>

          {players.length < 2 ? (
            <View className='py-5 px-4 rounded-control bg-court-soft/70 flex flex-col gap-3 items-center text-center'>
              <Text className='text-[13px] font-bold text-court-ink'>
                再添加 {2 - players.length} 位球友即可开始记水账
              </Text>
              <View className='w-full flex items-center gap-2'>
                <View className='input-shell bg-white flex-1 h-[38px] px-3.5 rounded-full flex items-center'>
                  <Input
                    value={newPlayerName}
                    maxlength={16}
                    cursorSpacing={96}
                    placeholder='输入球友昵称'
                    placeholderStyle={PLACEHOLDER_STYLE}
                    onInput={(e) => setNewPlayerName(e.detail.value)}
                    onConfirm={handleAddWaterPlayer}
                    className='w-full h-full text-[13px] text-court-ink text-left'
                  />
                </View>
                <AppButton size='sm' onClick={handleAddWaterPlayer}>
                  + 加人
                </AppButton>
              </View>
            </View>
          ) : (
            <>
              <View className='flex flex-col gap-2'>
                <View className='flex items-center justify-between'>
                  <Text className='text-[12px] font-bold text-brand-700 tabular-nums'>
                    胜方（+{stake}瓶）
                  </Text>
                  <Text className='text-[12px] font-medium text-court-muted tabular-nums'>
                    已选 {winners.length}/2
                  </Text>
                </View>
                {renderPickerGrid('winner')}
              </View>

              <View className='flex flex-col gap-2'>
                <View className='flex items-center justify-between'>
                  <Text className='text-[12px] font-bold text-accent-rose tabular-nums'>
                    负方（-{stake}瓶）
                  </Text>
                  <Text className='text-[12px] font-medium text-court-muted tabular-nums'>
                    已选 {losers.length}/2
                  </Text>
                </View>
                {renderPickerGrid('loser')}
              </View>

              <View className='flex flex-col gap-2.5 pt-1'>
                <View className='flex items-center gap-2'>
                  <AppButton
                    size='md'
                    variant={canRecord ? 'primary' : 'muted'}
                    primaryCta
                    className='flex-1'
                    onClick={handleRecord}
                  >
                    {`记一笔（±${stake} 瓶）`}
                  </AppButton>
                  {entries.length > 0 && (
                    <AppButton
                      variant='ghost'
                      size='md'
                      className='w-[76px]'
                      onClick={handleUndo}
                    >
                      撤销
                    </AppButton>
                  )}
                </View>

                {(conflictHint || canSwap) && (
                  <View className='flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pt-0.5'>
                    {(conflictHint || canRecord) && (
                      <View className='min-w-0 flex-1 basis-[120px]'>
                        {conflictHint ? (
                          <Text className='text-[12px] text-accent-rose font-semibold block'>
                            {conflictHint}
                          </Text>
                        ) : (
                          <Text className='text-[12px] text-court-muted tabular-nums truncate block'>
                            已就绪：{winners.length}v{losers.length}
                          </Text>
                        )}
                      </View>
                    )}
                    <View className='flex items-center gap-1.5 flex-shrink-0 ml-auto'>
                      {(winners.length > 0 || losers.length > 0) && (
                        <PillTag
                          size='sm'
                          tone='muted'
                          onClick={() => {
                            setWinners([]);
                            setLosers([]);
                            setConflictHint('');
                          }}
                        >
                          重选
                        </PillTag>
                      )}
                      {canSwap && (
                        <PillTag size='sm' tone='blue' onClick={handleSwapSides}>
                          <View className='flex-shrink-0 flex items-center justify-center'>
                            <ArrowLeftRight size={11} color={COLORS.accent.blue} strokeWidth={2.2} />
                          </View>
                          <Text className='leading-none whitespace-nowrap'>胜负互换</Text>
                        </PillTag>
                      )}
                      {entries.length > 0 && (
                        <PillTag size='sm' tone='brand' onClick={handleReuseLast}>
                          沿用上局
                        </PillTag>
                      )}
                    </View>
                  </View>
                )}
              </View>
            </>
          )}
        </SurfaceCard>

        {/* 净额总账榜 + 结清建议 + 临时加人 */}
        <SurfaceCard className='p-4 flex flex-col gap-3.5 reveal reveal-3'>
          <Text className='block text-[15px] font-bold text-court-ink'>净额总账</Text>
          {balances.length > 0 &&
            (balances.length > 8 ? (
              <ScrollView scrollY enhanced showScrollbar={false} className='h-[220px]'>
                <View className='grid grid-cols-2 gap-2 pr-0.5'>
                  {balances.map((row) => (
                    <View
                      key={row.id}
                      className='px-3.5 py-2.5 rounded-control bg-court-soft/80 flex items-center justify-between gap-2 min-w-0'
                    >
                      <Text className='text-[13px] font-semibold text-court-ink min-w-0 truncate'>
                        {normalizeDisplayName(row.name)}
                      </Text>
                      <Text
                        className={`text-[14px] font-bold tabular-nums flex-shrink-0 whitespace-nowrap ${
                          row.netBottles > 0
                            ? 'text-brand-600'
                            : row.netBottles < 0
                            ? 'text-accent-rose'
                            : 'text-court-muted'
                        }`}
                      >
                        {row.netBottles > 0 ? `+${row.netBottles}` : row.netBottles} 瓶
                      </Text>
                    </View>
                  ))}
                </View>
              </ScrollView>
            ) : (
              <View className='grid grid-cols-2 gap-2'>
                {balances.map((row) => (
                  <View
                    key={row.id}
                    className='px-3.5 py-2.5 rounded-control bg-court-soft/80 flex items-center justify-between gap-2 min-w-0'
                  >
                    <Text className='text-[13px] font-semibold text-court-ink min-w-0 truncate'>
                      {normalizeDisplayName(row.name)}
                    </Text>
                    <Text
                      className={`text-[14px] font-bold tabular-nums flex-shrink-0 whitespace-nowrap ${
                        row.netBottles > 0
                          ? 'text-brand-600'
                          : row.netBottles < 0
                          ? 'text-accent-rose'
                          : 'text-court-muted'
                      }`}
                    >
                      {row.netBottles > 0 ? `+${row.netBottles}` : row.netBottles} 瓶
                    </Text>
                  </View>
                ))}
              </View>
            ))}

          {settlementPlan.length > 0 && (
            <View className='flex flex-col gap-2'>
              <Text className='block text-[12px] font-bold text-court-muted'>结清建议</Text>
              <View className='flex flex-col gap-1.5'>
                {settlementPlan.map((item, idx) => (
                  <View
                    key={`${item.from}_${item.to}_${idx}`}
                    className='px-3.5 py-2 rounded-control bg-brand-50/65 border border-brand-200/50 flex items-center justify-between gap-2'
                  >
                    <View className='flex items-center gap-1.5 min-w-0 flex-1'>
                      <Text className='text-[13px] font-semibold text-court-ink truncate min-w-0'>
                        {item.from}
                      </Text>
                      <View className='flex-shrink-0 flex items-center justify-center'>
                        <ArrowRight size={13} color={COLORS.brand[600]} strokeWidth={2.2} />
                      </View>
                      <Text className='text-[13px] font-semibold text-court-ink truncate min-w-0'>
                        {item.to}
                      </Text>
                    </View>
                    <Text className='text-[13px] font-bold text-brand-700 tabular-nums whitespace-nowrap flex-shrink-0'>
                      {item.bottles} 瓶
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          <View className='flex items-center gap-2 pt-1'>
            <View className='input-shell flex-1 h-[38px] px-3.5 rounded-full flex items-center'>
              <Input
                value={newPlayerName}
                maxlength={16}
                cursorSpacing={96}
                placeholder='添加打水球友'
                placeholderStyle={PLACEHOLDER_STYLE}
                onInput={(e) => setNewPlayerName(e.detail.value)}
                onConfirm={handleAddWaterPlayer}
                className='w-full h-full text-[13px] text-court-ink'
              />
            </View>
            <AppButton size='sm' onClick={handleAddWaterPlayer}>
              + 加人
            </AppButton>
          </View>
        </SurfaceCard>

        {/* 流水记录 */}
        {entries.length > 0 && (
          <View className='flex flex-col gap-2.5'>
            <SectionHeader title='最近流水' />
            <SurfaceCard className='overflow-hidden'>
              {entries.slice(0, 8).map((e, idx) => (
                <View
                  key={e.id}
                  className={`px-4 py-3 flex items-center justify-between gap-2 ${
                    idx > 0 ? 'border-t border-court-line/60' : ''
                  }`}
                >
                  <View className='min-w-0 flex-1'>
                    <Text className='block text-[13px] font-bold text-court-ink truncate'>
                      {e.winners.map(formatEntryPlayerName).join(' / ')} 胜{' '}
                      {e.losers.map(formatEntryPlayerName).join(' / ')}
                    </Text>
                    <Text className='block text-[12px] text-court-muted mt-0.5 tabular-nums'>
                      第 {entries.length - idx} 笔{e.note ? ` · ${e.note}` : ''}
                    </Text>
                  </View>
                  <PillTag size='sm' tone='brand'>
                    {`±${e.stake} 瓶`}
                  </PillTag>
                </View>
              ))}
            </SurfaceCard>
          </View>
        )}
      </View>
    </View>
  );
}
