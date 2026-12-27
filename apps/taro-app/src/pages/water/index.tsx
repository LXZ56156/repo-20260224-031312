import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, Text, View } from '@tarojs/components';
import Taro, {
  useDidHide,
  useDidShow,
  useRouter,
  useShareAppMessage,
  useShareTimeline
} from '@tarojs/taro';
import { Cloud, Droplets, History, Share2 } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  AppButton,
  SectionHeader,
  SurfaceCard
} from '@/components/ui';
import {
  buildWaterSettlementText,
  computeWaterBalances,
  type WaterEntry,
  type WaterPlayer
} from '@/core/waterCalc';
import { copyTextWithToast } from '@/platform/clipboard';
import { cloudWaterSession, isH5Preview } from '@/platform/cloud';
import { useActiveTournament } from '@/store/tournamentStore';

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

const POLL_INTERVAL_MS = 8000;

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
    () => tournament.players.map((p) => ({ id: p.id, name: p.name })),
    [tournament.players]
  );

  const storageKey = `badminton_v7_water_${tournament.id}`;
  const loadedKeyRef = useRef(storageKey);
  const seqRef = useRef(0);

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

  useDidShow(() => setIsPageVisible(true));
  useDidHide(() => setIsPageVisible(false));

  useEffect(() => {
    return () => {
      if (conflictTimerRef.current) clearTimeout(conflictTimerRef.current);
    };
  }, []);

  const applyCloudSnapshot = useCallback((snapshot: NormalizedCloudRoom) => {
    setCloudRoomId(snapshot.roomId);
    setCloudMode(snapshot.mode);
    setCloudTitle(snapshot.title);
    setCloudRoundId(snapshot.roundId);
    setCloudVersion(snapshot.version);
    setCloudPlayers(snapshot.players);
    setEntries(snapshot.entries);
  }, []);

  const fetchCloudRoom = useCallback(
    async (roomId: string, silent = false): Promise<boolean> => {
      const cleanId = String(roomId || '').trim();
      if (!cleanId || h5) return false;
      if (!silent) setCloudBusy(true);
      try {
        const v2Res = await cloudWaterSession<CloudWaterPayload>('get', {
          apiVersion: 2,
          roomId: cleanId
        });
        if (v2Res.ok) {
          const parsed = normalizeCloudRoomPayload(v2Res.data, cleanId);
          if (parsed) {
            applyCloudSnapshot(parsed);
            return true;
          }
        }
        const v1Res = await cloudWaterSession<CloudWaterPayload>('get', {
          sessionId: cleanId
        });
        if (v1Res.ok) {
          const parsed = normalizeCloudRoomPayload(v1Res.data, cleanId);
          if (parsed) {
            applyCloudSnapshot(parsed);
            return true;
          }
        }
        if (!silent) {
          Taro.showToast({
            title: v2Res.error || v1Res.error || '云端水账暂不可用，已切换单机模式',
            icon: 'none'
          });
        }
        return false;
      } finally {
        if (!silent) setCloudBusy(false);
      }
    },
    [h5, applyCloudSnapshot]
  );

  // 路由带 roomId / sessionId / id 进入时自动拉取云端房间
  useEffect(() => {
    if (!h5 && initialRouteRoomId) {
      fetchCloudRoom(initialRouteRoomId, false).catch(() => undefined);
    }
  }, [h5, initialRouteRoomId, fetchCloudRoom]);

  // 云端协作 8 秒轻轮询静默同步（页面隐藏/卸载自动清理）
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
    setCloudBusy(true);
    try {
      const ownerName = localPlayers[0]?.name || '我';
      let res = await cloudWaterSession<CloudWaterPayload>('createLedger', {
        apiVersion: 2,
        ownerName
      });
      let snapshot = res.ok ? normalizeCloudRoomPayload(res.data) : null;
      if (!snapshot) {
        res = await cloudWaterSession<CloudWaterPayload>('create', { ownerName });
        snapshot = res.ok ? normalizeCloudRoomPayload(res.data) : null;
      }
      if (!snapshot) {
        Taro.showToast({
          title: res.error || '云端账本创建失败，已保留单机记账',
          icon: 'none'
        });
        return;
      }

      // 将本地已有球友同步补录至云端账本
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
        if (addRes.ok) {
          const updated = normalizeCloudRoomPayload(addRes.data, snapshot.roomId);
          if (updated) snapshot = updated;
        }
      }

      applyCloudSnapshot(snapshot);
      setWinners([]);
      setLosers([]);
      setLedgerDrawerOpen(false);
      Taro.showToast({ title: '已开启云端协作，可转发邀球友', icon: 'success' });
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSwitchToLocal = () => {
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
    setLedgerDrawerOpen(false);
    setWinners([]);
    setLosers([]);
    await fetchCloudRoom(ledgerId, false);
  };

  const handleAddWaterPlayer = async () => {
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

    if (cloudRoomId && !h5) {
      const res =
        cloudMode === 'v2'
          ? await cloudWaterSession<CloudWaterPayload>('addParticipants', {
              apiVersion: 2,
              roomId: cloudRoomId,
              names: [clean],
              expectedRoomVersion: cloudVersion
            })
          : await cloudWaterSession<CloudWaterPayload>('addParticipants', {
              sessionId: cloudRoomId,
              names: [clean],
              expectedVersion: cloudVersion
            });
      if (res.ok) {
        setNewPlayerName('');
        const refreshed = await fetchCloudRoom(cloudRoomId, true);
        if (!refreshed) {
          const parsed = normalizeCloudRoomPayload(res.data, cloudRoomId);
          if (parsed) applyCloudSnapshot(parsed);
        }
        Taro.showToast({ title: `已添加 ${clean}`, icon: 'none' });
        return;
      }
      // 云端不可用时优雅降级写入本地展示，确保零报错
      seqRef.current += 1;
      setCloudPlayers((prev) => [
        ...prev,
        { id: `wp_${Date.now()}_${seqRef.current}`, name: clean }
      ]);
      setNewPlayerName('');
      Taro.showToast({ title: '云端同步失败，已暂存本地', icon: 'none' });
      return;
    }

    seqRef.current += 1;
    setExtraPlayers((prev) => [
      ...prev,
      { id: `wp_${Date.now()}_${seqRef.current}`, name: clean }
    ]);
    setNewPlayerName('');
  };

  const balances = useMemo(
    () => computeWaterBalances(players, entries),
    [players, entries]
  );
  const nameById = useMemo(
    () => new Map(players.map((p) => [p.id, p.name])),
    [players]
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
    Taro.showToast({ title: '已沿用上局阵容', icon: 'none' });
  };

  const handleRecord = async () => {
    if (winners.length === 0 || losers.length === 0 || winners.length !== losers.length) {
      Taro.showToast({ title: '请各选 1 人或 2 人（1v1 / 2v2）', icon: 'none' });
      return;
    }

    const pickedWinners = [...winners];
    const pickedLosers = [...losers];

    if (cloudRoomId && !h5) {
      const res =
        cloudMode === 'v2' && cloudRoundId
          ? await cloudWaterSession<CloudWaterPayload>('recordGame', {
              apiVersion: 2,
              roomId: cloudRoomId,
              roundId: cloudRoundId,
              winnerIds: pickedWinners,
              loserIds: pickedLosers,
              unitsPerPlayer: stake
            })
          : await cloudWaterSession<CloudWaterPayload>('recordGame', {
              sessionId: cloudRoomId,
              winnerIds: pickedWinners,
              loserIds: pickedLosers,
              unitsPerPlayer: stake,
              expectedVersion: cloudVersion
            });
      if (res.ok) {
        setWinners([]);
        setLosers([]);
        await fetchCloudRoom(cloudRoomId, true);
        Taro.showToast({ title: `已云端记 +${stake} 瓶`, icon: 'success' });
        return;
      }
      // 云端失败优雅降级本地记账
      seqRef.current += 1;
      setEntries((prev) => [
        {
          id: `w_${Date.now()}_${seqRef.current}`,
          winners: pickedWinners,
          losers: pickedLosers,
          stake,
          note: '离线暂存',
          createdAt: Date.now()
        },
        ...prev
      ]);
      setWinners([]);
      setLosers([]);
      Taro.showToast({ title: '网络波动，已暂存本地', icon: 'none' });
      return;
    }

    seqRef.current += 1;
    setEntries((prev) => [
      {
        id: `w_${Date.now()}_${seqRef.current}`,
        winners: pickedWinners,
        losers: pickedLosers,
        stake,
        createdAt: Date.now()
      },
      ...prev
    ]);
    setWinners([]);
    setLosers([]);
    Taro.showToast({ title: `已记 +${stake} 瓶`, icon: 'success' });
  };

  const handleUndo = async () => {
    if (entries.length === 0) return;
    const latest = entries[0];

    if (cloudRoomId && !h5) {
      const res =
        cloudMode === 'v2' && cloudRoundId
          ? await cloudWaterSession<CloudWaterPayload>('reverseEntry', {
              apiVersion: 2,
              roomId: cloudRoomId,
              roundId: cloudRoundId,
              rootEntryId: latest.cloudRootEntryId || latest.id,
              expectedEntryId: latest.id
            })
          : await cloudWaterSession<CloudWaterPayload>('undoLast', {
              sessionId: cloudRoomId,
              expectedVersion: cloudVersion
            });
      if (res.ok) {
        await fetchCloudRoom(cloudRoomId, true);
        Taro.showToast({ title: '已撤销上一笔', icon: 'none' });
        return;
      }
      // 降级本地撤销
      setEntries((prev) => prev.slice(1));
      Taro.showToast({ title: '云端撤销失败，已本地移除', icon: 'none' });
      return;
    }

    setEntries((prev) => prev.slice(1));
    Taro.showToast({ title: '已撤销上一笔', icon: 'none' });
  };

  const handleReset = () => {
    if (entries.length === 0) return;
    Taro.showModal({
      title: '确认清空水账',
      content: `确定要清空当前 ${entries.length} 笔打水记录吗？此操作不可撤销。`,
      confirmText: '确认清空',
      confirmColor: '#FF3B30',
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
    const text = buildWaterSettlementText(title, '瓶水', balances, entries.length);
    copyTextWithToast(text, '打水结算已复制', 'success');
  };

  const canRecord =
    winners.length > 0 && losers.length > 0 && winners.length === losers.length;

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar title='快速打水' showBack />

      <View className='px-5 pt-3 flex flex-col gap-4'>
        {/* 顶部水账汇总与云端协作状态条 */}
        <SurfaceCard variant='hero-dark' className='px-4 py-3.5 flex flex-col gap-3 reveal reveal-1'>
          <View className='flex items-center justify-between gap-2'>
            <View className='flex items-center gap-2.5 min-w-0 flex-1'>
              <View className='w-8 h-8 rounded-[10px] bg-brand-50 border border-brand-200/70 flex items-center justify-center flex-shrink-0'>
                <Droplets size={16} color='#059669' strokeWidth={1.9} />
              </View>
              <Text className='text-[14px] font-bold text-court-ink tabular-nums truncate'>
                {cloudRoomId ? cloudTitle || '云端水账' : '水账'} · {entries.length} 笔
              </Text>
            </View>
            <View className='flex items-center gap-2 flex-shrink-0'>
              {entries.length > 0 && !cloudRoomId && (
                <Text
                  onClick={handleReset}
                  className='px-3 py-1 rounded-full bg-court-soft text-court-muted text-[12px] font-semibold whitespace-nowrap active:opacity-70'
                >
                  清空
                </Text>
              )}
              <Text
                onClick={handleCopy}
                className='px-3.5 py-1.5 rounded-full bg-brand-50 border border-brand-200/70 text-brand-700 text-[12px] font-bold whitespace-nowrap active:opacity-75'
              >
                复制结算
              </Text>
            </View>
          </View>

          {/* 轻量协作状态条：单机记账 / 云端协作 + 历史账本 */}
          <View className='pt-2.5 border-t border-court-line/60 flex items-center justify-between gap-2'>
            <View className='flex items-center gap-1.5 min-w-0'>
              <Cloud
                size={14}
                color={cloudRoomId ? '#059669' : '#64748B'}
                strokeWidth={1.9}
              />
              <Text
                className={`text-[12px] font-semibold truncate ${
                  cloudRoomId ? 'text-brand-700' : 'text-court-muted'
                }`}
              >
                {cloudRoomId ? '云端协作 · 自动同步' : '单机记账'}
              </Text>
            </View>

            <View className='flex items-center gap-1.5 flex-shrink-0'>
              {cloudRoomId ? (
                <>
                  <Button
                    openType='share'
                    className='!m-0 !px-2.5 !py-1 !rounded-full !bg-brand-500 !text-white !text-[11px] !font-bold !border-0 flex items-center gap-1 whitespace-nowrap after:!border-0'
                  >
                    <Share2 size={11} color='#FFFFFF' strokeWidth={2.2} />
                    <Text className='text-[11px] font-bold text-white'>邀球友</Text>
                  </Button>
                  <Text
                    onClick={handleSwitchToLocal}
                    className='px-2.5 py-1 rounded-full bg-court-soft text-court-muted text-[11px] font-semibold whitespace-nowrap active:opacity-75'
                  >
                    切回单机
                  </Text>
                </>
              ) : (
                <Text
                  onClick={handleEnableCloudCollab}
                  className='px-2.5 py-1 rounded-full bg-brand-500 text-white text-[11px] font-bold whitespace-nowrap active:opacity-80'
                >
                  {cloudBusy ? '开启中…' : '开启协作'}
                </Text>
              )}

              <View
                onClick={handleToggleLedgerDrawer}
                className='px-2.5 py-1 rounded-full bg-court-soft flex items-center gap-1 active:opacity-75'
              >
                <History size={11} color='#475569' strokeWidth={2} />
                <Text className='text-[11px] font-semibold text-court-muted whitespace-nowrap'>
                  历史账本
                </Text>
              </View>
            </View>
          </View>
        </SurfaceCard>

        {/* 历史云账本轻量列表抽屉 */}
        {ledgerDrawerOpen && (
          <SurfaceCard className='p-4 flex flex-col gap-2.5'>
            <View className='flex items-center justify-between'>
              <Text className='text-[14px] font-bold text-court-ink'>历史云账本</Text>
              <Text
                onClick={() => setLedgerDrawerOpen(false)}
                className='text-[12px] font-semibold text-court-muted active:opacity-70'
              >
                收起
              </Text>
            </View>

            {ledgersLoading ? (
              <View className='py-4 text-center'>
                <Text className='text-[12px] text-court-muted'>正在加载历史账本…</Text>
              </View>
            ) : ledgers.length === 0 ? (
              <View className='py-4 text-center rounded-control bg-court-soft/60'>
                <Text className='text-[12px] text-court-muted'>暂无云端历史账本</Text>
              </View>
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
                        <Text className='block text-[11px] text-court-muted tabular-nums mt-0.5'>
                          {item.participantCount} 人 · {item.recordCount} 笔
                          {item.updatedAtMs ? ` · ${formatLedgerTime(item.updatedAtMs)}` : ''}
                        </Text>
                      </View>
                      <Text
                        className={`text-[11px] font-bold whitespace-nowrap flex-shrink-0 ${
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
                <Text
                  key={n}
                  onClick={() => setStake(n)}
                  className={`px-3 py-1 rounded-full text-[12px] font-bold tabular-nums whitespace-nowrap transition-all duration-150 active:scale-95 ${
                    stake === n
                      ? 'bg-brand-500 text-white shadow-card'
                      : 'bg-court-soft text-court-muted'
                  }`}
                >
                  {n}瓶
                </Text>
              ))}
            </View>
          </View>

          {players.length < 2 ? (
            <View className='py-5 px-4 rounded-control bg-court-soft/70 flex flex-col gap-3 items-center text-center'>
              <Text className='text-[13px] font-bold text-court-ink'>
                再添加 {2 - players.length} 位球友即可开始记水账
              </Text>
              <View className='w-full flex items-center gap-2'>
                <Input
                  value={newPlayerName}
                  maxlength={16}
                  cursorSpacing={96}
                  placeholder='输入球友昵称'
                  onInput={(e) => setNewPlayerName(e.detail.value)}
                  onConfirm={handleAddWaterPlayer}
                  className='flex-1 h-[38px] px-3.5 rounded-full bg-white text-[13px] text-court-ink text-left'
                />
                <View
                  onClick={handleAddWaterPlayer}
                  className='px-3.5 h-[38px] rounded-full bg-brand-500 text-white text-[12px] font-semibold flex items-center justify-center whitespace-nowrap active:opacity-80 flex-shrink-0'
                >
                  <Text>+ 加人</Text>
                </View>
              </View>
            </View>
          ) : (
            <>
              <View className='flex flex-col gap-2'>
                <View className='flex items-center justify-between'>
                  <Text className='text-[12px] font-bold text-brand-700 tabular-nums'>
                    胜方（+{stake}瓶）
                  </Text>
                  <Text className='text-[11px] font-medium text-court-muted tabular-nums'>
                    已选 {winners.length}/2
                  </Text>
                </View>
                <View className='grid grid-cols-3 gap-2 pt-0.5'>
                  {players.map((p) => {
                    const active = winners.includes(p.id);
                    const disabledByOpposite = losers.includes(p.id);
                    return (
                      <View
                        key={`w_${p.id}`}
                        onClick={() => togglePick(p.id, 'winner')}
                        className={`relative px-2 py-2.5 rounded-full overflow-hidden flex items-center justify-center transition-all duration-150 active:scale-95 ${
                          active
                            ? 'bg-brand-500 text-white shadow-card'
                            : disabledByOpposite
                            ? 'bg-court-soft/60 text-court-muted/55'
                            : 'bg-court-soft border border-black/[0.03] text-court-ink'
                        }`}
                      >
                        <Text className='text-[12px] font-bold truncate max-w-full'>
                          {active ? `✓ ${p.name}` : p.name}
                        </Text>
                        {disabledByOpposite && (
                          <View className='absolute top-0 right-0 w-4 h-4 rounded-full bg-rose-50 text-accent-rose shadow-card flex items-center justify-center'>
                            <Text className='text-[9px] font-bold'>负</Text>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              </View>

              <View className='flex flex-col gap-2'>
                <View className='flex items-center justify-between'>
                  <Text className='text-[12px] font-bold text-accent-rose tabular-nums'>
                    负方（-{stake}瓶）
                  </Text>
                  <Text className='text-[11px] font-medium text-court-muted tabular-nums'>
                    已选 {losers.length}/2
                  </Text>
                </View>
                <View className='grid grid-cols-3 gap-2 pt-0.5'>
                  {players.map((p) => {
                    const active = losers.includes(p.id);
                    const disabledByOpposite = winners.includes(p.id);
                    return (
                      <View
                        key={`l_${p.id}`}
                        onClick={() => togglePick(p.id, 'loser')}
                        className={`relative px-2 py-2.5 rounded-full overflow-hidden flex items-center justify-center transition-all duration-150 active:scale-95 ${
                          active
                            ? 'bg-accent-rose text-white shadow-card'
                            : disabledByOpposite
                            ? 'bg-court-soft/60 text-court-muted/55'
                            : 'bg-court-soft border border-black/[0.03] text-court-ink'
                        }`}
                      >
                        <Text className='text-[12px] font-bold truncate max-w-full'>
                          {active ? `✕ ${p.name}` : p.name}
                        </Text>
                        {disabledByOpposite && (
                          <View className='absolute top-0 right-0 w-4 h-4 rounded-full bg-brand-50 text-brand-700 shadow-card flex items-center justify-center'>
                            <Text className='text-[9px] font-bold'>胜</Text>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              </View>

              <View className='flex flex-col gap-2 pt-1'>
                <View className='flex items-center gap-2'>
                  <AppButton
                    size='md'
                    variant={canRecord ? 'primary' : 'muted'}
                    primaryCta
                    className='flex-1'
                    onClick={handleRecord}
                  >
                    <Text className='tabular-nums'>记一笔（±{stake} 瓶）</Text>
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

                {(conflictHint || entries.length > 0 || winners.length > 0 || losers.length > 0) && (
                  <View className='flex items-center justify-between pt-0.5 gap-2'>
                    <View className='min-w-0 flex-1'>
                      {conflictHint ? (
                        <Text className='text-[11px] text-accent-rose font-semibold truncate block'>
                          {conflictHint}
                        </Text>
                      ) : canRecord ? (
                        <Text className='text-[11px] text-court-muted tabular-nums truncate block'>
                          已就绪：{winners.length}v{losers.length}
                        </Text>
                      ) : null}
                    </View>
                    <View className='flex items-center gap-1.5 flex-shrink-0'>
                      {(winners.length > 0 || losers.length > 0) && (
                        <Text
                          onClick={() => {
                            setWinners([]);
                            setLosers([]);
                            setConflictHint('');
                          }}
                          className='px-2.5 py-1 rounded-full bg-court-soft text-court-muted text-[11px] font-semibold whitespace-nowrap tap-pill'
                        >
                          重选
                        </Text>
                      )}
                      {entries.length > 0 && (
                        <Text
                          onClick={handleReuseLast}
                          className='px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 text-[11px] font-semibold whitespace-nowrap tap-pill'
                        >
                          沿用上局
                        </Text>
                      )}
                    </View>
                  </View>
                )}
              </View>
            </>
          )}
        </SurfaceCard>

        {/* 净额总账榜 + 临时加人 */}
        <SurfaceCard className='p-4 flex flex-col gap-3 reveal reveal-3'>
          <Text className='block text-[15px] font-bold text-court-ink'>净额总账</Text>
          {balances.length > 0 && (
            <View className='grid grid-cols-2 gap-2'>
              {balances.map((row) => (
                <View
                  key={row.id}
                  className='px-3.5 py-2.5 rounded-control bg-court-soft/80 flex items-center justify-between gap-2'
                >
                  <Text className='text-[13px] font-semibold text-court-ink truncate'>{row.name}</Text>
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
          )}

          <View className='flex items-center gap-2 pt-1'>
            <Input
              value={newPlayerName}
              maxlength={16}
              cursorSpacing={96}
              placeholder='添加打水球友'
              onInput={(e) => setNewPlayerName(e.detail.value)}
              onConfirm={handleAddWaterPlayer}
              className='flex-1 h-[38px] px-3.5 rounded-full bg-court-soft text-[13px] text-court-ink'
            />
            <View
              onClick={handleAddWaterPlayer}
              className='px-3.5 h-[38px] rounded-full bg-brand-500 text-white text-[12px] font-semibold flex items-center justify-center whitespace-nowrap active:opacity-80 flex-shrink-0'
            >
              <Text>+ 加人</Text>
            </View>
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
                      {e.winners.map((id) => nameById.get(id) || id).join(' / ')} 胜{' '}
                      {e.losers.map((id) => nameById.get(id) || id).join(' / ')}
                    </Text>
                    <Text className='block text-[11px] text-court-muted mt-0.5 tabular-nums'>
                      第 {entries.length - idx} 笔{e.note ? ` · ${e.note}` : ''}
                    </Text>
                  </View>
                  <Text className='px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[12px] font-bold flex-shrink-0 tabular-nums whitespace-nowrap'>
                    ±{e.stake} 瓶
                  </Text>
                </View>
              ))}
            </SurfaceCard>
          </View>
        )}
      </View>
    </View>
  );
}
