import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Input } from '@tarojs/components';
import Taro, {
  useDidShow,
  usePullDownRefresh,
  useRouter,
  useShareAppMessage,
  useShareTimeline
} from '@tarojs/taro';
import { ChevronRight, Droplets, KeyRound, Receipt, Trash2, WifiOff } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { FloatingTabBar } from '@/components/FloatingTabBar';
import {
  AppButton,
  EmptyState,
  ModalSheet,
  PillTag,
  SectionHeader,
  SkeletonCard,
  SurfaceCard
} from '@/components/ui';
import { computeProgressPercent } from '@/core/cloudNormalizer';
import { extractShareTournamentId } from '@/core/routeFallback';
import {
  buildDefaultAppSharePayload,
  buildTournamentSharePayload,
  isShareableCloudId
} from '@/core/shareDefaults';
import { parseInviteCode } from '@/core/shareInvite';
import {
  countTournamentStatuses,
  filterAndSortTournaments,
  type TournamentSortMode,
  type TournamentStatusFilter
} from '@/core/tournamentList';
import {
  cloudDeleteTournament,
  fetchMyTournaments,
  fetchTournamentDetail,
  getLastCloudFetchError,
  isH5Preview,
  type PreviewScenario,
  type TournamentSummary
} from '@/platform/cloud';
import { profileStore } from '@/store/profileStore';
import { tabBarStore, useTabBarState } from '@/store/tabBarStore';
import { tournamentStore } from '@/store/tournamentStore';
import { LaunchTabView } from '@/pages/launch/index';
import { StatsTabView } from '@/pages/stats/index';
import { COLORS, PLACEHOLDER_STYLE } from '../../theme/tokens';

const HOME_CLOUD_CACHE_KEY = 'badminton_v7_home_cloud_cache_v1';

interface HomeCloudCachePayload {
  openId: string;
  list: TournamentSummary[];
  updatedAt: number;
}

function resolveHomeCacheKey(openId: string): string {
  const clean = openId.trim();
  return clean ? `${HOME_CLOUD_CACHE_KEY}:${clean}` : HOME_CLOUD_CACHE_KEY;
}

function readHomeCloudCache(openId: string): TournamentSummary[] | null {
  try {
    const cleanOpenId = openId.trim();
    if (!cleanOpenId) return null;
    const raw = Taro.getStorageSync(resolveHomeCacheKey(cleanOpenId));
    if (!raw) return null;
    const parsed = (
      typeof raw === 'string' ? JSON.parse(raw) : raw
    ) as Partial<HomeCloudCachePayload>;
    if (!parsed || !Array.isArray(parsed.list) || parsed.list.length === 0) return null;
    const cachedOpenId = typeof parsed.openId === 'string' ? parsed.openId.trim() : '';
    if (cachedOpenId && cachedOpenId !== cleanOpenId) return null;
    return parsed.list;
  } catch {
    // ignore storage read/parse errors
  }
  return null;
}

function writeHomeCloudCache(openId: string, list: TournamentSummary[]): void {
  try {
    const cleanOpenId = openId.trim();
    if (!cleanOpenId) return;
    const payload: HomeCloudCachePayload = {
      openId: cleanOpenId,
      list,
      updatedAt: Date.now()
    };
    const serialized = JSON.stringify(payload);
    Taro.setStorageSync(resolveHomeCacheKey(cleanOpenId), serialized);
  } catch {
    // ignore storage write errors
  }
}

const STATUS_BADGE: Record<TournamentSummary['status'], { label: string; cls: string }> = {
  running: {
    label: '进行中',
    cls: 'bg-brand-50 text-brand-700 border-brand-200'
  },
  draft: {
    label: '待开赛',
    cls: 'bg-amber-50 text-amber-700 border-amber-200'
  },
  finished: {
    label: '已完赛',
    cls: 'bg-court-soft text-court-muted border-court-line'
  }
};

const FILTER_OPTIONS: Array<{ key: TournamentStatusFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'running', label: '进行中' },
  { key: 'draft', label: '待开赛' },
  { key: 'finished', label: '已完赛' }
];

