import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CustomWrapper, Input, Text, View } from '@tarojs/components';
import Taro, {
  useDidHide,
  useRouter,
  useShareAppMessage,
  useShareTimeline,
  useUnload
} from '@tarojs/taro';
import { ChevronLeft, ChevronRight, Pencil, RotateCcw } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { SyncStatusBadge } from '@/components/SyncStatusBadge';
import { TopToastHost } from '@/components/TopToastHost';
import { MiniCourtIndicator } from '@/components/match/MiniCourtIndicator';
import {
  AppButton,
  PillTag,
  RollingDigits,
  SkeletonCard,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import { computeMatchMomentum } from '@/core/matchMomentum';
import {
  getDynamicScoreCap,
  getScoreCapForPointsPerGame,
  type DoublesMatch,
  type RosterPlayer
} from '@/core/rotation';
import { extractShareTournamentId } from '@/core/routeFallback';
import { buildTournamentSharePayload } from '@/core/shareDefaults';
import {
  getBenchPlayersForMatch,
  isPlaceholderPlayer,
  type SubstitutionScope
} from '@/core/substitution';
import { cloudSubmitScore, fetchTournamentDetail, isH5Preview } from '@/platform/cloud';
import { toastStore } from '@/store/toastStore';
import { tournamentStore, useActiveTournament } from '@/store/tournamentStore';
import { COLORS, PLACEHOLDER_STYLE } from '../../theme/tokens';

function getQuickScorePresets(pointsPerGame: 11 | 15 | 21): Array<[number, number]> {
  if (pointsPerGame === 11) {
    return [
      [11, 9],
      [11, 8],
      [11, 7],
      [11, 5]
    ];
  }
  if (pointsPerGame === 15) {
    return [
      [15, 13],
      [15, 12],
      [15, 11],
      [15, 9]
    ];
  }
  return [
    [21, 19],
    [21, 18],
    [21, 17],
    [21, 15]
  ];
}

function clampScoreInput(raw: string, pointsPerGame: 11 | 15 | 21): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const maxPts = getScoreCapForPointsPerGame(pointsPerGame);
  return Math.max(0, Math.min(maxPts, parseInt(digits, 10) || 0));
}

function triggerLightHaptic() {
  if (isH5Preview()) return;
  try {
    if (typeof Taro.vibrateShort === 'function') {
      void Taro.vibrateShort({ type: 'light' });
    }
  } catch {
    // ignore unsupported platform
  }
}

interface MatchScoreSnapshot {
  status: DoublesMatch['status'];
  scoreA: number;
  scoreB: number;
  rallyHistory?: Array<'A' | 'B'>;
  lastServer?: 'A' | 'B';
}

function PlayerChip({
  player,
  align = 'left'
}: {
  player?: RosterPlayer;
  align?: 'left' | 'right';
}) {
  if (!player || !player.name) return null;
  const dotCls =
    player.gender === 'female'
      ? 'bg-accent-rose'
      : player.gender === 'male'
      ? 'bg-accent-blue'
      : 'bg-accent-amber';

  return (
    <View className={`flex items-center gap-1.5 min-w-0 ${align === 'right' ? 'justify-end' : ''}`}>
      {align === 'left' && <View className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotCls}`} />}
      <Text className='text-[15px] font-extrabold text-court-ink truncate'>{player.name}</Text>
      {align === 'right' && <View className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotCls}`} />}
    </View>
  );
}

