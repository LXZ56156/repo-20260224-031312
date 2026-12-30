import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input, Textarea } from '@tarojs/components';
import Taro, {
  useDidHide,
  useDidShow,
  useRouter,
  useShareAppMessage,
  useShareTimeline,
  useUnload
} from '@tarojs/taro';
import { ArrowLeftRight, RefreshCw, X } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { GenderBadge } from '@/components/GenderBadge';
import { SyncStatusBadge } from '@/components/SyncStatusBadge';
import {
  AppButton,
  PillTag,
  PlayerAvatar,
  SectionHeader,
  SkeletonCard,
  StickyActionBar,
  SurfaceCard,
  ToggleSwitch
} from '@/components/ui';
import {
  cycleGender,
  parseRosterText,
  SAMPLE_WECHAT_RELAY,
  summarizeGender,
  type ParsedRosterEntry,
  type PlayerGender
} from '@/core/rosterImport';
import { evaluateLobbyReadiness, type RosterPlayer } from '@/core/rotation';
import { extractShareTournamentId } from '@/core/routeFallback';
import { buildTournamentSharePayload } from '@/core/shareDefaults';
import { buildInviteMessage } from '@/core/shareInvite';
import { copyTextWithToast } from '@/platform/clipboard';
import {
  cloudAddPlayers,
  cloudCreateTournament,
  cloudDeleteTournament,
  cloudGenerateShareCode,
  cloudManagePairTeams,
  cloudRemovePlayer,
  cloudResolveAvatarUrls,
  cloudSetPlayerSquad,
  cloudStartTournament,
  cloudUpdateSettings,
  fetchTournamentDetail,
  isH5Preview
} from '@/platform/cloud';
import { tournamentStore, useActiveTournament } from '@/store/tournamentStore';

type PlayerWithAvatar = RosterPlayer & { avatar?: string; avatarUrl?: string };

const COURT_OPTIONS = [1, 2, 3, 4] as const;
const POINT_OPTIONS: Array<11 | 15 | 21> = [11, 15, 21];
const ROUND_OPTIONS = [3, 4, 5, 6] as const;
const BATCH_DELIMITER_RE = /[,，、\r\n]/;
const SQUAD_SYNC_BATCH_SIZE = 4;

function normalizePairSignature(playerIds: string[]): string {
  return playerIds
    .map((id) => String(id || '').trim())
    .filter(Boolean)
    .sort()
    .join('|');
}

function mergePlayersPreservingLocalOrder(
  localPlayers: RosterPlayer[],
  cloudPlayers: RosterPlayer[]
): RosterPlayer[] {
  const cloudById = new Map(cloudPlayers.map((p) => [p.id, p]));
  const ordered: RosterPlayer[] = [];
  const seen = new Set<string>();
  for (const localPlayer of localPlayers) {
    const matched = cloudById.get(localPlayer.id);
    if (matched && !seen.has(matched.id)) {
      ordered.push(matched);
      seen.add(matched.id);
    }
  }
  for (const cloudPlayer of cloudPlayers) {
    if (!seen.has(cloudPlayer.id)) {
      ordered.push(cloudPlayer);
      seen.add(cloudPlayer.id);
    }
  }
  return ordered;
}

function calcCloudMaxMatches(playerCount: number, mode: string): number {
  const n = Math.max(0, Math.floor(playerCount));
  if (n < 4) return 1;
  if (mode === 'fixed_pair_rr') {
    const teams = Math.floor(n / 2);
    return Math.max(1, Math.floor((teams * (teams - 1)) / 2));
  }
  const comb4 = (n * (n - 1) * (n - 2) * (n - 3)) / 24;
  return Math.max(1, Math.floor(comb4 * 3));
}

function getRawPlayerAvatar(player: PlayerWithAvatar): string {
  return String(player.avatarUrl || player.avatar || '').trim();
}

function confirmModal(options: {
  title: string;
  content: string;
  confirmText?: string;
  confirmColor?: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    Taro.showModal({
      title: options.title,
      content: options.content,
      confirmText: options.confirmText || '确认',
      confirmColor: options.confirmColor,
      success: (res) => resolve(Boolean(res.confirm)),
      fail: () => resolve(false)
    });
  });
}

