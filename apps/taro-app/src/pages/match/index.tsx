import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CustomWrapper, ScrollView, Text, View } from '@tarojs/components';
import Taro, {
  useDidHide,
  useDidShow,
  useRouter,
  useShareAppMessage,
  useShareTimeline,
  useUnload
} from '@tarojs/taro';
import {
  ChevronRight,
  CircleCheck,
  LocateFixed,
  SlidersHorizontal,
  Users
} from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { SyncStatusBadge } from '@/components/SyncStatusBadge';
import { TopToastHost } from '@/components/TopToastHost';
import {
  AppButton,
  MetricTile,
  PillTag,
  SegmentTabs,
  SkeletonCard,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import {
  computeSquadTotals,
  computeStandings,
  getRoundBenchPlayers,
  type DoublesMatch,
  type RosterPlayer
} from '@/core/rotation';
import { extractShareTournamentId } from '@/core/routeFallback';
import { analyzeScheduleFairness } from '@/core/scheduleFairness';
import { buildTournamentSharePayload } from '@/core/shareDefaults';
import { copyTextWithToast } from '@/platform/clipboard';
import {
  cloudFinishTournament,
  fetchTournamentDetail,
  isH5Preview
} from '@/platform/cloud';
import { getSafeWindowMetrics } from '@/platform/windowMetrics';
import { toastStore } from '@/store/toastStore';
import {
  buildShareReportText,
  tournamentStore,
  useActiveTournament
} from '@/store/tournamentStore';
import { COLORS } from '../../theme/tokens';

function formatPointDiff(diff: number): string {
  return diff > 0 ? `+${diff}` : `${diff}`;
}

function confirmModal(options: {
  title: string;
  content: string;
  confirmText?: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    Taro.showModal({
      title: options.title,
      content: options.content,
      confirmText: options.confirmText || '确认',
      success: (res) => resolve(Boolean(res.confirm)),
      fail: () => resolve(false)
    });
  });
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
      <Text className='text-[14px] font-bold text-court-ink truncate'>{player.name}</Text>
      {align === 'right' && <View className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotCls}`} />}
    </View>
  );
}

interface ScheduleMatchRowProps {
  match: DoublesMatch;
  isFocus: boolean;
  onOpen: (matchId: string) => void;
}

/**
 * 紧凑型赛程卡片（仅展示状态、对阵、比分与入口，点击进入独立录分终端页 /pages/score/index）。
 * 只有当前焦点场次（或已有比分的进行中场次）才亮起高亮状态，其余待上场保持克制中性态。
 */
const ScheduleMatchRow = memo(function ScheduleMatchRow({
  match,
  isFocus,
  onOpen
}: ScheduleMatchRowProps) {
  const isFinished = match.status === 'finished';
  const hasStartedScore = !isFinished && (match.scoreA > 0 || match.scoreB > 0);
  const showScore = isFinished || hasStartedScore;
  const aWin = match.scoreA > match.scoreB;
  const bWin = match.scoreB > match.scoreA;

  const statusText = isFinished
    ? '已完赛'
    : hasStartedScore
    ? '录分中'
    : isFocus
    ? '当前场次'
    : '待上场';

  const pillCls = isFinished
    ? 'bg-court-soft text-court-muted'
    : hasStartedScore
    ? 'bg-brand-50 text-brand-700 border border-brand-200/80'
    : isFocus
    ? 'bg-brand-50 text-brand-600 border border-brand-200/70'
    : 'bg-court-soft/80 text-court-secondary';

  return (
    <CustomWrapper>
      <View
        onClick={() => onOpen(match.id)}
        className={`rounded-card p-3.5 tap-card ${
          isFocus || hasStartedScore
            ? 'hero-obsidian-surface border border-brand-200/80'
            : 'card-jade-surface'
        }`}
      >
        <View className='flex items-center justify-between gap-2 mb-2.5'>
          <View className='flex items-center gap-2'>
            <View className='h-[22px] px-2.5 rounded-full bg-court-soft flex items-center justify-center'>
              <Text className='text-[11px] font-bold text-court-ink tabular-nums leading-none'>
                {match.court}号场
              </Text>
            </View>
            <Text className='text-[12px] font-medium text-court-muted tabular-nums'>
              第{match.round}轮
            </Text>
          </View>

          <View className='flex items-center gap-1.5 flex-shrink-0'>
            <View className={`h-[22px] px-2.5 rounded-full inline-flex items-center gap-1.5 ${pillCls}`}>
              {(hasStartedScore || isFocus) && (
                <View className='w-1.5 h-1.5 rounded-full bg-brand-500 live-dot' />
              )}
              <Text className='text-[11px] font-semibold leading-none whitespace-nowrap'>
                {statusText}
              </Text>
            </View>
            <ChevronRight size={14} color={COLORS.court.placeholder} strokeWidth={2} />
          </View>
        </View>

        <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2'>
          <View className='flex flex-col gap-1 min-w-0'>
            <PlayerChip player={match.teamA[0]} align='left' />
            <PlayerChip player={match.teamA[1]} align='left' />
          </View>

          {showScore ? (
            <View className='px-3 py-1 rounded-[12px] bg-court-soft/80 flex items-center justify-center gap-1.5'>
              <Text
                className={`text-[20px] font-black tabular-nums leading-none ${
                  aWin ? 'text-brand-600' : bWin && isFinished ? 'text-court-muted/65' : 'text-court-ink'
                }`}
              >
                {match.scoreA}
              </Text>
              <Text className='text-[13px] font-bold text-court-muted/45 leading-none'>:</Text>
              <Text
                className={`text-[20px] font-black tabular-nums leading-none ${
                  bWin ? 'text-brand-600' : aWin && isFinished ? 'text-court-muted/65' : 'text-court-ink'
                }`}
              >
                {match.scoreB}
              </Text>
            </View>
          ) : (
            <View className='px-2.5 py-1 flex items-center justify-center'>
              <Text className='text-[12px] font-extrabold text-court-placeholder tracking-wider'>
                VS
              </Text>
            </View>
          )}

          <View className='flex flex-col gap-1 min-w-0'>
            <PlayerChip player={match.teamB[0]} align='right' />
            <PlayerChip player={match.teamB[1]} align='right' />
          </View>
        </View>

        {!isFinished && (isFocus || hasStartedScore) && (
          <View className='mt-2.5 pt-2 border-t border-court-line/60 flex items-center justify-between'>
            <Text className='text-[11px] font-medium text-court-muted'>
              {hasStartedScore ? '点击继续现场录分' : '下一场待录，点击进入录分台'}
            </Text>
            <Text className='text-[12px] font-bold text-brand-600'>
              {hasStartedScore ? '继续录分' : '去录分'}
            </Text>
          </View>
        )}
      </View>
    </CustomWrapper>
  );
});

export default function MatchPage() {
  const router = useRouter();
  const tournament = useActiveTournament();
  const initialTab = router.params?.tab === 'standings' ? 'standings' : 'schedule';
  const [tab, setTab] = useState<'schedule' | 'standings'>(initialTab);
  const [roundFilter, setRoundFilter] = useState<'all' | 'pending' | number>('all');
  const [courtFilter, setCourtFilter] = useState<'all' | number>('all');
  const [finishing, setFinishing] = useState(false);
  const [routeLoadState, setRouteLoadState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [routeLoadError, setRouteLoadError] = useState('');

  const finishingRef = useRef(false);
  const initialLoadedRef = useRef(false);
  const routeFetchSeqRef = useRef(0);
  const autoScrolledTournamentRef = useRef<string | null>(null);

  const h5 = isH5Preview();
  const navTop = useMemo(() => getSafeWindowMetrics().totalTopHeight, []);
  const routeTargetId = useMemo(
    () => extractShareTournamentId(router.params as Record<string, unknown>),
    [router.params]
  );

  const needsRouteHydration =
    !h5 &&
    Boolean(routeTargetId) &&
    tournament.id !== routeTargetId &&
    tournament.cloudId !== routeTargetId;

  useEffect(() => {
    if (router.params?.tab === 'standings') {
      setTab('standings');
    }
  }, [router.params?.tab]);

  const loadRouteTournament = useCallback(async (targetId: string) => {
    const cleanId = String(targetId || '').trim();
    if (!cleanId) return;
    const seq = ++routeFetchSeqRef.current;
    setRouteLoadState('loading');
    setRouteLoadError('');
    try {
      const detail = await fetchTournamentDetail(cleanId);
      if (seq !== routeFetchSeqRef.current) return;
      if (detail) {
        tournamentStore.hydrateFromCloudDoc(detail);
        setRouteLoadState('idle');
      } else {
        setRouteLoadState('error');
        setRouteLoadError('未能加载该球局，请检查网络或稍后重试');
      }
    } catch {
      if (seq !== routeFetchSeqRef.current) return;
      setRouteLoadState('error');
      setRouteLoadError('网络连接异常，请稍后重试');
    }
  }, []);

  useEffect(() => {
    if (needsRouteHydration && routeTargetId) {
      void loadRouteTournament(routeTargetId);
      return;
    }
    setRouteLoadState('idle');
    setRouteLoadError('');
  }, [needsRouteHydration, routeTargetId, loadRouteTournament]);

  useDidShow(() => {
    if (!initialLoadedRef.current) {
      initialLoadedRef.current = true;
      return;
    }
    if (h5 || finishingRef.current) return;
    const snap = tournamentStore.getState();
    const expectedTournamentId = snap.id;
    const cloudId = snap.cloudId || routeTargetId;
    if (!cloudId) return;
    void fetchTournamentDetail(cloudId).then((detail) => {
      if (!detail || finishingRef.current) return;
      if (expectedTournamentId && tournamentStore.getState().id !== expectedTournamentId) {
        return;
      }
      tournamentStore.hydrateFromCloudDoc(detail);
    });
  });

  useDidHide(() => {
    tournamentStore.flushPersist();
  });

  useUnload(() => {
    tournamentStore.flushPersist();
  });

  useEffect(() => {
    setRoundFilter('all');
    setCourtFilter('all');
    autoScrolledTournamentRef.current = null;
  }, [tournament.id]);

  const roundNumbers = useMemo(() => {
    const set = new Set<number>();
    tournament.matches.forEach((m) => set.add(m.round));
    return Array.from(set).sort((a, b) => a - b);
  }, [tournament.matches]);

  const courtNumbers = useMemo(() => {
    const set = new Set<number>();
    tournament.matches.forEach((m) => set.add(m.court));
    return Array.from(set).sort((a, b) => a - b);
  }, [tournament.matches]);

  const showCourtFilter = tournament.courtCount > 1 && courtNumbers.length > 1;

  // 定位当前焦点场次：优先已有比分的未完赛局，其次第一个待录分局
  const focusMatch = useMemo(() => {
    const activeStarted = tournament.matches.find(
      (m) => m.status !== 'finished' && (m.scoreA > 0 || m.scoreB > 0)
    );
    if (activeStarted) return activeStarted;
    return tournament.matches.find((m) => m.status !== 'finished') || null;
  }, [tournament.matches]);

  const visibleMatches = useMemo(() => {
    return tournament.matches.filter((m) => {
      if (roundFilter === 'pending' && m.status === 'finished') return false;
      if (typeof roundFilter === 'number' && m.round !== roundFilter) return false;
      if (typeof courtFilter === 'number' && m.court !== courtFilter) return false;
      return true;
    });
  }, [tournament.matches, roundFilter, courtFilter]);

  const groupedRounds = useMemo(() => {
    const map = new Map<number, DoublesMatch[]>();
    visibleMatches.forEach((m) => {
      const list = map.get(m.round) || [];
      list.push(m);
      map.set(m.round, list);
    });
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [visibleMatches]);

  const finishedCount = useMemo(
    () => tournament.matches.filter((m) => m.status === 'finished').length,
    [tournament.matches]
  );

  const standings = useMemo(
    () => (tab === 'standings' ? computeStandings(tournament.players, tournament.matches) : []),
    [tab, tournament.players, tournament.matches]
  );

  const fairness = useMemo(
    () => (tab === 'standings' ? analyzeScheduleFairness(tournament.players, tournament.matches) : null),
    [tab, tournament.players, tournament.matches]
  );

  const squadTotals = useMemo(
    () => (tournament.mode === 'squad_doubles' ? computeSquadTotals(tournament.matches) : null),
    [tournament.mode, tournament.matches]
  );

  const hasStandingsRecord =
    tab === 'standings' &&
    finishedCount > 0 &&
    standings.some((row) => row.wins > 0 || row.losses > 0);

  const podiumRows = useMemo(() => {
    if (tab !== 'standings' || !hasStandingsRecord || standings.length === 0) return [];
    if (standings.length >= 3) {
      return [
        { row: standings[1], rank: 2 as const },
        { row: standings[0], rank: 1 as const },
        { row: standings[2], rank: 3 as const }
      ];
    }
    return standings.map((row, idx) => ({ row, rank: (idx + 1) as 1 | 2 | 3 }));
  }, [tab, hasStandingsRecord, standings]);

  const scrollToCurrentMatch = useCallback(
    (attempt = 0) => {
      if (!focusMatch) return;
      if (process.env.TARO_ENV === 'h5' && typeof document !== 'undefined') {
        const target =
          document.getElementById('current-match-focus') ||
          document.getElementById('current-round-focus');
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }
      try {
        const query = Taro.createSelectorQuery();
        query.select('#current-match-focus').boundingClientRect();
        query.select('#current-round-focus').boundingClientRect();
        query.selectViewport().scrollOffset();
        query.exec((res) => {
          const matchRect = res?.[0] as { top?: number } | null;
          const roundRect = res?.[1] as { top?: number } | null;
          const vp = res?.[2] as { scrollTop?: number } | null;
          const rect = roundRect || matchRect;
          if (!rect || typeof rect.top !== 'number') {
            if (attempt < 2) {
              setTimeout(() => scrollToCurrentMatch(attempt + 1), 180);
            }
            return;
          }
          const currentTop = typeof vp?.scrollTop === 'number' ? vp.scrollTop : 0;
          // 预留 SafeNavBar + 吸顶 SegmentTabs（约 104px），避免滚到顶栏遮挡后方
          const targetTop = Math.max(0, Math.round(rect.top + currentTop - navTop - 104));
          Taro.pageScrollTo({
            scrollTop: targetTop,
            duration: 240
          });
        });
      } catch {
        try {
          Taro.pageScrollTo({
            selector: '#current-round-focus',
            duration: 240
          });
        } catch {
          // ignore
        }
      }
    },
    [focusMatch, navTop]
  );

  // 对齐线上版：首次进入赛程且数据就绪后，自动定位到当前轮次/场次（仅触发一次，不抢用户滚动）
  useEffect(() => {
    if (
      tab !== 'schedule' ||
      needsRouteHydration ||
      routeLoadState !== 'idle' ||
      !focusMatch ||
      !tournament.id ||
      roundFilter !== 'all' ||
      courtFilter !== 'all' ||
      autoScrolledTournamentRef.current === tournament.id
    ) {
      return;
    }
    const isFirstMatch = tournament.matches[0]?.id === focusMatch.id;
    autoScrolledTournamentRef.current = tournament.id;
    if (isFirstMatch) return;
    const timer = setTimeout(() => {
      if (typeof Taro.nextTick === 'function') {
        Taro.nextTick(() => scrollToCurrentMatch(0));
      } else {
        scrollToCurrentMatch(0);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [
    tab,
    needsRouteHydration,
    routeLoadState,
    focusMatch,
    tournament.id,
    tournament.matches,
    roundFilter,
    courtFilter,
    scrollToCurrentMatch
  ]);

  const handleOpenScorePage = useCallback(
    (matchId: string) => {
      const idQuery = tournament.id ? `id=${encodeURIComponent(tournament.id)}&` : '';
      Taro.navigateTo({
        url: `/pages/score/index?${idQuery}matchId=${encodeURIComponent(matchId)}`
      });
    },
    [tournament.id]
  );

  const handleRetrySync = useCallback(async () => {
    const snap = tournamentStore.getState();
    const expectedTournamentId = snap.id;
    if (h5 || !snap.cloudId) return;
    tournamentStore.setSyncState('syncing', '拉取最新赛况...');
    const detail = await fetchTournamentDetail(snap.cloudId);
    if (tournamentStore.getState().id !== expectedTournamentId) return;
    if (detail) {
      tournamentStore.hydrateFromCloudDoc(detail);
      tournamentStore.setSyncState('synced', '已同步云端');
      toastStore.show({ message: '已刷新最新比分', tone: 'success' });
    } else {
      tournamentStore.setSyncState('error', '刷新失败·点此重试');
      toastStore.show({ message: '网络异常，请稍后重试', tone: 'error' });
    }
  }, [h5]);

  const handleAddExtraRound = useCallback(() => {
    const snap = tournamentStore.getState();
    if (snap.status === 'finished') return;
    if (Boolean(snap.cloudId)) {
      toastStore.show({ message: '云端赛事暂不支持赛中改阵', tone: 'info' });
      return;
    }
    const res = tournamentStore.addExtraRound();
    if (res.ok) {
      setRoundFilter('all');
      setCourtFilter('all');
      toastStore.show({ message: `已追加 ${res.added} 局新对局`, tone: 'success' });
    } else {
      toastStore.show({ message: res.error || '无法加赛', tone: 'error' });
    }
  }, []);

  const handleCopyReport = () => {
    const text = buildShareReportText(
      tournament,
      standings.length > 0 ? standings : undefined
    );
    copyTextWithToast(text, '战报已复制，可直接发群', 'success');
  };

  const handleFinishTournament = async () => {
    if (finishingRef.current || finishing) return;
    finishingRef.current = true;
    let loadingShown = false;
    try {
      const snap = tournamentStore.getState();
      const expectedTournamentId = snap.id;
      const total = snap.matches.length;
      const done = snap.matches.filter((m) => m.status === 'finished').length;
      const allFinished = total > 0 && done === total;

      if (allFinished && Boolean(snap.cloudId) && snap.syncStatus !== 'error') {
        tournamentStore.finishTournamentNow();
        tournamentStore.setSyncState('synced', '云端已归档');
        toastStore.show({ message: '已归档至历史战绩', tone: 'success' });
        setTab('standings');
        Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
        return;
      }

      if (!allFinished) {
        const pending = Math.max(0, total - done);
        const confirmed = await confirmModal({
          title: '确认提前归档',
          content: `还有 ${pending} 局未完赛，确认提前结束并归档本场赛事？`,
          confirmText: '确认归档'
        });
        if (!confirmed) return;
      }

      if (tournamentStore.getState().id !== expectedTournamentId) return;

      if (!h5 && snap.cloudId) {
        setFinishing(true);
        tournamentStore.setSyncState('syncing', '同步归档中...');
        Taro.showLoading({ title: '归档中...', mask: true });
        loadingShown = true;
        const res = await cloudFinishTournament({ tournamentId: snap.cloudId });
        if (tournamentStore.getState().id !== expectedTournamentId) return;
        if (res.ok) {
          tournamentStore.finishTournamentNow();
          tournamentStore.setSyncState('synced', '云端已归档');
          toastStore.show({ message: '已归档至历史战绩', tone: 'success' });
          setTab('standings');
          Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
        } else {
          tournamentStore.setSyncState('error', '归档失败·点此重试');
          toastStore.show({ message: res.error || '云端归档失败，请稍后重试', tone: 'error' });
        }
        return;
      }

      tournamentStore.finishTournamentNow();
      toastStore.show({ message: '已归档至历史战绩', tone: 'success' });
      setTab('standings');
      Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
    } finally {
      if (loadingShown) {
        Taro.hideLoading();
      }
      finishingRef.current = false;
      setFinishing(false);
    }
  };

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

  const isFiltered = roundFilter !== 'all' || courtFilter !== 'all';

  if (needsRouteHydration) {
    return (
      <View className='min-h-screen bg-court-bg pb-[96px]'>
        <SafeNavBar title='赛程与战绩' showBack />
        <View className='px-5 pt-4 flex flex-col gap-3.5'>
          {routeLoadState === 'error' ? (
            <SurfaceCard variant='hero' className='px-5 py-8 flex flex-col items-center gap-4 text-center'>
              <View className='w-12 h-12 rounded-full bg-rose-50 flex items-center justify-center'>
                <SlidersHorizontal size={20} color={COLORS.accent.rose} strokeWidth={2} />
              </View>
              <View className='flex flex-col gap-1'>
                <Text className='block text-[16px] font-bold text-court-ink'>加载球局失败</Text>
                <Text className='block text-[13px] text-court-muted'>
                  {routeLoadError || '请检查网络连接后重试'}
                </Text>
              </View>
              <View className='w-full flex items-center gap-2.5 pt-1'>
                <AppButton
                  variant='ghost'
                  size='md'
                  className='flex-1'
                  onClick={() => Taro.reLaunch({ url: '/pages/home/index' })}
                >
                  回首页
                </AppButton>
                <AppButton
                  variant='primary'
                  size='md'
                  primaryCta
                  className='flex-1'
                  onClick={() => {
                    if (routeTargetId) void loadRouteTournament(routeTargetId);
                  }}
                >
                  重新加载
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
    <View className='min-h-screen bg-court-bg pb-[124px]'>
      <SafeNavBar title='赛程与战绩' showBack />

      <View
        style={{ top: `${navTop}px` }}
        className='sticky z-30 ios-glass-subbar px-5 pt-2 pb-2.5 flex flex-col gap-2.5'
      >
        <View className='flex items-center justify-between px-0.5 gap-2'>
          <Text className='text-[12px] font-semibold text-court-muted truncate tabular-nums'>
            {tournament.modeLabel} · {tournament.courtCount}片场地 · {finishedCount}/{tournament.matches.length}局 · {tournament.pointsPerGame}分制
          </Text>
          <View
            onClick={tournament.syncStatus === 'error' ? handleRetrySync : undefined}
            className={tournament.syncStatus === 'error' ? 'active:opacity-75' : ''}
          >
            <SyncStatusBadge status={tournament.syncStatus} message={tournament.syncMessage} />
          </View>
        </View>

        <SegmentTabs
          value={tab}
          onChange={(nextTab) => {
            setTab(nextTab);
            Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
          }}
          options={[
            { key: 'schedule', label: `现场赛程 (${tournament.matches.length})` },
            { key: 'standings', label: '实时战绩榜' }
          ]}
        />
      </View>

      <View className='px-5 pt-3.5 flex flex-col gap-3.5'>
        {squadTotals && (
          <SurfaceCard className='p-3.5 flex items-center justify-between'>
            <View className='text-left'>
              <Text className='block text-[12px] font-bold text-accent-rose'>红队</Text>
              <Text className='block text-[22px] font-black text-court-ink tabular-nums'>
                {squadTotals.winsA} 胜
              </Text>
              <Text className='block text-[12px] text-court-muted tabular-nums'>
                总得分 {squadTotals.pointsA}
              </Text>
            </View>
            <PillTag size='sm' tone='muted'>红蓝对抗</PillTag>
            <View className='text-right'>
              <Text className='block text-[12px] font-bold text-accent-blue'>蓝队</Text>
              <Text className='block text-[22px] font-black text-court-ink tabular-nums'>
                {squadTotals.winsB} 胜
              </Text>
              <Text className='block text-[12px] text-court-muted tabular-nums'>
                总得分 {squadTotals.pointsB}
              </Text>
            </View>
          </SurfaceCard>
        )}

        {tab === 'schedule' ? (
          <View className='flex flex-col gap-3.5'>
            {/* 顶部当前场次快捷入口卡（对齐线上版 Hero 下一步指引） */}
            {tournament.status !== 'finished' && focusMatch && (
              <SurfaceCard variant='hero' className='p-3.5 flex items-center justify-between gap-2.5'>
                <View className='min-w-0 flex-1'>
                  <View className='flex items-center gap-1.5'>
                    <View className='w-1.5 h-1.5 rounded-full bg-brand-500 live-dot flex-shrink-0' />
                    <Text className='text-[12px] font-bold text-brand-700 tabular-nums truncate'>
                      当前待录：第{focusMatch.round}轮 · {focusMatch.court}号场
                    </Text>
                  </View>
                  <Text className='block mt-1 text-[12px] text-court-muted truncate'>
                    {`${focusMatch.teamA.map((p) => p.name).filter(Boolean).join('/')}  vs  ${focusMatch.teamB.map((p) => p.name).filter(Boolean).join('/')}`}
                  </Text>
                </View>
                <View className='flex items-center gap-1.5 flex-shrink-0'>
                  <View
                    onClick={() => {
                      setRoundFilter('all');
                      setCourtFilter('all');
                      setTimeout(scrollToCurrentMatch, 60);
                    }}
                    className='w-[34px] h-[34px] rounded-full bg-court-soft flex items-center justify-center tap-pill'
                  >
                    <LocateFixed size={15} color={COLORS.court.secondary} strokeWidth={2} />
                  </View>
                  <PillTag
                    size='md'
                    tone='brand'
                    active
                    onClick={() => handleOpenScorePage(focusMatch.id)}
                  >
                    {focusMatch.scoreA > 0 || focusMatch.scoreB > 0 ? '继续录分' : '去录分'}
                  </PillTag>
                </View>
              </SurfaceCard>
            )}

            {tournament.status !== 'finished' &&
              tournament.matches.length > 0 &&
              finishedCount === tournament.matches.length && (
                <SurfaceCard variant='hero' className='p-3.5 flex items-center justify-between gap-2.5 sheet-up'>
                  <View className='min-w-0 flex-1'>
                    <Text className='block text-[13px] font-extrabold text-brand-700 tabular-nums'>
                      全部 {tournament.matches.length} 局已完赛
                    </Text>
                  </View>
                  <PillTag active tone='brand' size='md' onClick={handleFinishTournament}>
                    归档看榜
                  </PillTag>
                </SurfaceCard>
              )}

            {tournament.status === 'finished' && (
              <SurfaceCard variant='hero' className='p-3.5 flex items-center justify-between gap-2 reveal reveal-1'>
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[13px] font-extrabold text-brand-700'>
                    本场已归档至历史战绩
                  </Text>
                </View>
                <PillTag
                  size='md'
                  tone='brand'
                  onClick={() =>
                    Taro.navigateTo({
                      url: `/pages/history-detail/index?id=${encodeURIComponent(tournament.id)}`
                    })
                  }
                >
                  看档案
                </PillTag>
              </SurfaceCard>
            )}

            {tournament.matches.length > 0 && (
              <View className='flex flex-col gap-2'>
                <ScrollView
                  scrollX
                  enableFlex
                  enhanced
                  showScrollbar={false}
                  className='w-full whitespace-nowrap no-scrollbar scroll-fade-right'
                >
                  <View className='inline-flex items-center gap-1.5 pr-8 pb-0.5 flex-shrink-0 w-max'>
                    <PillTag
                      size='sm'
                      active={roundFilter === 'all'}
                      onClick={() => setRoundFilter('all')}
                    >
                      全部 ({tournament.matches.length})
                    </PillTag>
                    <PillTag
                      size='sm'
                      active={roundFilter === 'pending'}
                      onClick={() => setRoundFilter('pending')}
                    >
                      待录分 ({tournament.matches.length - finishedCount})
                    </PillTag>
                    {roundNumbers.map((r) => (
                      <PillTag
                        key={r}
                        size='sm'
                        active={roundFilter === r}
                        onClick={() => setRoundFilter(r)}
                      >
                        第{r}轮
                      </PillTag>
                    ))}
                  </View>
                </ScrollView>

                {showCourtFilter && (
                  <ScrollView
                    scrollX
                    enableFlex
                    enhanced
                    showScrollbar={false}
                    className='w-full whitespace-nowrap no-scrollbar scroll-fade-right'
                  >
                    <View className='inline-flex items-center gap-1.5 pr-8 pb-0.5 flex-shrink-0 w-max'>
                      <PillTag
                        size='sm'
                        tone='brand'
                        active={courtFilter === 'all'}
                        onClick={() => setCourtFilter('all')}
                      >
                        全部场地
                      </PillTag>
                      {courtNumbers.map((c) => (
                        <PillTag
                          key={c}
                          size='sm'
                          tone='brand'
                          active={courtFilter === c}
                          onClick={() => setCourtFilter(courtFilter === c ? 'all' : c)}
                        >
                          {c}号场
                        </PillTag>
                      ))}
                    </View>
                  </ScrollView>
                )}
              </View>
            )}

            {groupedRounds.length === 0 ? (
              <SurfaceCard className='px-5 py-8 flex flex-col items-center justify-center gap-3 text-center'>
                <View className='w-11 h-11 rounded-full bg-court-soft flex items-center justify-center'>
                  {roundFilter === 'pending' && courtFilter === 'all' ? (
                    <CircleCheck size={20} color={COLORS.brand[500]} strokeWidth={2} />
                  ) : (
                    <SlidersHorizontal size={18} color={COLORS.court.muted} strokeWidth={2} />
                  )}
                </View>
                <Text className='block text-[14px] font-bold text-court-ink'>
                  {!isFiltered
                    ? '暂无赛程对局'
                    : roundFilter === 'pending' && courtFilter === 'all'
                    ? '当前全部对局均已完赛'
                    : '当前筛选下暂无对局'}
                </Text>
                {isFiltered && (
                  <PillTag
                    active
                    tone='brand'
                    size='md'
                    onClick={() => {
                      setRoundFilter('all');
                      setCourtFilter('all');
                    }}
                  >
                    显示全部对局
                  </PillTag>
                )}
              </SurfaceCard>
            ) : (
              groupedRounds.map(([roundNum, matchesInRound]) => {
                const isCurrentRound = focusMatch?.round === roundNum;
                const benchPlayers = getRoundBenchPlayers(
                  tournament.players,
                  tournament.matches,
                  roundNum
                );
                return (
                  <View
                    key={roundNum}
                    id={isCurrentRound ? 'current-round-focus' : undefined}
                    className='flex flex-col gap-2.5'
                  >
                    <View className='flex items-center justify-between px-1 pt-1'>
                      <View className='flex items-center gap-2'>
                        <Text className='text-[14px] font-extrabold text-court-ink tabular-nums'>
                          第 {roundNum} 轮
                        </Text>
                        {isCurrentRound && (
                          <View className='h-[20px] px-2 rounded-full bg-brand-50 flex items-center'>
                            <Text className='text-[10px] font-bold text-brand-700 leading-none'>
                              当前轮次
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text className='text-[12px] font-medium text-court-muted tabular-nums'>
                        {matchesInRound.length} 场
                      </Text>
                    </View>

                    {matchesInRound.map((m) => (
                      <View
                        key={`${tournament.id}_${m.id}`}
                        id={focusMatch?.id === m.id ? 'current-match-focus' : undefined}
                      >
                        <ScheduleMatchRow
                          match={m}
                          isFocus={focusMatch?.id === m.id}
                          onOpen={handleOpenScorePage}
                        />
                      </View>
                    ))}

                    {benchPlayers.length > 0 && (
                      <View className='px-3 py-1.5 rounded-full bg-white/75 flex items-center gap-2'>
                        <Users size={12} color={COLORS.court.muted} strokeWidth={2} />
                        <Text className='text-[11px] font-medium text-court-muted truncate'>
                          轮空：{benchPlayers.map((p) => p.name).join('、')}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })
            )}

            <View className='flex items-center gap-2.5 pt-1'>
              {tournament.status === 'finished' ? (
                <>
                  <AppButton
                    variant='secondary'
                    size='md'
                    className='flex-1'
                    onClick={() =>
                      Taro.navigateTo({
                        url: `/pages/history-detail/index?id=${encodeURIComponent(tournament.id)}`
                      })
                    }
                  >
                    查看完整复盘
                  </AppButton>
                  <AppButton
                    variant='ghost'
                    size='md'
                    className='w-[116px]'
                    onClick={() => {
                      setTab('standings');
                      Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
                    }}
                  >
                    看战绩榜
                  </AppButton>
                </>
              ) : (
                <>
                  <AppButton
                    variant='secondary'
                    size='md'
                    className='flex-1'
                    onClick={handleAddExtraRound}
                  >
                    + 加赛一轮
                  </AppButton>
                  <AppButton
                    variant='secondary'
                    size='md'
                    loading={finishing}
                    className='w-[116px]'
                    onClick={handleFinishTournament}
                  >
                    归档本场
                  </AppButton>
                </>
              )}
            </View>
          </View>
        ) : (
          <View className='flex flex-col gap-4 reveal reveal-1'>
            <SurfaceCard variant='hero' className='p-4 flex flex-col gap-3'>
              <View className='flex flex-col gap-1 min-w-0'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[14px] font-bold text-court-ink'>实时领奖台</Text>
                  <PillTag size='sm' tone='brand' onClick={handleCopyReport}>
                    复制战报发群
                  </PillTag>
                </View>
                <Text
                  className={`block text-[16px] font-extrabold text-court-ink truncate ${
                    /^[【（]/.test(tournament.name) ? '-indent-[0.35em]' : ''
                  }`}
                >
                  {tournament.name}
                </Text>
              </View>

              {podiumRows.length > 0 ? (
                <View className='grid grid-cols-3 gap-2 items-end pt-1'>
                  {podiumRows.map(({ row, rank }) => {
                    const diff = formatPointDiff(row.pointDiff);
                    return (
                      <View
                        key={row.player.id}
                        className={`rounded-control text-center ${
                          rank === 1
                            ? 'bg-white/90 border border-white shadow-card px-2.5 py-3.5 podium-rise-1'
                            : rank === 2
                            ? 'bg-white/60 border border-white/70 px-2 py-2.5 podium-rise-2'
                            : 'bg-white/60 border border-white/70 px-2 py-2.5 podium-rise-3'
                        }`}
                      >
                        <View
                          className={`w-6 h-6 mx-auto rounded-full flex items-center justify-center text-[11px] font-extrabold tabular-nums ${
                            rank === 1
                              ? 'rank-badge-1'
                              : rank === 2
                              ? 'rank-badge-2'
                              : 'rank-badge-3'
                          }`}
                        >
                          <Text className='tabular-nums leading-none'>{rank}</Text>
                        </View>
                        <Text className='block mt-1.5 text-[13px] font-extrabold text-court-ink truncate'>
                          {row.player.name}
                        </Text>
                        <Text className='block mt-0.5 text-[11px] font-semibold text-court-body tabular-nums whitespace-nowrap'>
                          {row.wins}胜{row.losses}负
                        </Text>
                        <Text
                          className={`block text-[11px] font-extrabold tabular-nums whitespace-nowrap ${
                            row.pointDiff > 0
                              ? 'text-brand-600'
                              : row.pointDiff < 0
                              ? 'text-court-secondary'
                              : 'text-court-muted'
                          }`}
                        >
                          {diff} 净胜
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View className='py-5 px-3 rounded-control bg-court-soft/70 text-center'>
                  <Text className='text-[13px] font-medium text-court-muted'>
                    完成首局录分后自动揭晓领奖台
                  </Text>
                </View>
              )}
            </SurfaceCard>

            <SurfaceCard className='overflow-hidden'>
              <View className='grid grid-cols-[44px_1fr_76px_60px] px-4 py-2.5 bg-court-soft text-[12px] font-bold text-court-muted'>
                <Text>排名</Text>
                <Text>球友</Text>
                <Text className='text-right'>胜负</Text>
                <Text className='text-right'>净胜分</Text>
              </View>
              {standings.map((row, idx) => (
                <View
                  key={row.player.id}
                  className='grid grid-cols-[44px_1fr_76px_60px] items-center px-4 py-3 border-b border-court-line/60 last:border-b-0'
                >
                  <Text
                    className={`text-[14px] font-black tabular-nums ${
                      idx === 0
                        ? 'text-accent-gold'
                        : idx === 1
                        ? 'text-court-secondary'
                        : idx === 2
                        ? 'text-accent-gold'
                        : 'text-court-muted'
                    }`}
                  >
                    #{idx + 1}
                  </Text>
                  <PlayerChip player={row.player} />
                  <Text className='text-right text-[13px] font-bold text-court-ink tabular-nums whitespace-nowrap'>
                    {row.wins}胜{row.losses}负
                  </Text>
                  <Text
                    className={`text-right text-[13px] font-extrabold tabular-nums whitespace-nowrap ${
                      row.pointDiff > 0
                        ? 'text-brand-600'
                        : row.pointDiff < 0
                        ? 'text-court-secondary'
                        : 'text-court-muted'
                    }`}
                  >
                    {formatPointDiff(row.pointDiff)}
                  </Text>
                </View>
              ))}
            </SurfaceCard>

            {fairness && (
              <SurfaceCard className='p-4 flex flex-col gap-3'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[14px] font-extrabold text-court-ink'>排阵公平度体检</Text>
                  <PillTag
                    size='sm'
                    tone={
                      fairness.fairnessGrade === '极佳'
                        ? 'brand'
                        : fairness.fairnessGrade === '良好'
                        ? 'blue'
                        : 'amber'
                    }
                  >
                    均衡度：{fairness.fairnessGrade}
                  </PillTag>
                </View>
                <View className='grid grid-cols-3 gap-2 text-center'>
                  <MetricTile label='出场极差' value={`±${fairness.loadGap}局`} />
                  <MetricTile label='最高连打' value={`${fairness.maxConsecutiveRounds}轮`} />
                  <MetricTile label='重复搭档' value={`${fairness.repeatedPartnerCount}次`} />
                </View>
                <View className='flex flex-wrap gap-1.5'>
                  {fairness.playerLoads.map((item) => (
                    <View
                      key={item.player.id}
                      className='h-[24px] px-2.5 rounded-full bg-court-soft inline-flex items-center max-w-full'
                    >
                      <Text className='text-[11px] text-court-body tabular-nums truncate leading-none'>
                        {item.player.name} · {item.scheduled}局
                      </Text>
                    </View>
                  ))}
                </View>
              </SurfaceCard>
            )}
          </View>
        )}
      </View>

      <StickyActionBar>
        <View className='flex items-center gap-2.5'>
          <AppButton
            variant='ghost'
            size='md'
            className='flex-1'
            onClick={() =>
              Taro.redirectTo({ url: `/pages/lobby/index?id=${encodeURIComponent(tournament.id)}` })
            }
          >
            调整名单
          </AppButton>
          <AppButton
            variant='primary'
            size='md'
            primaryCta
            className='flex-1'
            onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
          >
            赛后算 AA
          </AppButton>
        </View>
      </StickyActionBar>
      <TopToastHost />
    </View>
  );
}