export default function ScorePage() {
  const router = useRouter();
  const tournament = useActiveTournament();
  const h5 = isH5Preview();
  const isCloudTournament = Boolean(tournament.cloudId);

  const routeTargetId = useMemo(
    () => extractShareTournamentId(router.params as Record<string, unknown>),
    [router.params]
  );
  const initialMatchId = String(router.params?.matchId || '').trim();

  const [activeMatchId, setActiveMatchId] = useState(initialMatchId);
  const [quickEditOpen, setQuickEditOpen] = useState(false);
  const [quickFinishOpen, setQuickFinishOpen] = useState(false);
  const [swapConfirmOpen, setSwapConfirmOpen] = useState(false);
  const [subOpen, setSubOpen] = useState(false);
  const [draftA, setDraftA] = useState('0');
  const [draftB, setDraftB] = useState('0');
  const [selectedOutId, setSelectedOutId] = useState('');
  const [subScope, setSubScope] = useState<SubstitutionScope>('single_match');
  const [lastSwappedMatchId, setLastSwappedMatchId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');

  const submittingRef = useRef(false);

  const needsRouteHydration =
    !h5 &&
    Boolean(routeTargetId) &&
    tournament.id !== routeTargetId &&
    tournament.cloudId !== routeTargetId;

  const hydrateRoute = useCallback(async (targetId: string) => {
    setRouteLoading(true);
    setRouteError('');
    try {
      const detail = await fetchTournamentDetail(targetId);
      if (detail) {
        tournamentStore.hydrateFromCloudDoc(detail);
      } else {
        setRouteError('未能加载该球局，请稍后重试');
      }
    } catch {
      setRouteError('网络异常，请稍后重试');
    } finally {
      setRouteLoading(false);
    }
  }, []);

  useEffect(() => {
    if (needsRouteHydration && routeTargetId) {
      void hydrateRoute(routeTargetId);
    }
  }, [needsRouteHydration, routeTargetId, hydrateRoute]);

  useEffect(() => {
    if (initialMatchId) {
      setActiveMatchId(initialMatchId);
    }
  }, [initialMatchId]);

  useDidHide(() => {
    tournamentStore.flushPersist();
  });

  useUnload(() => {
    tournamentStore.flushPersist();
  });

  useEffect(() => {
    return () => {
      tournamentStore.flushPersist();
    };
  }, []);

  const orderedMatches = useMemo(() => tournament.matches, [tournament.matches]);

  const currentMatchIndex = useMemo(() => {
    if (orderedMatches.length === 0) return -1;
    if (activeMatchId) {
      const found = orderedMatches.findIndex((m) => m.id === activeMatchId);
      if (found >= 0) return found;
    }
    const firstPending = orderedMatches.findIndex((m) => m.status !== 'finished');
    return firstPending >= 0 ? firstPending : 0;
  }, [orderedMatches, activeMatchId]);

  const match = currentMatchIndex >= 0 ? orderedMatches[currentMatchIndex] : null;
  const prevMatch = currentMatchIndex > 0 ? orderedMatches[currentMatchIndex - 1] : null;
  const nextPendingMatch = useMemo(() => {
    if (!match) return null;
    const after = orderedMatches
      .slice(currentMatchIndex + 1)
      .find((m) => m.status !== 'finished' && m.id !== match.id);
    if (after) return after;
    return orderedMatches.find((m) => m.status !== 'finished' && m.id !== match.id) || null;
  }, [orderedMatches, currentMatchIndex, match]);
  const nextAdjacentMatch =
    currentMatchIndex >= 0 && currentMatchIndex < orderedMatches.length - 1
      ? orderedMatches[currentMatchIndex + 1]
      : null;

  // 切场次时重置局部编辑态
  useEffect(() => {
    if (!match) return;
    setQuickEditOpen(false);
    setQuickFinishOpen(false);
    setSwapConfirmOpen(false);
    setSubOpen(false);
    setSelectedOutId('');
    setDraftA(String(match.scoreA));
    setDraftB(String(match.scoreB));
    setLastSwappedMatchId((prev) => (prev === match.id ? prev : null));
  }, [tournament.id, match?.id]);

  const finishedCount = useMemo(
    () => orderedMatches.filter((m) => m.status === 'finished').length,
    [orderedMatches]
  );

  const pointsPerGame = tournament.pointsPerGame;
  const scoreCap = getScoreCapForPointsPerGame(pointsPerGame);
  const losePts = pointsPerGame === 11 ? 7 : pointsPerGame === 15 ? 11 : 15;
  const scorePresets = useMemo(() => getQuickScorePresets(pointsPerGame), [pointsPerGame]);

  const onCourtPlayers = useMemo(() => {
    if (!match) return [];
    return [match.teamA[0], match.teamA[1], match.teamB[0], match.teamB[1]].filter((p) =>
      Boolean(p && String(p.name || '').trim() && !p.id.endsWith('__single_pad'))
    );
  }, [match]);

  const activeOutId = onCourtPlayers.some((p) => p.id === selectedOutId)
    ? selectedOutId
    : onCourtPlayers[0]?.id || '';

  const benchPlayers = useMemo(
    () =>
      subOpen && match
        ? getBenchPlayersForMatch(tournament.players, match, tournament.mode, activeOutId)
        : [],
    [subOpen, tournament.players, match, tournament.mode, activeOutId]
  );

  const goToMatch = useCallback((targetId: string) => {
    setActiveMatchId(targetId);
    Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
  }, []);

  const syncFinishedMatchToCloud = useCallback(
    async (
      targetMatchId: string,
      prevSnapshot: MatchScoreSnapshot,
      expectedTournamentId: string
    ): Promise<boolean> => {
      const snap = tournamentStore.getState();
      if (!snap.cloudId || h5) return true;
      const target = snap.matches.find((m) => m.id === targetMatchId);
      if (!target || target.status !== 'finished' || target.scoreA === target.scoreB) return true;

      const roundIndex =
        typeof target.cloudRoundIndex === 'number'
          ? target.cloudRoundIndex
          : Math.max(0, target.round - 1);
      const matchIndex =
        typeof target.cloudMatchIndex === 'number'
          ? target.cloudMatchIndex
          : Math.max(0, target.court - 1);

      tournamentStore.setSyncState('syncing', '同步比分...');
      setSubmitting(true);
      try {
        const res = await cloudSubmitScore({
          tournamentId: snap.cloudId,
          roundIndex,
          matchIndex,
          scoreA: target.scoreA,
          scoreB: target.scoreB
        });
        if (tournamentStore.getState().id !== expectedTournamentId) return false;
        if (res.ok || res.offlineFallback) {
          tournamentStore.setSyncState(
            res.offlineFallback ? 'local' : 'synced',
            res.offlineFallback ? 'H5 本地预览' : '比分已同步'
          );
          return true;
        }
        tournamentStore.restoreMatchSnapshot(targetMatchId, prevSnapshot);
        tournamentStore.setSyncState('error', '同步异常·请重试');
        toastStore.show({
          message: res.error || '云端提交失败，已还原比分',
          tone: 'error'
        });
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [h5]
  );

  const advanceOrStay = useCallback(
    (justFinishedId: string) => {
      const snap = tournamentStore.getState();
      const next =
        snap.matches
          .slice(currentMatchIndex + 1)
          .find((m) => m.status !== 'finished' && m.id !== justFinishedId) ||
        snap.matches.find((m) => m.status !== 'finished' && m.id !== justFinishedId);
      if (next) {
        goToMatch(next.id);
      } else {
        toastStore.show({ message: '全部对局已完赛', tone: 'success' });
      }
    },
    [currentMatchIndex, goToMatch]
  );

  const handleStepScore = useCallback(
    (deltaA: number, deltaB: number) => {
      if (!match || match.status === 'finished') return;
      triggerLightHaptic();
      const capA = getDynamicScoreCap(pointsPerGame, match.scoreB);
      const capB = getDynamicScoreCap(pointsPerGame, match.scoreA);
      if (deltaA > 0 && match.scoreA >= capA) {
        toastStore.show({
          message: `${pointsPerGame}分制当前上限 ${capA} 分`,
          tone: 'info',
          durationMs: 1600
        });
        return;
      }
      if (deltaB > 0 && match.scoreB >= capB) {
        toastStore.show({
          message: `${pointsPerGame}分制当前上限 ${capB} 分`,
          tone: 'info',
          durationMs: 1600
        });
        return;
      }
      setLastSwappedMatchId((prev) => (prev && prev !== match.id ? null : prev));
      tournamentStore.updateMatchScore(match.id, deltaA, deltaB);
    },
    [match, pointsPerGame]
  );

  const handleApplyQuickScore = useCallback(
    async (finish: boolean) => {
      if (!match || submittingRef.current) return;
      const numA = clampScoreInput(draftA, pointsPerGame);
      const numB = clampScoreInput(draftB, pointsPerGame);
      if (finish && numA === numB) {
        toastStore.show({ message: '羽毛球不能平局完赛', tone: 'error' });
        return;
      }
      triggerLightHaptic();
      const expectedTournamentId = tournamentStore.getState().id;
      const prevSnapshot: MatchScoreSnapshot = {
        scoreA: match.scoreA,
        scoreB: match.scoreB,
        status: match.status,
        rallyHistory: match.rallyHistory ? [...match.rallyHistory] : undefined,
        lastServer: match.lastServer
      };
      const deltaA = numA - match.scoreA;
      const deltaB = numB - match.scoreB;
      if (deltaA !== 0 || deltaB !== 0) {
        tournamentStore.updateMatchScore(match.id, deltaA, deltaB);
      }
      setQuickEditOpen(false);
      if (!finish) return;

      submittingRef.current = true;
      try {
        const latest = tournamentStore.getState().matches.find((m) => m.id === match.id);
        if (latest && latest.status !== 'finished') {
          tournamentStore.toggleMatchFinished(match.id);
        }
        const ok = await syncFinishedMatchToCloud(match.id, prevSnapshot, expectedTournamentId);
        if (ok) {
          if (!isCloudTournament) {
            toastStore.show({
              message: `已提交 ${numA}:${numB}`,
              tone: 'success',
              undoLabel: '撤回',
              onUndo: () => {
                if (tournamentStore.getState().id === expectedTournamentId) {
                  tournamentStore.restoreMatchSnapshot(match.id, prevSnapshot);
                  goToMatch(match.id);
                }
              }
            });
          }
          advanceOrStay(match.id);
        }
      } finally {
        submittingRef.current = false;
      }
    },
    [match, draftA, draftB, pointsPerGame, isCloudTournament, syncFinishedMatchToCloud, advanceOrStay, goToMatch]
  );

  const handleQuickFinish = useCallback(
    async (winner: 'A' | 'B') => {
      if (!match || match.status === 'finished' || submittingRef.current) return;
      triggerLightHaptic();
      submittingRef.current = true;
      setQuickFinishOpen(false);
      const expectedTournamentId = tournamentStore.getState().id;
      const prevSnapshot: MatchScoreSnapshot = {
        scoreA: match.scoreA,
        scoreB: match.scoreB,
        status: match.status,
        rallyHistory: match.rallyHistory ? [...match.rallyHistory] : undefined,
        lastServer: match.lastServer
      };
      try {
        tournamentStore.quickFinishMatch(match.id, winner);
        const ok = await syncFinishedMatchToCloud(match.id, prevSnapshot, expectedTournamentId);
        if (ok) {
          if (!isCloudTournament) {
            toastStore.show({
              message: `已速结（${winner === 'A' ? '左队胜' : '右队胜'}）`,
              tone: 'success',
              undoLabel: '撤回',
              onUndo: () => {
                if (tournamentStore.getState().id === expectedTournamentId) {
                  tournamentStore.restoreMatchSnapshot(match.id, prevSnapshot);
                  goToMatch(match.id);
                }
              }
            });
          }
          advanceOrStay(match.id);
        }
      } finally {
        submittingRef.current = false;
      }
    },
    [match, isCloudTournament, syncFinishedMatchToCloud, advanceOrStay, goToMatch]
  );

  const handleFinishMatch = useCallback(async () => {
    if (!match || match.status === 'finished' || submittingRef.current) return;
    if (match.scoreA === match.scoreB) {
      setDraftA(String(match.scoreA));
      setDraftB(String(match.scoreB));
      setQuickEditOpen(true);
      toastStore.show({ message: '平局不能完赛，请先分出胜负', tone: 'info' });
      return;
    }
    triggerLightHaptic();
    submittingRef.current = true;
    const expectedTournamentId = tournamentStore.getState().id;
    const prevSnapshot: MatchScoreSnapshot = {
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      status: match.status,
      rallyHistory: match.rallyHistory ? [...match.rallyHistory] : undefined,
      lastServer: match.lastServer
    };
    try {
      tournamentStore.toggleMatchFinished(match.id);
      const ok = await syncFinishedMatchToCloud(match.id, prevSnapshot, expectedTournamentId);
      if (ok) {
        if (!isCloudTournament) {
          toastStore.show({
            message: '已结束本场',
            tone: 'success',
            undoLabel: '撤回',
            onUndo: () => {
              if (tournamentStore.getState().id === expectedTournamentId) {
                tournamentStore.restoreMatchSnapshot(match.id, prevSnapshot);
                goToMatch(match.id);
              }
            }
          });
        }
        advanceOrStay(match.id);
      }
    } finally {
      submittingRef.current = false;
    }
  }, [match, isCloudTournament, syncFinishedMatchToCloud, advanceOrStay, goToMatch]);

  const handleConfirmSwapPartners = useCallback(() => {
    if (!match) return;
    if (isCloudTournament) {
      toastStore.show({ message: '云端赛事暂不支持赛中改阵', tone: 'info' });
      return;
    }
    triggerLightHaptic();
    setSwapConfirmOpen(false);
    if (tournamentStore.swapMatchPartners(match.id)) {
      setLastSwappedMatchId(match.id);
      toastStore.show({
        message: '已互换本场搭档',
        tone: 'info',
        undoLabel: '撤回',
        onUndo: () => {
          if (tournamentStore.swapMatchPartners(match.id)) {
            setLastSwappedMatchId(null);
            toastStore.show({ message: '已还原原搭档', tone: 'info', durationMs: 1800 });
          }
        }
      });
    }
  }, [match, isCloudTournament]);

  const handleSubstitute = useCallback(
    (oldId: string, newId: string) => {
      if (!match) return;
      if (isCloudTournament) {
        toastStore.show({ message: '云端赛事暂不支持赛中改阵', tone: 'info' });
        return;
      }
      setLastSwappedMatchId(null);
      const res = tournamentStore.substitutePlayer(oldId, newId, subScope, match.id);
      if (res.updatedCount > 0) {
        toastStore.show({ message: `已替补更新 ${res.updatedCount} 局`, tone: 'success' });
      } else {
        toastStore.show({ message: '所选球友同场冲突或阵营不符', tone: 'error' });
      }
      setSubOpen(false);
      setSelectedOutId('');
    },
    [match, isCloudTournament, subScope]
  );

  useShareAppMessage(() => {
    const payload = buildTournamentSharePayload({
      cloudId: tournament.cloudId,
      title: tournament.name,
      status: tournament.status,
      playerCount: tournament.players.length
    });
    return { title: payload.title, path: payload.path };
  });

  useShareTimeline(() => {
    const payload = buildTournamentSharePayload({
      cloudId: tournament.cloudId,
      title: tournament.name,
      status: tournament.status,
      playerCount: tournament.players.length
    });
    return { title: payload.title, query: payload.timelineQuery };
  });

  if (needsRouteHydration || routeLoading) {
    return (
      <View className='min-h-screen bg-court-bg pb-[96px]'>
        <SafeNavBar title='现场录分' showBack />
        <View className='px-5 pt-4 flex flex-col gap-3.5'>
          <SkeletonCard variant='hero' />
          <SkeletonCard variant='list' />
        </View>
      </View>
    );
  }

  if (routeError || !match) {
    return (
      <View className='min-h-screen bg-court-bg pb-[96px]'>
        <SafeNavBar title='现场录分' showBack />
        <View className='px-5 pt-6'>
          <SurfaceCard variant='hero' className='p-6 flex flex-col items-center gap-4 text-center'>
            <Text className='block text-[16px] font-bold text-court-ink'>
              {routeError || '未找到对应场次'}
            </Text>
            <AppButton
              variant='primary'
              size='md'
              className='w-full'
              onClick={() => Taro.navigateBack({ fail: () => Taro.redirectTo({ url: '/pages/match/index' }) })}
            >
              返回赛程
            </AppButton>
          </SurfaceCard>
        </View>
      </View>
    );
  }

  const isFinished = match.status === 'finished';
  const isTied = match.scoreA === match.scoreB;
  const aWinning = match.scoreA > match.scoreB;
  const bWinning = match.scoreB > match.scoreA;
  const capA = getDynamicScoreCap(pointsPerGame, match.scoreB);
  const capB = getDynamicScoreCap(pointsPerGame, match.scoreA);
  const aAtCap = match.scoreA >= capA;
  const bAtCap = match.scoreB >= capB;
  const isDraftTied =
    clampScoreInput(draftA, pointsPerGame) === clampScoreInput(draftB, pointsPerGame);
  const isDoublesMatch =
    !isPlaceholderPlayer(match.teamA[1]) && !isPlaceholderPlayer(match.teamB[1]);
  const momentum = computeMatchMomentum(match, pointsPerGame);
  const canSwapPartners =
    !isCloudTournament && tournament.mode === 'multi_rotate' && isDoublesMatch && !isFinished;
  const hasPotentialBench =
    !isCloudTournament && tournament.players.length > onCourtPlayers.length && !isFinished;

  return (
    <View className='min-h-screen bg-court-bg pb-[128px]'>
      <SafeNavBar title={`第${match.round}轮 · ${match.court}号场`} showBack />

      <View className='px-5 pt-3 flex flex-col gap-3.5'>
        {/* 顶栏精简进度与状态 */}
        <View className='flex items-center justify-between gap-2 px-0.5'>
          <Text className='text-[12px] font-semibold text-court-muted truncate tabular-nums'>
            {pointsPerGame}分制 · 进度 {finishedCount}/{orderedMatches.length}局
          </Text>
          <SyncStatusBadge status={tournament.syncStatus} message={tournament.syncMessage} />
        </View>

        {/* 单独沉浸式录分台（<CustomWrapper> 局部渲染隔离） */}
        <CustomWrapper>
          <SurfaceCard variant={isFinished ? 'default' : 'hero-dark'} className='p-5'>
            <View className='flex items-center justify-between gap-2 mb-3'>
              <Text className='text-[13px] font-bold text-court-ink tabular-nums'>
                {match.court}号场地 · 第{match.round}轮
              </Text>
              <View className='flex items-center gap-1.5 flex-shrink-0'>
                {isFinished && (
                  <PillTag
                    size='sm'
                    tone={quickEditOpen ? 'brand' : 'muted'}
                    active={quickEditOpen}
                    onClick={() => {
                      triggerLightHaptic();
                      if (!quickEditOpen) {
                        setDraftA(String(match.scoreA));
                        setDraftB(String(match.scoreB));
                      }
                      setQuickEditOpen((v) => !v);
                    }}
                  >
                    {quickEditOpen ? '取消改分' : '改分'}
                  </PillTag>
                )}
                <View
                  className={`h-[24px] px-2.5 rounded-full inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    isFinished
                      ? 'bg-court-soft text-court-muted'
                      : momentum.isMatchPoint
                      ? 'bg-brand-50 text-brand-700 border border-brand-200'
                      : 'bg-brand-50 text-brand-600 border border-brand-200/70'
                  }`}
                >
                  {!isFinished && <View className='w-1.5 h-1.5 rounded-full bg-brand-500 live-dot' />}
                  <Text className='text-[11px] font-semibold leading-none'>
                    {isFinished ? '已完赛' : momentum.isMatchPoint ? '赛点' : '录分中'}
                  </Text>
                </View>
              </View>
            </View>

            {/* 巨大 3 米可读比分（A3 GPU 轻翻牌） */}
            <View className='flex items-center justify-center py-2'>
              <View
                onClick={() => {
                  triggerLightHaptic();
                  if (!quickEditOpen) {
                    setDraftA(String(match.scoreA));
                    setDraftB(String(match.scoreB));
                  }
                  setQuickFinishOpen(false);
                  setSwapConfirmOpen(false);
                  setSubOpen(false);
                  setQuickEditOpen((v) => !v);
                }}
                className={`flex items-center justify-center gap-3 rounded-[20px] px-6 py-3 transition-transform active:scale-95 ${
                  quickEditOpen
                    ? 'bg-brand-50 border border-brand-200'
                    : 'bg-court-soft/75'
                }`}
              >
                <RollingDigits
                  value={match.scoreA}
                  className={`text-[48px] font-black tracking-tight leading-none ${
                    aWinning
                      ? 'text-brand-600'
                      : bWinning && isFinished
                      ? 'text-court-muted/60'
                      : 'text-court-ink'
                  }`}
                />
                <Text className='text-[22px] font-bold text-court-muted/40 leading-none'>:</Text>
                <RollingDigits
                  value={match.scoreB}
                  className={`text-[48px] font-black tracking-tight leading-none ${
                    bWinning
                      ? 'text-brand-600'
                      : aWinning && isFinished
                      ? 'text-court-muted/60'
                      : 'text-court-ink'
                  }`}
                />
                <View className='opacity-55 flex items-center justify-center'>
                  <Pencil
                    size={13}
                    color={quickEditOpen ? COLORS.brand[600] : COLORS.court.muted}
                    strokeWidth={2.2}
                  />
                </View>
              </View>
            </View>

            {/* F1 极简双打半场发球线框 / 单打姓名行 */}
            {isDoublesMatch && !isFinished ? (
              <MiniCourtIndicator
                teamA={match.teamA}
                teamB={match.teamB}
                serverSide={momentum.serverSide}
                isEvenServe={momentum.isEvenServe}
                serverScore={momentum.serverScore}
                onSelectServer={(side) => {
                  triggerLightHaptic();
                  tournamentStore.setMatchServer(match.id, side);
                }}
              />
            ) : (
              <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2 pt-2'>
                <View className='flex flex-col gap-1.5 min-w-0'>
                  <PlayerChip player={match.teamA[0]} align='left' />
                  {isDoublesMatch && <PlayerChip player={match.teamA[1]} align='left' />}
                </View>
                <Text className='text-[12px] font-bold text-court-placeholder'>VS</Text>
                <View className='flex flex-col gap-1.5 min-w-0'>
                  <PlayerChip player={match.teamB[0]} align='right' />
                  {isDoublesMatch && <PlayerChip player={match.teamB[1]} align='right' />}
                </View>
              </View>
            )}

            {/* B2 双色势头波峰条 */}
            {!isFinished && momentum.bars.length > 0 && (
              <View className='mt-3.5 pt-2 flex flex-col gap-1.5'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[11px] font-semibold text-brand-600 tabular-nums'>
                    {momentum.streakSide === 'A' && momentum.streakCount >= 2
                      ? `连得 ${momentum.streakCount} 分`
                      : '左队势头'}
                  </Text>
                  <Text className='text-[11px] font-medium text-court-placeholder tabular-nums'>
                    近 {momentum.bars.length} 球
                  </Text>
                  <Text className='text-[11px] font-semibold text-accent-blue tabular-nums'>
                    {momentum.streakSide === 'B' && momentum.streakCount >= 2
                      ? `连得 ${momentum.streakCount} 分`
                      : '右队势头'}
                  </Text>
                </View>
                <View className='relative h-[34px] rounded-[10px] bg-court-soft/65 px-2.5 flex items-center gap-1.5'>
                  <View className='absolute left-2.5 right-2.5 top-1/2 h-[0.5px] bg-court-line pointer-events-none' />
                  {momentum.bars.map((bar, idx) => {
                    const barH = Math.max(6, Math.round((bar.heightPct / 100) * 14));
                    return bar.side === 'A' ? (
                      <View key={idx} className='flex-1 h-full flex flex-col justify-end items-center'>
                        <View
                          className='w-[8px] rounded-t-sm bg-brand-500'
                          style={{ height: `${barH}px`, marginBottom: '17px' }}
                        />
                      </View>
                    ) : (
                      <View key={idx} className='flex-1 h-full flex flex-col justify-start items-center'>
                        <View
                          className='w-[8px] rounded-b-sm bg-accent-blue'
                          style={{ height: `${barH}px`, marginTop: '17px' }}
                        />
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            {/* 超大单手防误触加减分按钮 */}
            {!isFinished && (
              <View className='mt-5 flex items-center gap-3'>
                <View className='flex-1 flex items-center gap-2 min-w-0'>
                  <View
                    onClick={() => handleStepScore(-1, 0)}
                    className='w-[48px] h-[56px] flex-shrink-0 flex items-center justify-center rounded-[16px] bg-court-soft text-court-muted text-[17px] font-bold active:scale-95 transition-transform'
                  >
                    <Text className='leading-none'>-1</Text>
                  </View>
                  <View
                    onClick={() => handleStepScore(1, 0)}
                    className={`flex-[2] h-[56px] flex items-center justify-center rounded-[16px] bg-brand-50 border border-brand-200 text-brand-700 text-[20px] font-black active:scale-95 transition-transform ${
                      aAtCap ? 'opacity-40' : ''
                    }`}
                  >
                    <Text className='leading-none'>+1</Text>
                  </View>
                </View>

                <View className='flex-1 flex items-center gap-2 min-w-0'>
                  <View
                    onClick={() => handleStepScore(0, 1)}
                    className={`flex-[2] h-[56px] flex items-center justify-center rounded-[16px] bg-brand-50 border border-brand-200 text-brand-700 text-[20px] font-black active:scale-95 transition-transform ${
                      bAtCap ? 'opacity-40' : ''
                    }`}
                  >
                    <Text className='leading-none'>+1</Text>
                  </View>
                  <View
                    onClick={() => handleStepScore(0, -1)}
                    className='w-[48px] h-[56px] flex-shrink-0 flex items-center justify-center rounded-[16px] bg-court-soft text-court-muted text-[17px] font-bold active:scale-95 transition-transform'
                  >
                    <Text className='leading-none'>-1</Text>
                  </View>
                </View>
              </View>
            )}
          </SurfaceCard>
        </CustomWrapper>

        {/* 快捷工具条：极速录分 / 换搭档 / 替补 / 速结 */}
        {!isFinished && (
          <View className='flex items-center gap-2 flex-wrap px-0.5'>
            <PillTag
              size='md'
              tone={quickEditOpen ? 'brand' : 'default'}
              active={quickEditOpen}
              onClick={() => {
                triggerLightHaptic();
                if (!quickEditOpen) {
                  setDraftA(String(match.scoreA));
                  setDraftB(String(match.scoreB));
                }
                setQuickFinishOpen(false);
                setSwapConfirmOpen(false);
                setSubOpen(false);
                setQuickEditOpen((v) => !v);
              }}
            >
              极速录分
            </PillTag>
            <PillTag
              size='md'
              tone={quickFinishOpen ? 'brand' : 'default'}
              active={quickFinishOpen}
              onClick={() => {
                triggerLightHaptic();
                setQuickEditOpen(false);
                setSwapConfirmOpen(false);
                setSubOpen(false);
                setQuickFinishOpen((v) => !v);
              }}
            >
              速结
            </PillTag>
            {canSwapPartners && (
              <PillTag
                size='md'
                tone='blue'
                active={swapConfirmOpen}
                onClick={() => {
                  triggerLightHaptic();
                  setQuickEditOpen(false);
                  setQuickFinishOpen(false);
                  setSubOpen(false);
                  setSwapConfirmOpen((v) => !v);
                }}
              >
                换搭档
              </PillTag>
            )}
            {hasPotentialBench && (
              <PillTag
                size='md'
                tone={subOpen ? 'brand' : 'amber'}
                active={subOpen}
                onClick={() => {
                  setQuickEditOpen(false);
                  setQuickFinishOpen(false);
                  setSwapConfirmOpen(false);
                  setSubOpen((v) => !v);
                }}
              >
                替补
              </PillTag>
            )}
          </View>
        )}

        {/* 极速录分 / 改分面板 */}
        {quickEditOpen && (
          <SurfaceCard className='p-4 flex flex-col gap-3 sheet-up'>
            <View className='flex items-center justify-between gap-2'>
              <Text className='text-[13px] font-bold text-court-ink tabular-nums'>
                {isFinished ? '修改比分' : '极速录分'} · 上限 {scoreCap} 分
              </Text>
              <View className='flex items-center gap-1.5'>
                <PillTag
                  size='sm'
                  tone='muted'
                  onClick={() => {
                    setDraftA('0');
                    setDraftB('0');
                  }}
                >
                  清零
                </PillTag>
                <PillTag
                  size='sm'
                  tone='muted'
                  onClick={() => {
                    setDraftA(draftB);
                    setDraftB(draftA);
                  }}
                >
                  互换
                </PillTag>
              </View>
            </View>

            <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2'>
              <View className='h-[46px] rounded-control bg-court-soft px-2 flex items-center'>
                <Input
                  type='number'
                  confirmType='done'
                  value={draftA}
                  maxlength={2}
                  cursorSpacing={96}
                  placeholderStyle={PLACEHOLDER_STYLE}
                  onInput={(e) => {
                    const clean = e.detail.value.replace(/[^\d]/g, '');
                    if (!clean) {
                      setDraftA('');
                      return '';
                    }
                    const parsed = parseInt(clean, 10) || 0;
                    if (parsed > scoreCap) {
                      const capped = String(scoreCap);
                      setDraftA(capped);
                      toastStore.show({
                        message: `${pointsPerGame}分制上限 ${scoreCap} 分`,
                        tone: 'info',
                        durationMs: 1600
                      });
                      return capped;
                    }
                    setDraftA(clean);
                    return clean;
                  }}
                  className='w-full h-full text-center text-[22px] font-black text-court-ink tabular-nums'
                />
              </View>
              <Text className='text-[16px] font-bold text-court-muted'>:</Text>
              <View className='h-[46px] rounded-control bg-court-soft px-2 flex items-center'>
                <Input
                  type='number'
                  confirmType='done'
                  value={draftB}
                  maxlength={2}
                  cursorSpacing={96}
                  placeholderStyle={PLACEHOLDER_STYLE}
                  onInput={(e) => {
                    const clean = e.detail.value.replace(/[^\d]/g, '');
                    if (!clean) {
                      setDraftB('');
                      return '';
                    }
                    const parsed = parseInt(clean, 10) || 0;
                    if (parsed > scoreCap) {
                      const capped = String(scoreCap);
                      setDraftB(capped);
                      toastStore.show({
                        message: `${pointsPerGame}分制上限 ${scoreCap} 分`,
                        tone: 'info',
                        durationMs: 1600
                      });
                      return capped;
                    }
                    setDraftB(clean);
                    return clean;
                  }}
                  className='w-full h-full text-center text-[22px] font-black text-court-ink tabular-nums'
                />
              </View>
            </View>

            <View className='grid grid-cols-4 gap-1.5'>
              {scorePresets.map(([a, b]) => (
                <View
                  key={`${a}-${b}`}
                  onClick={() => {
                    setDraftA(String(a));
                    setDraftB(String(b));
                  }}
                  className='h-[32px] rounded-full bg-court-soft flex items-center justify-center tap-pill'
                >
                  <Text className='text-[12px] font-bold text-court-ink tabular-nums leading-none'>
                    {a}:{b}
                  </Text>
                </View>
              ))}
            </View>

            <View className='grid grid-cols-2 gap-2'>
              <AppButton
                variant='secondary'
                size='md'
                onClick={() => void handleApplyQuickScore(false)}
              >
                {isFinished ? '取消' : '仅更新比分'}
              </AppButton>
              <AppButton
                variant='primary'
                size='md'
                disabled={isDraftTied}
                onClick={() => void handleApplyQuickScore(true)}
              >
                确认完赛
              </AppButton>
            </View>
          </SurfaceCard>
        )}

        {/* 速结预设 */}
        {quickFinishOpen && (
          <SurfaceCard className='p-3.5 flex items-center justify-between gap-2 sheet-up'>
            <Text className='text-[12px] font-bold text-court-muted flex-shrink-0'>一键完赛</Text>
            <View className='flex items-center gap-2'>
              <PillTag size='md' tone='brand' onClick={() => void handleQuickFinish('A')}>
                左 {pointsPerGame}:{losePts}
              </PillTag>
              <PillTag size='md' tone='default' onClick={() => void handleQuickFinish('B')}>
                右 {losePts}:{pointsPerGame}
              </PillTag>
            </View>
          </SurfaceCard>
        )}

        {/* 换搭档确认 */}
        {swapConfirmOpen && canSwapPartners && (
          <SurfaceCard className='p-4 flex flex-col gap-3 sheet-up'>
            <View className='flex flex-col gap-1'>
              <Text className='block text-[13px] font-bold text-court-ink'>互换本场搭档？</Text>
              <Text className='block text-[12px] text-court-muted truncate'>
                {`${match.teamA[0].name} / ${match.teamB[1].name}  vs  ${match.teamB[0].name} / ${match.teamA[1].name}`}
              </Text>
            </View>
            <View className='grid grid-cols-2 gap-2'>
              <AppButton variant='secondary' size='sm' onClick={() => setSwapConfirmOpen(false)}>
                取消
              </AppButton>
              <AppButton variant='primary' size='sm' onClick={handleConfirmSwapPartners}>
                确认互换
              </AppButton>
            </View>
          </SurfaceCard>
        )}

        {lastSwappedMatchId === match.id && !swapConfirmOpen && (
          <View className='px-3.5 py-2.5 rounded-control bg-accent-blueSoft border border-blue-200/70 flex items-center justify-between gap-2'>
            <Text className='text-[12px] font-semibold text-accent-blue'>已互换本场搭档</Text>
            <View
              onClick={() => {
                if (tournamentStore.swapMatchPartners(match.id)) {
                  setLastSwappedMatchId(null);
                  toastStore.show({ message: '已还原原搭档', tone: 'info', durationMs: 1800 });
                }
              }}
              className='h-[28px] px-2.5 rounded-full bg-white flex items-center gap-1 tap-pill'
            >
              <RotateCcw size={12} color={COLORS.accent.blue} strokeWidth={2.2} />
              <Text className='text-[12px] font-bold text-accent-blue leading-none'>撤销</Text>
            </View>
          </View>
        )}

        {/* 替补面板 */}
        {subOpen && (
          <SurfaceCard className='p-4 flex flex-col gap-3 sheet-up'>
            <View className='flex items-center justify-between gap-2'>
              <Text className='text-[13px] font-bold text-court-ink'>现场替补</Text>
              <View className='flex items-center gap-1.5'>
                {(['single_match', 'all_unfinished'] as SubstitutionScope[]).map((sc) => (
                  <PillTag
                    key={sc}
                    size='sm'
                    tone={subScope === sc ? 'brand' : 'default'}
                    active={subScope === sc}
                    onClick={() => setSubScope(sc)}
                  >
                    {sc === 'single_match' ? '仅本场' : '全部未完赛'}
                  </PillTag>
                ))}
              </View>
            </View>
            <View className='flex flex-col gap-1.5'>
              <Text className='block text-[12px] text-court-muted'>离场</Text>
              <View className='flex flex-wrap gap-1.5'>
                {onCourtPlayers.map((p) => (
                  <PillTag
                    key={p.id}
                    size='sm'
                    tone={activeOutId === p.id ? 'rose' : 'default'}
                    active={activeOutId === p.id}
                    onClick={() => setSelectedOutId(p.id)}
                  >
                    {p.name}
                  </PillTag>
                ))}
              </View>
            </View>
            <View className='flex flex-col gap-1.5'>
              <Text className='block text-[12px] text-court-muted'>替补上场</Text>
              {benchPlayers.length > 0 ? (
                <View className='flex flex-wrap gap-1.5'>
                  {benchPlayers.map((bp) => (
                    <PillTag
                      key={bp.id}
                      size='sm'
                      tone='brand'
                      onClick={() => handleSubstitute(activeOutId, bp.id)}
                    >
                      + {bp.name}
                    </PillTag>
                  ))}
                </View>
              ) : (
                <Text className='text-[12px] text-court-muted'>暂无可用替补</Text>
              )}
            </View>
          </SurfaceCard>
        )}

        {/* 上/下一场快速切换 */}
        <View className='flex items-center justify-between gap-2 pt-1'>
          <View
            onClick={prevMatch ? () => goToMatch(prevMatch.id) : undefined}
            className={`h-[38px] px-3 rounded-full bg-white flex items-center gap-1 shadow-card ${
              prevMatch ? 'tap-pill' : 'opacity-35 pointer-events-none'
            }`}
          >
            <ChevronLeft size={14} color={COLORS.court.ink} strokeWidth={2.2} />
            <Text className='text-[12px] font-semibold text-court-ink leading-none'>上一场</Text>
          </View>
          <Text className='text-[12px] font-semibold text-court-muted tabular-nums'>
            第 {currentMatchIndex + 1} / {orderedMatches.length} 场
          </Text>
          <View
            onClick={nextAdjacentMatch ? () => goToMatch(nextAdjacentMatch.id) : undefined}
            className={`h-[38px] px-3 rounded-full bg-white flex items-center gap-1 shadow-card ${
              nextAdjacentMatch ? 'tap-pill' : 'opacity-35 pointer-events-none'
            }`}
          >
            <Text className='text-[12px] font-semibold text-court-ink leading-none'>下一场</Text>
            <ChevronRight size={14} color={COLORS.court.ink} strokeWidth={2.2} />
          </View>
        </View>
      </View>

      <StickyActionBar>
        {isFinished ? (
          <View className='flex items-center gap-2.5'>
            <AppButton
              variant='ghost'
              size='md'
              className='flex-1'
              onClick={() => Taro.navigateBack({ fail: () => Taro.redirectTo({ url: '/pages/match/index' }) })}
            >
              返回赛程
            </AppButton>
            {nextPendingMatch && (
              <AppButton
                variant='primary'
                size='md'
                primaryCta
                className='flex-1'
                onClick={() => goToMatch(nextPendingMatch.id)}
              >
                录下一场
              </AppButton>
            )}
          </View>
        ) : (
          <AppButton
            variant='primary'
            size='md'
            block
            primaryCta
            loading={submitting}
            onClick={() => void handleFinishMatch()}
          >
            {isTied
              ? '分出胜负后提交'
              : nextPendingMatch
              ? '提交并录下一场'
              : '提交并完赛'}
          </AppButton>
        )}
      </StickyActionBar>
      <TopToastHost />
    </View>
  );
}