export default function LobbyPage() {
  const router = useRouter();
  const tournament = useActiveTournament();
  const players = tournament.players as PlayerWithAvatar[];
  const h5 = isH5Preview();
  const isDraft = tournament.status === 'draft';
  const isLocalOnlyDraft = !h5 && isDraft && !tournament.cloudId;

  const [importOpen, setImportOpen] = useState(
    h5 ? tournament.mode === 'multi_rotate' : players.length < 4
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editName, setEditName] = useState(tournament.name);
  const [editCourts, setEditCourts] = useState<number>(Math.max(1, Math.min(4, tournament.courtCount)));
  const [editPoints, setEditPoints] = useState<11 | 15 | 21>(tournament.pointsPerGame);
  const [editRounds, setEditRounds] = useState<number>(Math.max(3, Math.min(6, tournament.roundsCount || 4)));
  const [editPreferMixed, setEditPreferMixed] = useState<boolean>(tournament.preferMixedDoubles);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingDraft, setUploadingDraft] = useState(false);
  const [deletingDraft, setDeletingDraft] = useState(false);

  const [rawText, setRawText] = useState('');
  const [genderOverrides, setGenderOverrides] = useState<Record<string, PlayerGender>>({});
  const [quickName, setQuickName] = useState('');
  const [quickGender, setQuickGender] = useState<'male' | 'female'>('male');
  const [swapIndex, setSwapIndex] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);
  const [avatarUrlMap, setAvatarUrlMap] = useState<Record<string, string>>({});

  const syncingPlayersRef = useRef<Promise<void>>(Promise.resolve());
  const syncInFlightCountRef = useRef(0);
  const pairOrderDirtyRef = useRef(false);
  const syncedSquadMapRef = useRef<Record<string, 'A' | 'B'>>({});
  const initialLoadedRef = useRef(false);
  const didShowSkippedFirstRef = useRef(false);
  const routeFetchingRef = useRef(false);
  const importingRef = useRef(false);
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const storageWarnedRef = useRef(false);

  const routeTargetId = useMemo(
    () => extractShareTournamentId(router.params as Record<string, unknown>),
    [router.params]
  );

  const isRouteMismatch = Boolean(
    !h5 &&
      routeTargetId &&
      tournament.id !== routeTargetId &&
      tournament.cloudId !== routeTargetId
  );
  const [routeLoading, setRouteLoading] = useState<boolean>(isRouteMismatch);
  const [routeError, setRouteError] = useState<string>('');

  const notifyIfStorageFull = useCallback(() => {
    const err = tournamentStore.getLastStorageError();
    if (err && !storageWarnedRef.current) {
      storageWarnedRef.current = true;
      Taro.showToast({ title: '本地存储空间不足，请清理缓存', icon: 'none' });
    } else if (!err) {
      storageWarnedRef.current = false;
    }
  }, []);

  const enqueuePlayerSync = useCallback((fn: () => Promise<void>) => {
    syncInFlightCountRef.current += 1;
    const task = syncingPlayersRef.current
      .catch(() => undefined)
      .then(fn)
      .finally(() => {
        syncInFlightCountRef.current = Math.max(0, syncInFlightCountRef.current - 1);
      });
    syncingPlayersRef.current = task;
    return task;
  }, []);

  useEffect(() => {
    pairOrderDirtyRef.current = false;
    syncedSquadMapRef.current = {};
  }, [tournament.id, tournament.cloudId]);

  useEffect(() => {
    const current = tournamentStore.getState();
    setEditName(current.name);
    setEditCourts(Math.max(1, Math.min(4, current.courtCount)));
    setEditPoints(current.pointsPerGame);
    setEditRounds(Math.max(3, Math.min(6, current.roundsCount || 4)));
    setEditPreferMixed(current.preferMixedDoubles);
    setSettingsOpen(false);
    setImportOpen(
      current.status === 'draft' &&
        (h5 ? current.mode === 'multi_rotate' : current.players.length < 4)
    );
    setRawText('');
    setGenderOverrides({});
    setQuickName('');
    setSwapIndex(null);
  }, [tournament.id, h5]);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current !== null) {
        clearTimeout(deleteTimerRef.current);
        deleteTimerRef.current = null;
      }
    };
  }, []);

  useDidHide(() => {
    tournamentStore.flushPersist();
  });

  useUnload(() => {
    tournamentStore.flushPersist();
  });

  const syncSquadsInBatches = async (
    cloudId: string,
    targetPlayers: RosterPlayer[]
  ): Promise<{ ok: boolean; error?: string }> => {
    const diffList = targetPlayers
      .filter((p) => !p.id.startsWith('p_'))
      .map((p) => ({
        playerId: p.id,
        squad: (p.squad === 'B' ? 'B' : 'A') as 'A' | 'B'
      }))
      .filter((item) => syncedSquadMapRef.current[item.playerId] !== item.squad);

    if (diffList.length === 0) {
      return { ok: true };
    }

    for (let i = 0; i < diffList.length; i += SQUAD_SYNC_BATCH_SIZE) {
      const batch = diffList.slice(i, i + SQUAD_SYNC_BATCH_SIZE);
      const results = await Promise.all(
        batch.map((item) =>
          cloudSetPlayerSquad({
            tournamentId: cloudId,
            playerId: item.playerId,
            squad: item.squad
          })
        )
      );
      let firstError = '';
      results.forEach((res, idx) => {
        if (res.ok) {
          syncedSquadMapRef.current[batch[idx].playerId] = batch[idx].squad;
        } else if (!firstError) {
          firstError = res.error || '分队同步失败，请重试';
        }
      });
      if (firstError) {
        return { ok: false, error: firstError };
      }
    }

    return { ok: true };
  };

  const loadRouteTournament = useCallback(async () => {
    if (h5 || !routeTargetId) {
      setRouteLoading(false);
      setRouteError('');
      initialLoadedRef.current = true;
      return;
    }
    const snap = tournamentStore.getState();
    if (snap.id === routeTargetId || snap.cloudId === routeTargetId) {
      setRouteLoading(false);
      setRouteError('');
      initialLoadedRef.current = true;
      return;
    }
    if (routeFetchingRef.current) return;
    routeFetchingRef.current = true;
    setRouteLoading(true);
    setRouteError('');
    try {
      const detail = await fetchTournamentDetail(routeTargetId);
      if (detail) {
        tournamentStore.hydrateFromCloudDoc(detail);
        setRouteError('');
      } else {
        setRouteError('未找到该球局，可能已取消或网络连接异常');
      }
    } catch {
      setRouteError('加载球局失败，请检查网络后重试');
    } finally {
      routeFetchingRef.current = false;
      initialLoadedRef.current = true;
      setRouteLoading(false);
    }
  }, [h5, routeTargetId]);

  useEffect(() => {
    void loadRouteTournament();
  }, [loadRouteTournament]);

  useDidShow(() => {
    if (!didShowSkippedFirstRef.current) {
      didShowSkippedFirstRef.current = true;
      return;
    }
    if (!initialLoadedRef.current) return;
    if (h5 || startingRef.current || routeFetchingRef.current || syncInFlightCountRef.current > 0) {
      return;
    }
    const cloudId = tournamentStore.getState().cloudId || routeTargetId;
    if (!cloudId) return;
    void syncingPlayersRef.current
      .catch(() => undefined)
      .then(async () => {
        if (startingRef.current || syncInFlightCountRef.current > 0) return;
        const latestCloudId = tournamentStore.getState().cloudId || routeTargetId;
        if (!latestCloudId) return;
        const detail = await fetchTournamentDetail(latestCloudId);
        if (detail && syncInFlightCountRef.current === 0) {
          const currentSnap = tournamentStore.getState();
          if (
            pairOrderDirtyRef.current &&
            detail.status === 'draft' &&
            currentSnap.mode === 'fixed_pair_rr'
          ) {
            tournamentStore.hydrateFromCloudDoc({
              ...detail,
              players: mergePlayersPreservingLocalOrder(currentSnap.players, detail.players)
            });
          } else {
            tournamentStore.hydrateFromCloudDoc(detail);
          }
        }
      });
  });

  useEffect(() => {
    const rawAvatars = players.map(getRawPlayerAvatar).filter(Boolean);
    if (rawAvatars.length === 0) return;
    let cancelled = false;
    void cloudResolveAvatarUrls(rawAvatars).then((resolved) => {
      if (!cancelled && Object.keys(resolved).length > 0) {
        setAvatarUrlMap((prev) => ({ ...prev, ...resolved }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [players]);

  useEffect(() => {
    if (swapIndex !== null && (swapIndex >= players.length || tournament.mode !== 'fixed_pair_rr' || !isDraft)) {
      setSwapIndex(null);
    }
  }, [swapIndex, players.length, tournament.mode, isDraft]);

  const parsedEntries: ParsedRosterEntry[] = useMemo(() => {
    const existing = players.map((p) => p.name);
    return parseRosterText(rawText, existing).map((entry) => ({
      ...entry,
      gender: genderOverrides[entry.id] ?? entry.gender
    }));
  }, [rawText, players, genderOverrides]);

  const validEntries = useMemo(
    () => parsedEntries.filter((e) => !e.duplicate),
    [parsedEntries]
  );

  const rosterSummary = useMemo(() => summarizeGender(players), [players]);
  const previewSummary = useMemo(() => summarizeGender(validEntries), [validEntries]);

  const readiness = useMemo(
    () =>
      evaluateLobbyReadiness(
        players.length,
        tournament.courtCount,
        tournament.roundsCount,
        tournament.mode,
        tournament.players
      ),
    [players.length, tournament.courtCount, tournament.roundsCount, tournament.mode, tournament.players]
  );

  const squadCounts = useMemo(() => {
    let a = 0;
    let b = 0;
    for (const p of players) {
      if ((p.squad ?? 'A') === 'A') a += 1;
      else b += 1;
    }
    return { a, b };
  }, [players]);

  const handleToggleSettings = () => {
    if (!isDraft) return;
    if (!settingsOpen) {
      setEditName(tournament.name);
      setEditCourts(Math.max(1, Math.min(4, tournament.courtCount)));
      setEditPoints(tournament.pointsPerGame);
      setEditRounds(Math.max(3, Math.min(6, tournament.roundsCount || 4)));
      setEditPreferMixed(tournament.preferMixedDoubles);
    }
    setSettingsOpen((v) => !v);
  };

  const handleSaveSettings = async () => {
    if (!isDraft || savingSettings) return;
    const cleanName = editName.trim() || tournament.name;
    tournamentStore.updateDraftSettings({
      name: cleanName,
      courtCount: editCourts,
      pointsPerGame: editPoints,
      roundsCount: editRounds,
      preferMixedDoubles: editPreferMixed
    });
    notifyIfStorageFull();

    const cloudId = tournamentStore.getState().cloudId;
    if (!h5 && cloudId) {
      setSavingSettings(true);
      tournamentStore.setSyncState('syncing', '同步设置中...');
      try {
        const res = await cloudUpdateSettings({
          tournamentId: cloudId,
          name: cleanName,
          courts: editCourts,
          pointsPerGame: editPoints
        });
        if (res.ok) {
          tournamentStore.setSyncState('synced', '设置已同步');
          setSettingsOpen(false);
          Taro.showToast({ title: '球局设置已更新', icon: 'success' });
        } else {
          tournamentStore.setSyncState('error', res.error || '设置同步失败·已存本地');
          Taro.showToast({ title: res.error || '云端保存失败，请重试', icon: 'none' });
        }
      } finally {
        setSavingSettings(false);
      }
      return;
    }

    setSettingsOpen(false);
    Taro.showToast({ title: '球局设置已更新', icon: 'success' });
  };

  const handleDeleteTournament = async () => {
    if (!isDraft || deletingDraft) return;
    const confirmed = await confirmModal({
      title: '取消并删除球局',
      content: `确认取消「${tournament.name}」吗？删除后将无法恢复。`,
      confirmText: '确认取消',
      confirmColor: '#FF3B30'
    });
    if (!confirmed) return;

    const targetId = tournament.cloudId || tournament.id;
    if (!h5 && tournament.cloudId) {
      setDeletingDraft(true);
      Taro.showLoading({ title: '取消球局中...', mask: true });
      try {
        const res = await cloudDeleteTournament({ tournamentId: tournament.cloudId });
        if (!res.ok) {
          Taro.showToast({ title: res.error || '取消球局失败，请稍后重试', icon: 'none' });
          return;
        }
      } finally {
        Taro.hideLoading();
        setDeletingDraft(false);
      }
    }

    tournamentStore.removeTournamentFromLocalCache(targetId);
    Taro.showToast({ title: '已取消球局', icon: 'success' });
    if (deleteTimerRef.current !== null) {
      clearTimeout(deleteTimerRef.current);
    }
    deleteTimerRef.current = setTimeout(() => {
      deleteTimerRef.current = null;
      Taro.reLaunch({ url: '/pages/home/index' });
    }, 350);
  };

  const handleUploadLocalDraft = async () => {
    if (h5 || uploadingDraft || tournament.cloudId) return;
    const snap = tournamentStore.getState();
    setUploadingDraft(true);
    Taro.showLoading({ title: '上传云端中...', mask: true });
    try {
      tournamentStore.setSyncState('syncing', '上传云端中...');
      const createRes = await cloudCreateTournament({
        name: snap.name || `${snap.modeLabel} · ${snap.courtCount}片场地`,
        mode: snap.mode,
        courts: snap.courtCount,
        pointsPerGame: snap.pointsPerGame
      });
      const newCloudId = String(createRes.data?.tournamentId || '').trim();
      if (!createRes.ok || !newCloudId) {
        tournamentStore.setSyncState('error', createRes.error || '上传失败·已存本地');
        Taro.showToast({ title: createRes.error || '上传云端失败，请稍后重试', icon: 'none' });
        return;
      }

      tournamentStore.setSyncState('syncing', '同步球友中...', newCloudId);
      if (snap.players.length > 0) {
        const addRes = await cloudAddPlayers({
          tournamentId: newCloudId,
          players: snap.players.map((p) => ({ name: p.name, gender: p.gender }))
        });
        if (!addRes.ok) {
          tournamentStore.setSyncState('error', addRes.error || '名单同步失败', newCloudId);
          Taro.showToast({ title: addRes.error || '球局已创建，但名单同步失败', icon: 'none' });
          return;
        }
      }

      const detail = await fetchTournamentDetail(newCloudId);
      if (detail) {
        tournamentStore.hydrateFromCloudDoc({
          ...detail,
          courtCount: snap.courtCount,
          pointsPerGame: snap.pointsPerGame,
          roundsCount: snap.roundsCount,
          preferMixedDoubles: snap.preferMixedDoubles
        });
      }
      tournamentStore.setSyncState('synced', '已上传云端', newCloudId);
      Taro.showToast({ title: '已上传云端，可邀请球友加入', icon: 'success' });
    } finally {
      Taro.hideLoading();
      setUploadingDraft(false);
    }
  };

  const handleTogglePreviewGender = (entry: ParsedRosterEntry) => {
    setGenderOverrides((prev) => ({
      ...prev,
      [entry.id]: cycleGender(entry.gender)
    }));
  };

  const handleBatchUnknown = (target: 'male' | 'female') => {
    setGenderOverrides((prev) => {
      const next = { ...prev };
      for (const e of validEntries) {
        if (e.gender === 'unknown') {
          next[e.id] = target;
        }
      }
      return next;
    });
  };

  const syncAddedPlayersToCloud = (
    payloadPlayers: Array<{ name: string; gender: PlayerGender }>
  ) => {
    const cloudId = tournamentStore.getState().cloudId;
    if (!cloudId || payloadPlayers.length === 0) return;
    tournamentStore.setSyncState('syncing', '同步名单中...');
    enqueuePlayerSync(async () => {
      const res = await cloudAddPlayers({ tournamentId: cloudId, players: payloadPlayers });
      if (res.offlineFallback) {
        tournamentStore.setSyncState('local', 'H5 本地预览');
      } else if (res.ok) {
        // 回拉云端文档以对齐云端生成的真实 guest_* playerId，确保后续删人/分队/开赛生效
        const refreshed = await fetchTournamentDetail(cloudId);
        if (refreshed) {
          const currentSnap = tournamentStore.getState();
          const mergedPlayers =
            pairOrderDirtyRef.current &&
            refreshed.status === 'draft' &&
            currentSnap.mode === 'fixed_pair_rr'
              ? mergePlayersPreservingLocalOrder(currentSnap.players, refreshed.players)
              : refreshed.players;
          tournamentStore.hydrateFromCloudDoc({
            ...refreshed,
            players: mergedPlayers,
            courtCount: currentSnap.courtCount,
            pointsPerGame: currentSnap.pointsPerGame,
            roundsCount: currentSnap.roundsCount,
            preferMixedDoubles: currentSnap.preferMixedDoubles
          });
        }
        tournamentStore.setSyncState('synced', '名单已同步');
      } else {
        tournamentStore.setSyncState('error', res.error || '名单同步失败·已存本地');
      }
    });
  };

  const handleQuickAddPlayer = () => {
    if (!isDraft) return;
    const clean = quickName.trim();
    if (!clean) {
      Taro.showToast({ title: '请输入球友昵称', icon: 'none' });
      return;
    }
    if (BATCH_DELIMITER_RE.test(clean)) {
      const normalized = clean.replace(/[,，、]+/g, '\n');
      const existingNames = players.map((p) => p.name);
      const parsed = parseRosterText(normalized, existingNames).filter((e) => !e.duplicate);
      if (parsed.length === 0) {
        Taro.showToast({ title: '球友均已在名单中', icon: 'none' });
        return;
      }
      const payload = parsed.map((e) => ({ name: e.name, gender: e.gender }));
      const added = tournamentStore.appendPlayers(payload);
      notifyIfStorageFull();
      if (added === 0) {
        Taro.showToast({ title: '球友均已在名单中', icon: 'none' });
        return;
      }
      setQuickName('');
      Taro.showToast({ title: `已批量添加 ${added} 人`, icon: 'success' });
      syncAddedPlayersToCloud(payload);
      return;
    }

    const payload = [{ name: clean, gender: quickGender }];
    const added = tournamentStore.appendPlayers(payload);
    notifyIfStorageFull();
    if (added === 0) {
      Taro.showToast({ title: '该球友已在名单中', icon: 'none' });
      return;
    }
    setQuickName('');
    Taro.showToast({ title: `已添加 ${clean}`, icon: 'success' });
    syncAddedPlayersToCloud(payload);
  };

  const handleConfirmImport = () => {
    if (!isDraft || importingRef.current) return;
    if (validEntries.length === 0) {
      Taro.showToast({ title: '没有可导入的新球友', icon: 'none' });
      return;
    }
    importingRef.current = true;
    try {
      const payloadPlayers = validEntries.map((e) => ({ name: e.name, gender: e.gender }));
      const added = tournamentStore.appendPlayers(payloadPlayers);
      notifyIfStorageFull();
      setRawText('');
      setGenderOverrides({});
      setImportOpen(false);
      if (added === 0) {
        Taro.showToast({ title: '球友均已在名单中', icon: 'none' });
        return;
      }
      Taro.showToast({ title: `已导入 ${added} 人`, icon: 'success' });
      syncAddedPlayersToCloud(payloadPlayers);
    } finally {
      importingRef.current = false;
    }
  };

  const handleCopyInvite = () => {
    if (!h5 && !tournament.cloudId) {
      Taro.showToast({ title: '请先同步云端后再生成邀请口令', icon: 'none' });
      return;
    }
    const shareId = tournament.cloudId || tournament.id;
    const msg = buildInviteMessage({
      tournamentId: shareId,
      name: tournament.name,
      modeLabel: tournament.modeLabel,
      pointsPerGame: tournament.pointsPerGame,
      playerCount: players.length,
      courtCount: tournament.courtCount
    });
    if (tournament.cloudId) {
      void cloudGenerateShareCode(tournament.cloudId);
    }
    copyTextWithToast(msg, '邀请口令已复制，发微信群即可入局');
  };

  const handleAutoBalanceSquads = () => {
    if (!isDraft) return;
    tournamentStore.autoBalanceSquads();
    notifyIfStorageFull();
    const snap = tournamentStore.getState();
    const cloudId = snap.cloudId;
    if (h5 || !cloudId) {
      Taro.showToast({ title: '已重新均衡红蓝队', icon: 'none' });
      return;
    }
    tournamentStore.setSyncState('syncing', '同步分队中...');
    enqueuePlayerSync(async () => {
      const latest = tournamentStore.getState();
      const res = await syncSquadsInBatches(cloudId, latest.players);
      if (res.ok) {
        tournamentStore.setSyncState('synced', '分队已同步');
        Taro.showToast({ title: '红蓝队已均衡同步', icon: 'none' });
      } else {
        tournamentStore.setSyncState('error', '分队同步失败·已存本地');
        Taro.showToast({ title: res.error || '部分分队同步失败，请稍后重试', icon: 'none' });
      }
    });
  };

  const handleStartMatch = async () => {
    if (startingRef.current || starting) return;
    startingRef.current = true;
    let snap = tournamentStore.getState();
    try {
      if (tournament.status === 'finished') {
        startingRef.current = false;
        Taro.navigateTo({ url: `/pages/history-detail/index?id=${encodeURIComponent(tournament.id)}` });
        return;
      }
      if (tournament.status === 'running' && tournament.matches.length > 0) {
        startingRef.current = false;
        Taro.redirectTo({ url: `/pages/match/index?id=${encodeURIComponent(tournament.id)}` });
        return;
      }

      // 先等待在途的名单/分队同步完成，避免携带临时 p_* ID 开赛
      await syncingPlayersRef.current.catch(() => undefined);
      snap = tournamentStore.getState();

    if (snap.players.length < 4) {
      startingRef.current = false;
      Taro.showToast({ title: '至少需要 4 人才能开赛', icon: 'none' });
      return;
    }

    if (snap.mode === 'squad_doubles') {
      const aCount = snap.players.filter((p) => (p.squad ?? 'A') === 'A').length;
      const bCount = snap.players.filter((p) => p.squad === 'B').length;
      if (aCount < 2 || bCount < 2) {
        startingRef.current = false;
        Taro.showToast({ title: '红队与蓝队每队至少需要 2 人', icon: 'none' });
        return;
      }
    }

      if (snap.mode === 'fixed_pair_rr' && snap.players.length % 2 === 1) {
        const proceed = await confirmModal({
          title: '奇数人数提示',
          content: '最后 1 位将轮空，是否继续开赛？',
          confirmText: '继续开赛'
        });
        if (!proceed) {
          startingRef.current = false;
          return;
        }
      }
    } catch (err) {
      startingRef.current = false;
      throw err;
    }

    const cloudId = snap.cloudId;
    if (!h5 && cloudId) {
      setStarting(true);
      Taro.showLoading({ title: '云端生成排阵中...', mask: true });
      let errorToast = '';
      let targetMatchUrl = '';
      try {
        tournamentStore.setSyncState('syncing', '同步开赛中...');

        // 0. 若仍有未对齐云端的临时 p_* 球友，先补传一次并回拉云端真实 ID
        const tempPlayers = snap.players.filter((p) => p.id.startsWith('p_'));
        if (tempPlayers.length > 0) {
          const retryAddRes = await cloudAddPlayers({
            tournamentId: cloudId,
            players: tempPlayers.map((p) => ({ name: p.name, gender: p.gender }))
          });
          if (!retryAddRes.ok) {
            tournamentStore.setSyncState('error', retryAddRes.error || '名单同步失败');
            errorToast = retryAddRes.error || '球友名单尚未同步至云端，请检查网络后重试';
          } else {
            const aligned = await fetchTournamentDetail(cloudId);
            if (aligned) {
              const mergedPlayers =
                pairOrderDirtyRef.current &&
                aligned.status === 'draft' &&
                snap.mode === 'fixed_pair_rr'
                  ? mergePlayersPreservingLocalOrder(snap.players, aligned.players)
                  : aligned.players;
              tournamentStore.hydrateFromCloudDoc({
                ...aligned,
                players: mergedPlayers,
                courtCount: snap.courtCount,
                pointsPerGame: snap.pointsPerGame,
                roundsCount: snap.roundsCount,
                preferMixedDoubles: snap.preferMixedDoubles
              });
              snap = tournamentStore.getState();
            }
          }
        }

        if (!errorToast && snap.players.some((p) => p.id.startsWith('p_'))) {
          tournamentStore.setSyncState('error', '名单同步未完成');
          errorToast = '球友名单同步未完成，请稍后重试';
        }

        // 1. 若为小队对抗，按每批 4 条差量并发同步红蓝分队，避免撞并发上限
        if (!errorToast && snap.mode === 'squad_doubles') {
          const squadBatchRes = await syncSquadsInBatches(cloudId, snap.players);
          if (!squadBatchRes.ok) {
            tournamentStore.setSyncState('error', squadBatchRes.error || '分队同步失败');
            errorToast = squadBatchRes.error || '红蓝分队同步失败，请重试';
          }
        }

        // 2. 若为固搭循环：用户手工换位/轮换过则按当前本地顺序精确重建云端固定搭档，否则 auto_generate
        if (!errorToast && snap.mode === 'fixed_pair_rr') {
          if (pairOrderDirtyRef.current) {
            const desiredPairs: Array<[string, string]> = [];
            for (let i = 0; i + 1 < snap.players.length; i += 2) {
              desiredPairs.push([snap.players[i].id, snap.players[i + 1].id]);
            }
            const desiredSigs = new Set(desiredPairs.map((pair) => normalizePairSignature(pair)));
            const inspectRes = await cloudManagePairTeams({
              tournamentId: cloudId,
              action: 'reorder',
              teamOrder: []
            });
            if (!inspectRes.ok) {
              tournamentStore.setSyncState('error', inspectRes.error || '搭档编组失败');
              errorToast = inspectRes.error || '固定搭档读取失败，请重试';
            } else {
              const existingTeams = Array.isArray(inspectRes.data?.pairTeams)
                ? inspectRes.data.pairTeams
                : [];
              const keptSigs = new Set<string>();
              for (const team of existingTeams) {
                const sig = normalizePairSignature(team.playerIds || []);
                if (desiredSigs.has(sig)) {
                  keptSigs.add(sig);
                } else if (team.id) {
                  const delRes = await cloudManagePairTeams({
                    tournamentId: cloudId,
                    action: 'delete',
                    teamId: team.id
                  });
                  if (!delRes.ok) {
                    tournamentStore.setSyncState('error', delRes.error || '搭档清理失败');
                    errorToast = delRes.error || '旧固定搭档清理失败，请重试';
                    break;
                  }
                }
              }

              if (!errorToast) {
                for (let idx = 0; idx < desiredPairs.length; idx += 1) {
                  const pair = desiredPairs[idx];
                  const sig = normalizePairSignature(pair);
                  if (keptSigs.has(sig)) continue;
                  const createRes = await cloudManagePairTeams({
                    tournamentId: cloudId,
                    action: 'create',
                    playerIds: pair,
                    name: `第${idx + 1}队`
                  });
                  if (!createRes.ok) {
                    tournamentStore.setSyncState('error', createRes.error || '搭档编组失败');
                    errorToast = createRes.error || '固定搭档编组失败，请检查名单后重试';
                    break;
                  }
                }
              }

              if (!errorToast) {
                pairOrderDirtyRef.current = false;
              }
            }
          } else {
            const pairRes = await cloudManagePairTeams({
              tournamentId: cloudId,
              action: 'auto_generate'
            });
            if (!pairRes.ok) {
              tournamentStore.setSyncState('error', pairRes.error || '搭档编组失败');
              errorToast = pairRes.error || '固定搭档编组失败，请检查名单后重试';
            }
          }
        }

        // 3. 按云端最大场次上限裁剪 totalMatches，防止 4 人局报超出上限导致 SETTINGS_REQUIRED
        if (!errorToast) {
          const maxAllowed = calcCloudMaxMatches(snap.players.length, snap.mode);
          const requestedTotal = Math.max(1, snap.roundsCount * snap.courtCount);
          const safeTotalMatches = Math.min(requestedTotal, maxAllowed);

          const settingsRes = await cloudUpdateSettings({
            tournamentId: cloudId,
            courts: snap.courtCount,
            pointsPerGame: snap.pointsPerGame,
            totalMatches: safeTotalMatches
          });
          if (!settingsRes.ok) {
            tournamentStore.setSyncState('error', settingsRes.error || '参数同步失败');
            errorToast = settingsRes.error || '赛事参数同步失败，请重试';
          } else {
            const cloudRes = await cloudStartTournament({ tournamentId: cloudId });
            if (cloudRes.ok) {
              const refreshed = await fetchTournamentDetail(cloudId);
              if (refreshed && refreshed.matches.length > 0) {
                tournamentStore.hydrateFromCloudDoc(refreshed);
                targetMatchUrl = `/pages/match/index?id=${encodeURIComponent(cloudId)}`;
              } else {
                // 不盲生成本地不一致赛程，提示重试拉取
                tournamentStore.setSyncState('error', '赛程拉取失败，请重试');
                errorToast = '云端已开赛，但赛程拉取失败，请稍后重试';
              }
            } else {
              tournamentStore.setSyncState('error', cloudRes.error || '开赛同步失败');
              errorToast = cloudRes.error || '云端开赛失败，请检查名单人数';
            }
          }
        }
      } finally {
        Taro.hideLoading();
        startingRef.current = false;
        setStarting(false);
      }

      if (errorToast) {
        Taro.showToast({ title: errorToast, icon: 'none' });
        return;
      }
      if (targetMatchUrl) {
        Taro.redirectTo({ url: targetMatchUrl });
      }
      return;
    }

    const res = tournamentStore.startTournament();
    startingRef.current = false;
    if (!res.ok) {
      Taro.showToast({ title: res.error || '无法开赛', icon: 'none' });
      return;
    }
    Taro.redirectTo({ url: '/pages/match/index' });
  };

  const isSquadMode = tournament.mode === 'squad_doubles';
  const isFixedPairMode = tournament.mode === 'fixed_pair_rr';
  const pairCount = Math.floor(players.length / 2);

  const handleSwapFixedPair = (idx: number) => {
    if (!isFixedPairMode || !isDraft) return;
    if (swapIndex === null) {
      setSwapIndex(idx);
      return;
    }
    if (swapIndex === idx) {
      setSwapIndex(null);
      return;
    }
    tournamentStore.swapPlayerPositions(swapIndex, idx);
    notifyIfStorageFull();
    pairOrderDirtyRef.current = true;
    setSwapIndex(null);
    Taro.showToast({ title: '已互换搭档位置', icon: 'none' });
  };

  const handleRotatePairOrder = () => {
    if (!isFixedPairMode || !isDraft) return;
    setSwapIndex(null);
    pairOrderDirtyRef.current = true;
    tournamentStore.rotatePairOrder();
    notifyIfStorageFull();
  };

  const handleRemovePlayer = (playerId: string) => {
    if (!isDraft) return;
    setSwapIndex(null);
    const snapBefore = tournamentStore.getState();
    const targetPlayer = snapBefore.players.find((p) => p.id === playerId);
    const targetName = targetPlayer?.name.trim() || '';
    tournamentStore.removePlayer(playerId);
    notifyIfStorageFull();
    const cloudId = snapBefore.cloudId;
    if (cloudId) {
      enqueuePlayerSync(async () => {
        const latest = tournamentStore.getState();
        const latestCloudId = latest.cloudId;
        if (!latestCloudId) return;
        const matched =
          latest.players.find((p) => p.id === playerId) ||
          (targetName ? latest.players.find((p) => p.name.trim() === targetName) : undefined);
        const resolvedId = matched?.id || (!playerId.startsWith('p_') ? playerId : '');
        if (matched) {
          tournamentStore.removePlayer(matched.id);
        }
        if (!resolvedId || resolvedId.startsWith('p_')) return;
        tournamentStore.setSyncState('syncing', '同步移除球友...');
        const res = await cloudRemovePlayer({ tournamentId: latestCloudId, playerId: resolvedId });
        if (res.offlineFallback) {
          tournamentStore.setSyncState('local', 'H5 本地预览');
        } else if (res.ok) {
          delete syncedSquadMapRef.current[resolvedId];
          tournamentStore.setSyncState('synced', '名单已同步');
        } else {
          tournamentStore.setSyncState('error', '移除同步失败·已存本地');
        }
      });
    }
  };

  const handleTogglePlayerGender = (playerId: string, currentGender: PlayerGender) => {
    if (!isDraft) return;
    const nextGender = cycleGender(currentGender);
    const snapBefore = tournamentStore.getState();
    const targetPlayer = snapBefore.players.find((p) => p.id === playerId);
    const targetName = targetPlayer?.name.trim() || '';
    tournamentStore.togglePlayerGender(playerId);
    notifyIfStorageFull();
    const cloudId = snapBefore.cloudId;
    if (!h5 && cloudId) {
      enqueuePlayerSync(async () => {
        const latest = tournamentStore.getState();
        const latestCloudId = latest.cloudId;
        if (!latestCloudId) return;
        const matched =
          latest.players.find((p) => p.id === playerId) ||
          (targetName ? latest.players.find((p) => p.name.trim() === targetName) : undefined);
        const resolvedId = matched?.id || (!playerId.startsWith('p_') ? playerId : '');
        if (matched && matched.gender !== nextGender) {
          let cur: PlayerGender = matched.gender;
          for (let i = 0; i < 2 && cur !== nextGender; i += 1) {
            tournamentStore.togglePlayerGender(matched.id);
            cur = cycleGender(cur);
          }
        }
        if (!resolvedId || resolvedId.startsWith('p_')) return;
        await cloudUpdateSettings({
          tournamentId: latestCloudId,
          playerGenderPatch: { [resolvedId]: nextGender }
        });
      });
    }
  };

  const handleTogglePlayerSquad = (playerId: string, nextSquad: 'A' | 'B') => {
    if (!isDraft) return;
    const snapBefore = tournamentStore.getState();
    const targetPlayer = snapBefore.players.find((p) => p.id === playerId);
    const targetName = targetPlayer?.name.trim() || '';
    tournamentStore.togglePlayerSquad(playerId);
    notifyIfStorageFull();
    const cloudId = snapBefore.cloudId;
    if (cloudId) {
      enqueuePlayerSync(async () => {
        const latest = tournamentStore.getState();
        const latestCloudId = latest.cloudId;
        if (!latestCloudId) return;
        const matched =
          latest.players.find((p) => p.id === playerId) ||
          (targetName ? latest.players.find((p) => p.name.trim() === targetName) : undefined);
        const resolvedId = matched?.id || (!playerId.startsWith('p_') ? playerId : '');
        if (matched && (matched.squad ?? 'A') !== nextSquad) {
          tournamentStore.togglePlayerSquad(matched.id);
        }
        if (!resolvedId || resolvedId.startsWith('p_')) return;
        tournamentStore.setSyncState('syncing', '同步分队中...');
        const res = await cloudSetPlayerSquad({
          tournamentId: latestCloudId,
          playerId: resolvedId,
          squad: nextSquad
        });
        if (res.offlineFallback) {
          tournamentStore.setSyncState('local', 'H5 本地预览');
        } else if (res.ok) {
          syncedSquadMapRef.current[resolvedId] = nextSquad;
          tournamentStore.setSyncState('synced', '分队已同步');
        } else {
          tournamentStore.setSyncState('error', '分队同步失败·已存本地');
        }
      });
    }
  };

  useShareAppMessage(() => {
    const payload = buildTournamentSharePayload({
      cloudId: tournament.cloudId,
      title: tournament.name,
      status: tournament.status,
      playerCount: players.length
    });
    return {
      title: payload.title,
      path: payload.path
    };
  });

  useShareTimeline(() => {
    const payload = buildTournamentSharePayload({
      cloudId: tournament.cloudId,
      title: tournament.name,
      status: tournament.status,
      playerCount: players.length
    });
    return {
      title: payload.title,
      query: payload.timelineQuery
    };
  });

  if (isRouteMismatch || routeLoading) {
    return (
      <View className='min-h-screen bg-court-bg pb-24 overflow-x-hidden'>
        <SafeNavBar title='赛事大厅' showBack />
        <View className='px-5 pt-4 flex flex-col gap-3'>
          {routeError && !routeLoading ? (
            <SurfaceCard variant='hero-dark' className='p-6 flex flex-col items-center text-center gap-4'>
              <View className='w-14 h-14 rounded-[18px] bg-brand-50 border border-brand-200/70 flex items-center justify-center'>
                <RefreshCw size={24} color='#059669' strokeWidth={1.9} />
              </View>
              <View className='flex flex-col gap-1.5'>
                <Text className='block text-[18px] font-bold text-court-ink'>加载球局失败</Text>
                <Text className='block text-[13px] text-court-muted'>{routeError}</Text>
              </View>
              <View className='w-full flex flex-col gap-2.5 pt-1'>
                <AppButton
                  variant='primary'
                  block
                  size='lg'
                  primaryCta
                  onClick={() => void loadRouteTournament()}
                >
                  重试
                </AppButton>
                <AppButton
                  variant='secondary'
                  block
                  size='md'
                  onClick={() => Taro.reLaunch({ url: '/pages/home/index' })}
                >
                  返回首页
                </AppButton>
              </View>
            </SurfaceCard>
          ) : (
            <>
              <SkeletonCard variant='hero' />
              <SkeletonCard variant='list' />
              <SkeletonCard variant='list' />
            </>
          )}
        </View>
      </View>
    );
  }

  return (
    <View className='min-h-screen bg-court-bg pb-40 overflow-x-hidden'>
      <SafeNavBar title='赛事大厅' showBack />

      <View className='px-5 pt-3 flex flex-col gap-4'>
        {isLocalOnlyDraft && (
          <SurfaceCard className='px-3.5 py-2.5 flex items-center justify-between gap-2 border border-amber-200/70 bg-amber-50/70'>
            <View className='flex-1 min-w-0'>
              <Text className='text-[12px] font-semibold text-amber-800'>
                本地草稿 · 未上传
              </Text>
            </View>
            <PillTag
              active
              tone='brand'
              size='sm'
              onClick={handleUploadLocalDraft}
            >
              {uploadingDraft ? '上传中...' : '上传云端'}
            </PillTag>
          </SurfaceCard>
        )}

        {/* 浅色瓷釉玉光赛事概览卡 */}
        <SurfaceCard variant='hero-dark' className='p-5 flex flex-col gap-3.5'>
          <View className='flex flex-col gap-2'>
            <View className='flex items-start justify-between gap-2'>
              <View className='min-w-0 flex-1'>
                <Text
                  className={`block text-[20px] font-extrabold text-court-ink tracking-tight leading-snug ${
                    /^[【（]/.test(tournament.name) ? '-indent-[0.35em]' : ''
                  }`}
                >
                  {tournament.name}
                </Text>
              </View>
              <View className='flex flex-col items-end gap-1.5 flex-shrink-0'>
                <PillTag
                  size='sm'
                  tone={
                    tournament.status === 'running'
                      ? 'brand'
                      : tournament.status === 'finished'
                      ? 'muted'
                      : 'amber'
                  }
                >
                  {tournament.status === 'running' ? '进行中' : tournament.status === 'finished' ? '已完赛' : '待开赛'}
                </PillTag>
                <SyncStatusBadge status={tournament.syncStatus} message={tournament.syncMessage} />
              </View>
            </View>
            <View className='flex flex-wrap items-center gap-y-0.5 text-[12px] text-court-muted tabular-nums'>
              <Text className='whitespace-nowrap'>{tournament.modeLabel}</Text>
              <Text className='whitespace-nowrap'>{` · ${tournament.pointsPerGame}分制`}</Text>
              <Text className='whitespace-nowrap'>{` · ${tournament.courtCount}片场地`}</Text>
              <Text className='whitespace-nowrap'>{` · ${tournament.roundsCount}轮`}</Text>
            </View>
          </View>

          <View className='pt-3.5 border-t border-court-line/70 flex flex-wrap items-center justify-between gap-y-2'>
            <View className='flex items-center gap-2.5 text-[12px] tabular-nums'>
              <Text className='font-extrabold text-court-ink'>已报名 {rosterSummary.total} 人</Text>
              <View className='inline-flex items-center gap-1'>
                <View className='w-1.5 h-1.5 rounded-full bg-accent-blue' />
                <Text className='text-accent-blue font-bold'>男 {rosterSummary.male}</Text>
              </View>
              <View className='inline-flex items-center gap-1'>
                <View className='w-1.5 h-1.5 rounded-full bg-accent-rose' />
                <Text className='text-accent-rose font-bold'>女 {rosterSummary.female}</Text>
              </View>
              {rosterSummary.unknown > 0 && (
                <Text className='text-accent-gold font-bold'>待定 {rosterSummary.unknown}</Text>
              )}
            </View>
            <View className='flex items-center gap-1.5 flex-shrink-0'>
              {isDraft && (
                <PillTag
                  size='sm'
                  tone={settingsOpen ? 'brand' : 'muted'}
                  active={settingsOpen}
                  onClick={handleToggleSettings}
                >
                  {settingsOpen ? '收起设置' : '修改设置'}
                </PillTag>
              )}
              <PillTag size='sm' tone='brand' onClick={handleCopyInvite}>
                邀请口令
              </PillTag>
              {isDraft && (
                <PillTag
                  size='sm'
                  tone={importOpen ? 'brand' : 'default'}
                  active={importOpen}
                  onClick={() => setImportOpen((v) => !v)}
                >
                  {importOpen ? '收起导入' : '+ 批量导入'}
                </PillTag>
              )}
            </View>
          </View>

          {isDraft && settingsOpen && (
            <View className='pt-3.5 border-t border-court-line/70 flex flex-col gap-3 sheet-up'>
              <View className='flex flex-col gap-1.5'>
                <Text className='text-[11px] font-bold text-court-muted'>球局名称</Text>
                <View className='input-shell px-3 h-[40px] flex items-center'>
                  <Input
                    value={editName}
                    maxlength={32}
                    cursorSpacing={96}
                    placeholderStyle='color:#9CA3AF;font-weight:400;'
                    onInput={(e) => setEditName(e.detail.value)}
                    placeholder='输入球局名称'
                    className='w-full h-full text-[13px] font-semibold text-court-ink'
                  />
                </View>
              </View>

              <View className='grid grid-cols-2 gap-3'>
                <View className='flex flex-col gap-1.5'>
                  <Text className='text-[11px] font-bold text-court-muted'>场地数</Text>
                  <View className='grid grid-cols-4 gap-1.5'>
                    {COURT_OPTIONS.map((num) => (
                      <View
                        key={num}
                        onClick={() => setEditCourts(num)}
                        className={`h-[32px] rounded-full flex items-center justify-center text-[12px] font-bold tabular-nums active:scale-95 transition-transform ${
                          editCourts === num
                            ? 'bg-brand-500 text-white'
                            : 'bg-court-soft text-court-body'
                        }`}
                      >
                        <Text className='leading-none'>{num}</Text>
                      </View>
                    ))}
                  </View>
                </View>

                <View className='flex flex-col gap-1.5'>
                  <Text className='text-[11px] font-bold text-court-muted'>分制</Text>
                  <View className='grid grid-cols-3 gap-1.5'>
                    {POINT_OPTIONS.map((pts) => (
                      <View
                        key={pts}
                        onClick={() => setEditPoints(pts)}
                        className={`h-[32px] rounded-full flex items-center justify-center text-[12px] font-bold tabular-nums active:scale-95 transition-transform ${
                          editPoints === pts
                            ? 'bg-brand-500 text-white'
                            : 'bg-court-soft text-court-body'
                        }`}
                      >
                        <Text className='leading-none'>{pts}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>

              <View className='grid grid-cols-2 gap-3 items-end'>
                <View className='flex flex-col gap-1.5'>
                  <Text className='text-[11px] font-bold text-court-muted'>轮数</Text>
                  <View className='grid grid-cols-4 gap-1.5'>
                    {ROUND_OPTIONS.map((r) => (
                      <View
                        key={r}
                        onClick={() => setEditRounds(r)}
                        className={`h-[32px] rounded-full flex items-center justify-center text-[12px] font-bold tabular-nums active:scale-95 transition-transform ${
                          editRounds === r
                            ? 'bg-brand-500 text-white'
                            : 'bg-court-soft text-court-body'
                        }`}
                      >
                        <Text className='leading-none'>{r}</Text>
                      </View>
                    ))}
                  </View>
                </View>

                <View className='h-[32px] flex items-center justify-between gap-2 px-1'>
                  <Text className='text-[12px] font-bold text-court-ink'>混双均衡</Text>
                  <ToggleSwitch checked={editPreferMixed} onChange={setEditPreferMixed} />
                </View>
              </View>

              <View className='flex items-center gap-2 pt-0.5'>
                <AppButton
                  variant='danger'
                  size='sm'
                  loading={deletingDraft}
                  onClick={handleDeleteTournament}
                >
                  取消球局
                </AppButton>
                <AppButton
                  variant='primary'
                  size='sm'
                  className='flex-1'
                  loading={savingSettings}
                  onClick={handleSaveSettings}
                >
                  保存设置
                </AppButton>
              </View>
            </View>
          )}
        </SurfaceCard>

        {isSquadMode && (
          <SurfaceCard className='p-3.5 flex items-center justify-between gap-2'>
            <View className='flex items-center gap-2 min-w-0 tabular-nums'>
              <PillTag size='sm' tone='rose'>红队 {squadCounts.a} 人</PillTag>
              <Text className='text-[12px] font-extrabold text-court-muted'>VS</Text>
              <PillTag size='sm' tone='blue'>蓝队 {squadCounts.b} 人</PillTag>
            </View>
            {isDraft && (
              <PillTag size='sm' tone='muted' onClick={handleAutoBalanceSquads}>
                一键均衡
              </PillTag>
            )}
          </SurfaceCard>
        )}

        {isFixedPairMode && (
          <SurfaceCard className='p-3.5 flex items-center justify-between gap-2'>
            <View className='flex items-center gap-2 min-w-0'>
              <Text className='text-[13px] font-bold text-court-ink tabular-nums whitespace-nowrap'>
                已编成 {pairCount} 组固定搭档
              </Text>
              {players.length % 2 === 1 && (
                <PillTag size='sm' tone='amber'>1人待配对</PillTag>
              )}
            </View>
            {isDraft && (
              <PillTag size='sm' tone='amber' onClick={handleRotatePairOrder}>
                轮换搭档
              </PillTag>
            )}
          </SurfaceCard>
        )}

        {/* 群主批量导入 */}
        {isDraft && importOpen && (
          <SurfaceCard className='p-4 flex flex-col gap-3 sheet-up'>
            <View className='flex items-center justify-between gap-2'>
              <Text className='text-[15px] font-bold text-court-ink'>粘贴接龙导入</Text>
              <PillTag
                size='sm'
                tone='brand'
                onClick={() => {
                  setRawText(SAMPLE_WECHAT_RELAY);
                  setGenderOverrides({});
                }}
              >
                填示例
              </PillTag>
            </View>

            <View className='input-shell p-3'>
              <Textarea
                value={rawText}
                disableDefaultPadding
                cursorSpacing={136}
                placeholderStyle='color:#9CA3AF;font-weight:400;'
                onInput={(e) => setRawText(e.detail.value)}
                placeholder='粘贴微信群接龙名单'
                maxlength={2000}
                className='w-full h-[92px] resize-none text-[13px] text-court-ink leading-relaxed box-border'
              />
            </View>

            {parsedEntries.length > 0 && (
              <View className='flex flex-col gap-2.5 pt-1'>
                <View className='flex items-center justify-between gap-2 text-[12px] tabular-nums'>
                  <View className='flex items-center gap-2 min-w-0 flex-wrap'>
                    <Text className='font-bold text-court-ink'>
                      识别预览（+{validEntries.length}）
                    </Text>
                    <View className='flex items-center gap-1.5 text-[11px]'>
                      <Text className='text-accent-blue font-bold'>男 {previewSummary.male}</Text>
                      <Text className='text-accent-rose font-bold'>女 {previewSummary.female}</Text>
                      {previewSummary.unknown > 0 && (
                        <Text className='text-accent-gold font-bold'>待定 {previewSummary.unknown}</Text>
                      )}
                    </View>
                  </View>
                </View>

                <View className='flex flex-wrap gap-2'>
                  {parsedEntries.map((entry) => (
                    <View
                      key={entry.id}
                      onClick={() => !entry.duplicate && handleTogglePreviewGender(entry)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-control ${
                        entry.duplicate
                          ? 'bg-court-soft opacity-50'
                          : 'bg-court-soft active:scale-95 transition-transform'
                      }`}
                    >
                      <Text className='text-[13px] font-bold text-court-ink max-w-[110px] truncate'>
                        {entry.name}
                      </Text>
                      {entry.duplicate ? (
                        <Text className='text-[10px] text-court-muted'>已存在</Text>
                      ) : (
                        <GenderBadge gender={entry.gender} compact />
                      )}
                    </View>
                  ))}
                </View>

                {previewSummary.unknown > 0 && (
                  <View className='flex items-center gap-2 pt-0.5'>
                    <Text className='text-[11px] text-court-muted'>待定批量：</Text>
                    <PillTag size='sm' tone='blue' onClick={() => handleBatchUnknown('male')}>
                      全设男
                    </PillTag>
                    <PillTag size='sm' tone='rose' onClick={() => handleBatchUnknown('female')}>
                      全设女
                    </PillTag>
                  </View>
                )}
              </View>
            )}

            <AppButton
              variant='primary'
              block
              size='md'
              disabled={validEntries.length === 0}
              onClick={handleConfirmImport}
            >
              确认导入 {validEntries.length > 0 ? `${validEntries.length} 名球友` : ''}
            </AppButton>
          </SurfaceCard>
        )}

        {/* 单人/逗号批量快加入口 */}
        {isDraft && (
          <SurfaceCard className='px-3 py-2 flex items-center gap-2'>
            <View className='input-shell flex-1 min-w-0 h-[44px] px-2.5 flex items-center'>
              <Input
                value={quickName}
                maxlength={120}
                cursorSpacing={96}
                confirmType='done'
                placeholderStyle='color:#9CA3AF;font-weight:400;'
                onInput={(e) => setQuickName(e.detail.value)}
                onConfirm={handleQuickAddPlayer}
                placeholder='输入球友（逗号可批量）'
                className='w-full h-full text-[13px] text-court-ink'
              />
            </View>
            <View
              onClick={() => setQuickGender((g) => (g === 'male' ? 'female' : 'male'))}
              className={`h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-[12px] font-bold flex-shrink-0 active:scale-95 transition-transform ${
                quickGender === 'male'
                  ? 'bg-accent-blueSoft text-accent-blue'
                  : 'bg-rose-50 text-accent-rose'
              }`}
            >
              <Text className='leading-none'>{quickGender === 'male' ? '男' : '女'}</Text>
            </View>
            <PillTag size='md' tone='brand' onClick={handleQuickAddPlayer}>
              + 加人
            </PillTag>
          </SurfaceCard>
        )}

        {/* 参赛名单（单列 iOS Inset Grouped） */}
        <View className='flex flex-col gap-2.5 reveal reveal-2'>
          <SectionHeader
            title='参赛名单'
            right={
              <Text className='text-[12px] font-semibold text-court-muted tabular-nums'>
                {players.length} 人
              </Text>
            }
          />

          {isFixedPairMode && isDraft && swapIndex !== null && players[swapIndex] && (
            <View className='px-3.5 py-2.5 rounded-control bg-brand-50 border border-brand-200/80 flex items-center justify-between gap-2 sheet-up'>
              <View className='flex items-center gap-1.5 min-w-0 flex-1'>
                <ArrowLeftRight size={14} color='#059669' strokeWidth={2.1} />
                <Text className='text-[12px] font-bold text-brand-700 truncate'>
                  已选「{players[swapIndex].name}」· 点另一位互换
                </Text>
              </View>
              <PillTag size='sm' tone='muted' onClick={() => setSwapIndex(null)}>
                取消
              </PillTag>
            </View>
          )}

          {players.length > 0 ? (
            <SurfaceCard className='overflow-hidden'>
              {players.map((p, idx) => {
                const pairIndex = Math.floor(idx / 2) + 1;
                const isUnpairedLast = isFixedPairMode && players.length % 2 === 1 && idx === players.length - 1;
                const isSquadA = (p.squad ?? 'A') === 'A';
                const isSwapSelected = swapIndex === idx;
                const isSwapCandidate = isFixedPairMode && isDraft && swapIndex !== null && swapIndex !== idx;
                const rawAvatar = getRawPlayerAvatar(p);
                const resolvedAvatar = rawAvatar ? avatarUrlMap[rawAvatar] || rawAvatar : undefined;

                return (
                  <View
                    key={p.id}
                    onClick={isFixedPairMode && isDraft ? () => handleSwapFixedPair(idx) : undefined}
                    style={idx < players.length - 1 ? { borderBottomWidth: '0.5px' } : undefined}
                    className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                      idx < players.length - 1 ? 'border-b border-court-line/80' : ''
                    } ${
                      isSwapSelected
                        ? 'bg-brand-50/90'
                        : isSwapCandidate
                        ? 'active:bg-brand-50/50'
                        : ''
                    }`}
                  >
                    <View className='flex items-center gap-3 min-w-0 flex-1'>
                      <PlayerAvatar
                        name={p.name}
                        gender={p.gender}
                        size='sm'
                        avatarUrl={resolvedAvatar}
                      />
                      <View className='min-w-0 flex-1 flex flex-col gap-0.5'>
                        <Text className='block text-[15px] font-bold text-court-ink leading-snug truncate'>
                          {p.name}
                        </Text>
                        <Text className='block text-[11px] font-medium text-court-muted tabular-nums'>
                          {isFixedPairMode
                            ? isUnpairedLast
                              ? `#${idx + 1} · 待配对`
                              : `搭档 ${pairIndex} 组 · #${idx + 1}`
                            : `#${idx + 1}`}
                        </Text>
                      </View>
                    </View>

                    <View
                      onClick={(e) => e.stopPropagation()}
                      className='flex items-center gap-2 flex-shrink-0'
                    >
                      {isFixedPairMode && isDraft && (
                        <PillTag
                          size='sm'
                          tone={isSwapSelected ? 'brand' : 'muted'}
                          active={isSwapSelected}
                          onClick={() => handleSwapFixedPair(idx)}
                        >
                          {isSwapSelected ? '待互换' : '换位'}
                        </PillTag>
                      )}

                      {isSquadMode ? (
                        <PillTag
                          size='sm'
                          tone={isSquadA ? 'rose' : 'blue'}
                          onClick={
                            isDraft
                              ? () => handleTogglePlayerSquad(p.id, isSquadA ? 'B' : 'A')
                              : undefined
                          }
                        >
                          {isSquadA ? '红队' : '蓝队'}
                        </PillTag>
                      ) : (
                        <GenderBadge
                          gender={p.gender}
                          onClick={
                            isDraft ? () => handleTogglePlayerGender(p.id, p.gender) : undefined
                          }
                        />
                      )}

                      {isDraft && (
                        <View
                          onClick={() => handleRemovePlayer(p.id)}
                          className='w-11 h-11 -mr-2 -my-2 flex items-center justify-center flex-shrink-0'
                        >
                          <View className='w-7 h-7 rounded-full bg-court-soft flex items-center justify-center active:bg-rose-50 transition-colors'>
                            <X size={14} color='#9CA3AF' strokeWidth={2.1} />
                          </View>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })}
            </SurfaceCard>
          ) : (
            <SurfaceCard className='p-6 text-center'>
              <Text className='block text-[13px] font-medium text-court-muted'>
                暂无报名球友，可批量导入或下方补录
              </Text>
            </SurfaceCard>
          )}
        </View>
      </View>

      <StickyActionBar>
        <View className='flex items-center gap-3'>
          <View className='flex-1 min-w-0'>
            <Text
              className={`block text-[13px] font-bold tabular-nums leading-snug line-clamp-2 ${
                readiness.warning ? 'text-accent-amber' : 'text-court-ink'
              }`}
            >
              {readiness.warning || readiness.summary}
            </Text>
          </View>
          <AppButton
            size='md'
            variant={
              tournament.status === 'finished' ||
              tournament.status === 'running' ||
              readiness.ready
                ? 'primary'
                : 'muted'
            }
            primaryCta
            loading={starting}
            className='w-[152px]'
            onClick={handleStartMatch}
          >
            {tournament.status === 'finished'
              ? '查看赛果'
              : tournament.status === 'running'
              ? '返回赛程'
              : '生成排阵开赛'}
          </AppButton>
        </View>
      </StickyActionBar>
    </View>
  );
}