const SORT_OPTIONS: Array<{ key: TournamentSortMode; label: string }> = [
  { key: 'updated', label: '最近更新' },
  { key: 'players', label: '按人数' },
  { key: 'status', label: '按状态' }
];

export default function HomePage() {
  const router = useRouter();
  const { selected: activeTab } = useTabBarState();
  const h5 = isH5Preview();
  const initialCacheRef = useRef<TournamentSummary[] | null>(
    h5 ? null : readHomeCloudCache(profileStore.getOpenId())
  );
  const [scenario, setScenario] = useState<PreviewScenario>('active');
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [items, setItems] = useState<TournamentSummary[]>(() => initialCacheRef.current || []);
  const [loading, setLoading] = useState<boolean>(
    () => !(initialCacheRef.current && initialCacheRef.current.length > 0)
  );
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<TournamentStatusFilter>('all');
  const [sortMode, setSortMode] = useState<TournamentSortMode>('updated');
  const [openingId, setOpeningId] = useState<string>('');
  const [statsRefreshNonce, setStatsRefreshNonce] = useState(0);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteInput, setInviteInput] = useState('');
  const [inviteError, setInviteError] = useState('');
  const mountedRef = useRef(false);
  const handledShareRef = useRef('');
  const deletingDraftRef = useRef(false);
  const prevTabRef = useRef(activeTab);

  const loadTournaments = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const list = await fetchMyTournaments(scenario);
        const err = getLastCloudFetchError();
        setFetchError(err);
        if (!err) {
          setItems(list);
          if (!h5) {
            writeHomeCloudCache(profileStore.getOpenId(), list);
          }
        } else if (!silent) {
          setItems(list);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [scenario, h5]
  );

  useEffect(() => {
    const hasWarmCache = Boolean(initialCacheRef.current && initialCacheRef.current.length > 0);
    initialCacheRef.current = null;
    void loadTournaments(hasWarmCache);
    mountedRef.current = true;
  }, [loadTournaments]);

  useEffect(() => {
    const prevTab = prevTabRef.current;
    prevTabRef.current = activeTab;
    if (prevTab !== 0 && activeTab === 0 && mountedRef.current) {
      void loadTournaments(true);
    }
  }, [activeTab, loadTournaments]);

  useDidShow(() => {
    if (!mountedRef.current) return;
    if (activeTab === 0) {
      void loadTournaments(true);
    } else if (activeTab === 2) {
      setStatsRefreshNonce((n) => n + 1);
    }
  });

  usePullDownRefresh(() => {
    if (activeTab === 0) {
      void loadTournaments(true).finally(() => {
        Taro.stopPullDownRefresh();
      });
      return;
    }
    if (activeTab === 2) {
      setStatsRefreshNonce((n) => n + 1);
      setTimeout(() => {
        Taro.stopPullDownRefresh();
      }, 450);
      return;
    }
    Taro.stopPullDownRefresh();
  });

  const activeMatch = items.find((item) => item.status === 'running') || items[0] || null;
  const statusCounts = useMemo(() => countTournamentStatuses(items), [items]);
  const visibleList = useMemo(
    () => filterAndSortTournaments(items, statusFilter, sortMode),
    [items, statusFilter, sortMode]
  );

  useShareAppMessage(() => {
    if (activeTab === 0 && activeMatch && isShareableCloudId(activeMatch.id)) {
      const payload = buildTournamentSharePayload({
        cloudId: activeMatch.id,
        title: activeMatch.name,
        status: activeMatch.status,
        playerCount: activeMatch.playerCount
      });
      return {
        title: payload.title,
        path: payload.path
      };
    }
    const fallback = buildDefaultAppSharePayload(activeTab);
    return {
      title: fallback.title,
      path: fallback.path
    };
  });

  useShareTimeline(() => {
    if (activeTab === 0 && activeMatch && isShareableCloudId(activeMatch.id)) {
      const payload = buildTournamentSharePayload({
        cloudId: activeMatch.id,
        title: activeMatch.name,
        status: activeMatch.status,
        playerCount: activeMatch.playerCount
      });
      return {
        title: payload.title,
        query: payload.timelineQuery
      };
    }
    const fallback = buildDefaultAppSharePayload(activeTab);
    return {
      title: fallback.title,
      query: fallback.timelineQuery
    };
  });

  const goLaunch = () => {
    tabBarStore.triggerSwitch(1);
    Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
  };
  const goLobby = (id?: string) =>
    Taro.navigateTo({ url: id ? `/pages/lobby/index?id=${encodeURIComponent(id)}` : '/pages/lobby/index' });
  const goMatch = (id?: string) =>
    Taro.navigateTo({ url: id ? `/pages/match/index?id=${encodeURIComponent(id)}` : '/pages/match/index' });

  const goTournament = async (t: TournamentSummary, forceTarget?: 'lobby' | 'match') => {
    if (openingId) return;
    if (!forceTarget && t.status === 'finished') {
      Taro.navigateTo({ url: `/pages/history-detail/index?id=${encodeURIComponent(t.id)}` });
      return;
    }

    if (!h5) {
      setOpeningId(t.id);
      Taro.showLoading({ title: '加载球局中...', mask: true });
      try {
        const detail = await fetchTournamentDetail(t.id);
        if (detail) {
          tournamentStore.hydrateFromCloudDoc(detail);
        } else {
          tournamentStore.loadTournamentSummaryIntoActive(t);
        }
      } finally {
        Taro.hideLoading();
        setOpeningId('');
      }
    } else {
      tournamentStore.loadTournamentSummaryIntoActive(t);
    }

    const target = forceTarget || (t.status === 'draft' ? 'lobby' : 'match');
    if (target === 'lobby') {
      goLobby(t.id);
    } else {
      goMatch(t.id);
    }
  };

  const handleDeleteDraft = (t: TournamentSummary) => {
    if (t.status !== 'draft' || deletingDraftRef.current) return;
    deletingDraftRef.current = true;
    Taro.showModal({
      title: '移除草稿球局',
      content: `确定移除「${t.name}」吗？`,
      confirmText: '移除',
      confirmColor: COLORS.accent.rose,
      success: (modalRes) => {
        if (!modalRes.confirm) {
          deletingDraftRef.current = false;
          return;
        }
        void (async () => {
          try {
            if (!h5 && isShareableCloudId(t.id)) {
              Taro.showLoading({ title: '正在移除...', mask: true });
              try {
                const res = await cloudDeleteTournament({ tournamentId: t.id });
                if (!res.ok) {
                  Taro.showToast({ title: res.error || '移除失败', icon: 'none' });
                  return;
                }
              } finally {
                Taro.hideLoading();
              }
            }
            tournamentStore.removeTournamentFromLocalCache(t.id);
            setItems((prev) => {
              const next = prev.filter((item) => item.id !== t.id);
              if (!h5) {
                writeHomeCloudCache(profileStore.getOpenId(), next);
              }
              return next;
            });
            if (!h5) {
              void loadTournaments(true);
            }
            Taro.showToast({ title: '已移除', icon: 'none' });
          } finally {
            deletingDraftRef.current = false;
          }
        })();
      },
      fail: () => {
        deletingDraftRef.current = false;
      }
    });
  };

  const handleOpenInviteModal = () => {
    setInviteInput('');
    setInviteError('');
    setInviteModalOpen(true);
  };

  const handleSubmitInviteCode = () => {
    const parsed = parseInviteCode(inviteInput);
    if (!parsed.ok || !parsed.tournamentId) {
      setInviteError(parsed.error || '未识别到有效球局编号');
      return;
    }
    setInviteModalOpen(false);
    setInviteInput('');
    setInviteError('');
    Taro.navigateTo({
      url: `/pages/share-entry/index?tournamentId=${encodeURIComponent(parsed.tournamentId)}`
    });
  };

  useEffect(() => {
    const decoded = extractShareTournamentId(router.params as Record<string, unknown> | undefined);
    if (!decoded || handledShareRef.current === decoded) return;
    handledShareRef.current = decoded;
    Taro.navigateTo({
      url: `/pages/share-entry/index?tournamentId=${encodeURIComponent(decoded)}`
    });
  }, [
    router.params?.shareCode,
    router.params?.tournamentId,
    router.params?.tid,
    router.params?.tournament_id,
    router.params?.id,
    router.params?.scene
  ]);

  const progressPct = activeMatch
    ? computeProgressPercent(activeMatch.finishedMatches, activeMatch.totalMatches)
    : 0;

  return (
    <View className='min-h-screen bg-court-bg'>
      <View style={{ display: activeTab === 1 ? 'block' : 'none' }}>
        <LaunchTabView embedded />
      </View>

      <View style={{ display: activeTab === 2 ? 'block' : 'none' }}>
        <StatsTabView embedded active={activeTab === 2} refreshNonce={statsRefreshNonce} />
      </View>

      <View
        style={{ display: activeTab === 0 ? 'block' : 'none' }}
        className='min-h-screen bg-court-bg pb-32'
      >
        <SafeNavBar
          title='羽球轮转助手'
          rightSlot={
            h5 ? (
              <View
                data-h5-scenario-toggle='true'
                onClick={() =>
                  setScenarioOpen((v) => {
                    const next = !v;
                    if (next) Taro.pageScrollTo({ scrollTop: 0, duration: 150 });
                    return next;
                  })
                }
                className='h-[28px] px-3 rounded-full ios-glass-pill inline-flex items-center justify-center tap-pill'
              >
                <Text className='text-court-body text-[12px] font-semibold leading-none whitespace-nowrap'>
                  {scenarioOpen ? '收起' : '演示'}
                </Text>
              </View>
            ) : null
          }
        />

        <View className='px-5 pt-3 flex flex-col gap-5'>
          {h5 && scenarioOpen && (
            <View className='sheet-up flex items-center justify-between px-3.5 py-2.5 rounded-card card-jade-surface'>
              <Text className='text-[12px] text-court-muted font-medium'>预览场景</Text>
              <View className='flex items-center gap-1.5'>
                {(['active', 'large', 'empty'] as PreviewScenario[]).map((key) => (
                  <PillTag
                    key={key}
                    size='sm'
                    active={scenario === key}
                    tone={scenario === key ? 'brand' : 'muted'}
                    onClick={() => {
                      setScenario(key);
                      setStatusFilter('all');
                      Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
                    }}
                  >
                    {key === 'active' ? '常规' : key === 'large' ? '24人大局' : '空态'}
                  </PillTag>
                ))}
              </View>
            </View>
          )}

          {/* Apple 瓷釉玉光旗舰焦点球局 Hero 卡（筛选具体状态时自动收起，列表直顶首屏） */}
          {loading ? (
            <View className='flex flex-col gap-3'>
              <SkeletonCard variant='hero' />
              <SkeletonCard variant='list' />
            </View>
          ) : activeMatch ? (
            statusFilter === 'all' ? (
              <SurfaceCard variant='hero-dark' className='p-5 relative overflow-hidden'>
                <View className='flex items-center justify-between gap-2'>
                  <View className='flex items-center gap-2'>
                    <View
                      className={`w-2 h-2 rounded-full ${
                        activeMatch.status === 'running'
                          ? 'bg-brand-500 live-dot'
                          : activeMatch.status === 'finished'
                          ? 'bg-court-muted'
                          : 'bg-accent-amber'
                      }`}
                    />
                    <Text className='text-[12px] font-semibold text-court-muted tracking-wide'>
                      当前焦点球局
                    </Text>
                  </View>
                  <PillTag
                    size='sm'
                    tone={
                      activeMatch.status === 'running'
                        ? 'brand'
                        : activeMatch.status === 'finished'
                        ? 'muted'
                        : 'amber'
                    }
                  >
                    {STATUS_BADGE[activeMatch.status].label}
                  </PillTag>
                </View>

                <Text
                  className={`block mt-3 text-[20px] font-extrabold text-court-ink leading-snug tracking-tight break-words ${
                    /^[【（]/.test(activeMatch.name) ? '-indent-[0.35em]' : ''
                  }`}
                >
                  {activeMatch.name}
                </Text>

                <Text className='block mt-1.5 text-[13px] font-medium text-court-muted tabular-nums'>
                  {[
                    activeMatch.modeLabel,
                    activeMatch.playerCount > 0 ? `${activeMatch.playerCount}人` : '',
                    activeMatch.courtCount > 0 ? `${activeMatch.courtCount}片场地` : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>

                <View className='mt-6'>
                  <View className='flex items-baseline justify-between mb-2.5'>
                    <Text className='text-[12px] text-court-muted font-medium'>进度</Text>
                    <View className='flex items-baseline gap-2'>
                      <Text className='text-[12px] font-semibold text-court-body tabular-nums'>
                        {activeMatch.totalMatches > 0
                          ? `${activeMatch.finishedMatches}/${activeMatch.totalMatches}局`
                          : '待开赛'}
                      </Text>
                      {activeMatch.totalMatches > 0 && (
                        <Text className='text-[20px] font-black text-brand-600 tabular-nums leading-none'>
                          {progressPct}%
                        </Text>
                      )}
                    </View>
                  </View>
                  <View className='h-[6px] rounded-full bg-court-soft overflow-hidden'>
                    <View
                      className='h-full rounded-full hero-progress-fill'
                      style={{ width: `${progressPct}%` }}
                    />
                  </View>
                </View>

                <View className='mt-5 flex items-center gap-2'>
                  <AppButton
                    variant='primary'
                    size='md'
                    primaryCta
                    className='flex-[1.25] min-w-0 !px-3.5'
                    onClick={() => void goTournament(activeMatch)}
                  >
                    {activeMatch.status === 'draft'
                      ? '进入大厅'
                      : activeMatch.status === 'finished'
                      ? '查看复盘'
                      : '进入赛程'}
                  </AppButton>
                  <AppButton
                    variant='secondary'
                    size='md'
                    className='flex-1 min-w-0 !px-3.5'
                    onClick={() =>
                      activeMatch.status === 'finished'
                        ? goLaunch()
                        : void goTournament(activeMatch, 'lobby')
                    }
                  >
                    {activeMatch.status === 'finished' ? '发起新局' : '名单大厅'}
                  </AppButton>
                </View>
              </SurfaceCard>
            ) : null
          ) : fetchError ? (
            <SurfaceCard className='p-6 flex flex-col items-center text-center gap-3'>
              <View className='w-11 h-11 rounded-full bg-court-soft flex items-center justify-center'>
                <WifiOff size={20} color={COLORS.court.muted} strokeWidth={1.85} />
              </View>
              <Text className='text-[15px] font-bold text-court-ink'>加载失败</Text>
              <Text className='text-[13px] text-court-muted'>{fetchError}</Text>
              <AppButton
                variant='primary'
                size='md'
                className='mt-1 !px-6'
                onClick={() => void loadTournaments(false)}
              >
                重新加载
              </AppButton>
            </SurfaceCard>
          ) : (
            <View className='flex flex-col gap-3'>
              <EmptyState
                title='还没有球局'
                actionLabel='快速发起第一场球'
                onAction={goLaunch}
              />
              <View className='flex items-center justify-center flex-wrap gap-2'>
                <PillTag
                  size='md'
                  tone='default'
                  onClick={() => Taro.navigateTo({ url: '/pages/water/index' })}
                >
                  <Droplets size={13} color={COLORS.brand[600]} strokeWidth={2} />
                  <Text className='text-[12px] font-semibold text-court-ink leading-none whitespace-nowrap'>
                    快速打水
                  </Text>
                </PillTag>
                <PillTag
                  size='md'
                  tone='default'
                  onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
                >
                  <Receipt size={13} color={COLORS.accent.blue} strokeWidth={2} />
                  <Text className='text-[12px] font-semibold text-court-ink leading-none whitespace-nowrap'>
                    费用 AA
                  </Text>
                </PillTag>
                <PillTag size='md' tone='default' onClick={handleOpenInviteModal}>
                  <KeyRound size={13} color={COLORS.brand[600]} strokeWidth={2} />
                  <Text className='text-[12px] font-semibold text-brand-600 leading-none whitespace-nowrap'>
                    口令入局
                  </Text>
                </PillTag>
              </View>
            </View>
          )}

          {/* 我的赛事 · iOS Inset Grouped List */}
          {items.length > 0 && (
            <View className='flex flex-col gap-3'>
              <SectionHeader
                title='我的赛事'
                right={
                  <View
                    onClick={handleOpenInviteModal}
                    className='px-2.5 py-1 rounded-full ios-glass-pill flex items-center gap-1 tap-pill'
                  >
                    <KeyRound size={12} color={COLORS.brand[600]} strokeWidth={2} />
                    <Text className='text-[12px] font-semibold text-brand-600 whitespace-nowrap'>
                      口令入局
                    </Text>
                  </View>
                }
              />

              {fetchError && (
                <View className='px-3.5 py-2.5 rounded-control bg-amber-50/90 border border-amber-200/80 flex items-center justify-between gap-2.5'>
                  <View className='flex items-center gap-2 min-w-0 flex-1'>
                    <WifiOff size={14} color={COLORS.accent.gold} strokeWidth={2} />
                    <Text className='text-[12px] font-medium text-amber-800 truncate'>
                      同步失败，当前展示本地缓存
                    </Text>
                  </View>
                  <View
                    onClick={() => void loadTournaments(false)}
                    className='h-[28px] px-2.5 rounded-full bg-white/95 border border-amber-200/90 flex items-center justify-center flex-shrink-0 tap-pill'
                  >
                    <Text className='text-[12px] font-semibold text-amber-800 leading-none whitespace-nowrap'>
                      重试
                    </Text>
                  </View>
                </View>
              )}

              {items.length > 1 && (
                <View className='flex flex-col gap-2'>
                  <ScrollView
                    scrollX
                    enhanced
                    enableFlex
                    showScrollbar={false}
                    className={`w-full whitespace-nowrap no-scrollbar ${
                      FILTER_OPTIONS.length > 4 ? 'scroll-fade-right' : ''
                    }`}
                  >
                    <View
                      className={`inline-flex items-center gap-1.5 pb-0.5 flex-shrink-0 w-max ${
                        FILTER_OPTIONS.length > 4 ? 'pr-8' : ''
                      }`}
                    >
                      {FILTER_OPTIONS.map((opt) => {
                        const active = statusFilter === opt.key;
                        const count = statusCounts[opt.key];
                        return (
                          <PillTag
                            key={opt.key}
                            size='sm'
                            active={active}
                            tone={active ? 'brand' : 'default'}
                            className='!px-2.5'
                            onClick={() => setStatusFilter(opt.key)}
                          >
                            {`${opt.label} ${count}`}
                          </PillTag>
                        );
                      })}
                    </View>
                  </ScrollView>

                  <View className='flex items-center justify-end gap-3'>
                    {SORT_OPTIONS.map((opt) => {
                      const active = sortMode === opt.key;
                      return (
                        <Text
                          key={opt.key}
                          onClick={() => setSortMode(opt.key)}
                          className={`text-[12px] whitespace-nowrap transition-colors ${
                            active ? 'font-bold text-brand-600' : 'font-medium text-court-muted'
                          }`}
                        >
                          {opt.label}
                        </Text>
                      );
                    })}
                  </View>
                </View>
              )}

              {visibleList.length === 0 ? (
                <SurfaceCard className='p-4 flex items-center justify-between gap-3'>
                  <Text className='text-[13px] text-court-muted'>暂无该状态球局</Text>
                  <Text
                    onClick={() => setStatusFilter('all')}
                    className='text-[13px] font-semibold text-brand-600 whitespace-nowrap'
                  >
                    全部
                  </Text>
                </SurfaceCard>
              ) : (
                <SurfaceCard className='overflow-hidden'>
                  {visibleList.map((t, idx) => {
                    const compactTime = String(t.updatedAtLabel || '')
                      .replace(/^(\d{2}-\d{2})\s+\d{2}:\d{2}$/, '$1')
                      .replace(/\s*已完赛$/, '');
                    const metaParts = [
                      t.modeLabel,
                      t.playerCount > 0 ? `${t.playerCount}人` : '',
                      t.status === 'running' && t.totalMatches > 0
                        ? `${t.finishedMatches}/${t.totalMatches}局`
                        : ''
                    ].filter(Boolean);
                    return (
                      <View
                        key={t.id}
                        onClick={() => void goTournament(t)}
                        onLongPress={t.status === 'draft' ? () => handleDeleteDraft(t) : undefined}
                        className={`px-4 py-3.5 flex flex-col gap-1.5 active:bg-court-soft/80 transition-colors ${
                          idx > 0 ? 'border-t border-court-line/70' : ''
                        }`}
                      >
                        <View className='flex items-center justify-between gap-2.5'>
                          <View className='flex items-center gap-2.5 min-w-0 flex-1'>
                            <View
                              className={`w-2 h-2 rounded-full flex-shrink-0 ${
                                t.status === 'running'
                                  ? 'bg-brand-500'
                                  : t.status === 'draft'
                                  ? 'bg-accent-amber'
                                  : 'bg-court-muted'
                              }`}
                            />
                            <Text
                              className={`block text-[15px] font-bold text-court-ink truncate min-w-0 flex-1 ${
                                /^[【（]/.test(t.name) ? '-indent-[0.35em]' : ''
                              }`}
                            >
                              {t.name}
                            </Text>
                          </View>
                          <View className='flex items-center gap-1.5 flex-shrink-0'>
                            {t.status === 'draft' && (
                              <View
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteDraft(t);
                                }}
                                className='w-11 h-11 -my-3 -mr-2 flex items-center justify-center flex-shrink-0'
                              >
                                <View className='w-7 h-7 rounded-full flex items-center justify-center active:bg-court-soft'>
                                  <Trash2 size={14} color={COLORS.court.placeholder} strokeWidth={1.85} />
                                </View>
                              </View>
                            )}
                            <Text
                              className={`text-[12px] font-semibold whitespace-nowrap ${
                                t.status === 'running'
                                  ? 'text-brand-600'
                                  : t.status === 'finished'
                                  ? 'text-court-muted'
                                  : 'text-accent-gold'
                              }`}
                            >
                              {STATUS_BADGE[t.status].label}
                            </Text>
                            <ChevronRight size={15} color={COLORS.court.placeholder} strokeWidth={2} />
                          </View>
                        </View>
                        <View className='pl-[18px] flex items-center justify-between gap-2 min-w-0'>
                          <Text className='text-[12px] text-court-muted tabular-nums truncate min-w-0 flex-1'>
                            {metaParts.join(' · ')}
                          </Text>
                          {compactTime ? (
                            <Text className='text-[11px] text-court-muted/80 tabular-nums flex-shrink-0 whitespace-nowrap'>
                              {compactTime}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
                </SurfaceCard>
              )}
            </View>
          )}
        </View>
      </View>

      <ModalSheet
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title='口令入局'
        variant='fade'
      >
        <View className='flex flex-col gap-3'>
          <View
            className={`input-shell px-3.5 h-[44px] flex items-center ${
              inviteError ? 'input-shell-error' : ''
            }`}
          >
            <Input
              value={inviteInput}
              maxlength={500}
              confirmType='done'
              cursorSpacing={96}
              onInput={(e) => {
                setInviteInput(e.detail.value);
                if (inviteError) setInviteError('');
              }}
              onConfirm={handleSubmitInviteCode}
              placeholder='粘贴口令，如 【羽球局:#xxx】'
              placeholderStyle={PLACEHOLDER_STYLE}
              className='w-full h-full text-[14px] text-court-ink'
            />
          </View>
          {inviteError ? (
            <Text className='block text-[12px] font-medium text-accent-rose'>{inviteError}</Text>
          ) : null}
          <View className='flex items-center gap-2.5 pt-1'>
            <AppButton
              variant='secondary'
              size='md'
              className='flex-1'
              onClick={() => setInviteModalOpen(false)}
            >
              取消
            </AppButton>
            <AppButton
              variant='primary'
              size='md'
              className='flex-1'
              onClick={handleSubmitInviteCode}
            >
              进入球局
            </AppButton>
          </View>
        </View>
      </ModalSheet>

      <FloatingTabBar inShell />
    </View>
  );
}
