import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Input } from '@tarojs/components';
import Taro, {
  useDidShow,
  usePullDownRefresh,
  useRouter,
  useShareAppMessage,
  useShareTimeline
} from '@tarojs/taro';
import { ChevronRight, KeyRound, Trash2, WifiOff } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { FloatingTabBar } from '@/components/FloatingTabBar';
import {
  AppButton,
  EmptyState,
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
import { tabBarStore, useTabBarState } from '@/store/tabBarStore';
import { tournamentStore } from '@/store/tournamentStore';
import { LaunchTabView } from '@/pages/launch/index';
import { StatsTabView } from '@/pages/stats/index';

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
  const [scenario, setScenario] = useState<PreviewScenario>('active');
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [items, setItems] = useState<TournamentSummary[]>([]);
  const [loading, setLoading] = useState(true);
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
  const h5 = isH5Preview();

  const loadTournaments = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const list = await fetchMyTournaments(scenario);
        setItems(list);
        setFetchError(getLastCloudFetchError());
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [scenario]
  );

  useEffect(() => {
    void loadTournaments(false);
    mountedRef.current = true;
  }, [loadTournaments]);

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
    if (t.status !== 'draft') return;
    Taro.showModal({
      title: '移除草稿球局',
      content: `确定移除「${t.name}」吗？`,
      confirmText: '移除',
      confirmColor: '#DC2626',
      success: (modalRes) => {
        if (!modalRes.confirm) return;
        void (async () => {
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
          setItems((prev) => prev.filter((item) => item.id !== t.id));
          if (!h5) {
            void loadTournaments(true);
          }
          Taro.showToast({ title: '已移除', icon: 'none' });
        })();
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
              <Text
                data-h5-scenario-toggle='true'
                onClick={() =>
                  setScenarioOpen((v) => {
                    const next = !v;
                    if (next) Taro.pageScrollTo({ scrollTop: 0, duration: 150 });
                    return next;
                  })
                }
                className='px-2.5 py-1 rounded-full ios-glass-pill text-court-body text-[11px] font-semibold whitespace-nowrap tap-pill'
              >
                {scenarioOpen ? '收起' : '演示'}
              </Text>
            ) : null
          }
        />

        <View className='px-5 pt-3 flex flex-col gap-5'>
          {h5 && scenarioOpen && (
            <View className='sheet-up flex items-center justify-between px-3.5 py-2.5 rounded-card card-jade-surface'>
              <Text className='text-[12px] text-court-muted font-medium'>预览场景</Text>
              <View className='flex items-center gap-1.5'>
                {(['active', 'large', 'empty'] as PreviewScenario[]).map((key) => (
                  <Text
                    key={key}
                    onClick={() => {
                      setScenario(key);
                      setStatusFilter('all');
                      Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
                    }}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      scenario === key
                        ? 'bg-brand-500 text-white'
                        : 'bg-court-soft text-court-muted'
                    }`}
                  >
                    {key === 'active' ? '常规' : key === 'large' ? '24人大局' : '空态'}
                  </Text>
                ))}
              </View>
            </View>
          )}

          {/* Apple 瓷釉玉光旗舰焦点球局 Hero 卡 */}
          {loading ? (
            <View className='flex flex-col gap-3'>
              <SkeletonCard variant='hero' />
              <SkeletonCard variant='list' />
            </View>
          ) : activeMatch ? (
            <SurfaceCard variant='hero-dark' className='p-6 relative overflow-hidden'>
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
                <Text
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                    activeMatch.status === 'running'
                      ? 'bg-brand-50 text-brand-600 border border-brand-200/70'
                      : activeMatch.status === 'finished'
                      ? 'bg-court-soft text-court-muted'
                      : 'bg-amber-50 text-accent-gold border border-amber-200/70'
                  }`}
                >
                  {STATUS_BADGE[activeMatch.status].label}
                </Text>
              </View>

              <Text
                className={`block mt-3 text-[23px] font-extrabold text-court-ink leading-snug tracking-tight ${
                  /^[【（]/.test(activeMatch.name) ? '-indent-[0.35em]' : ''
                }`}
              >
                {activeMatch.name}
              </Text>

              <Text className='block mt-1.5 text-[13px] font-medium text-court-muted tabular-nums'>
                {[
                  activeMatch.modeLabel,
                  activeMatch.playerCount > 0 ? `${activeMatch.playerCount} 人` : '',
                  activeMatch.courtCount > 0 ? `${activeMatch.courtCount} 片场地` : ''
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>

              <View className='mt-5 pt-4 border-t border-court-line/70'>
                <View className='flex items-baseline justify-between mb-2.5'>
                  <Text className='text-[12px] text-court-muted font-medium'>进度</Text>
                  <View className='flex items-baseline gap-2'>
                    <Text className='text-[12px] font-semibold text-court-body tabular-nums'>
                      {activeMatch.totalMatches > 0
                        ? `${activeMatch.finishedMatches} / ${activeMatch.totalMatches} 场`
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

              <View className='mt-6 flex items-center gap-2.5'>
                <AppButton
                  variant='primary'
                  size='md'
                  primaryCta
                  className='flex-1'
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
                  className='w-[108px] flex-shrink-0'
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
          ) : fetchError ? (
            <SurfaceCard className='p-6 flex flex-col items-center text-center gap-3'>
              <View className='w-11 h-11 rounded-full bg-court-soft flex items-center justify-center'>
                <WifiOff size={20} color='#6B7280' strokeWidth={1.85} />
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
              <View className='flex justify-center'>
                <View
                  onClick={handleOpenInviteModal}
                  className='px-4 py-2 rounded-full ios-glass-pill flex items-center gap-1.5 tap-pill'
                >
                  <KeyRound size={13} color='#059669' strokeWidth={2} />
                  <Text className='text-[12px] font-semibold text-brand-600 whitespace-nowrap'>
                    口令入局
                  </Text>
                </View>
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
                    <KeyRound size={12} color='#059669' strokeWidth={2} />
                    <Text className='text-[11px] font-semibold text-brand-600 whitespace-nowrap'>
                      口令入局
                    </Text>
                  </View>
                }
              />

              {items.length > 1 && (
                <View className='flex flex-col gap-2'>
                  <ScrollView
                    scrollX
                    enableFlex
                    showScrollbar={false}
                    className='w-full whitespace-nowrap no-scrollbar scroll-fade-right'
                  >
                    <View className='inline-flex items-center gap-1.5 pr-8 pb-0.5'>
                      {FILTER_OPTIONS.map((opt) => {
                        const active = statusFilter === opt.key;
                        const count = statusCounts[opt.key];
                        return (
                          <Text
                            key={opt.key}
                            onClick={() => setStatusFilter(opt.key)}
                            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap flex-shrink-0 tabular-nums tap-pill ${
                              active
                                ? 'bg-brand-500 text-white shadow-card'
                                : 'ios-glass-pill text-court-body'
                            }`}
                          >
                            {opt.label} {count}
                          </Text>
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
                    const compactTime = String(t.updatedAtLabel || '').replace(
                      /^(\d{2}-\d{2})\s+\d{2}:\d{2}$/,
                      '$1'
                    );
                    const metaParts = [
                      t.modeLabel,
                      t.playerCount > 0 ? `${t.playerCount}人` : '',
                      t.status === 'running' && t.totalMatches > 0
                        ? `${t.finishedMatches}/${t.totalMatches}场`
                        : '',
                      compactTime
                    ].filter(Boolean);
                    return (
                      <View
                        key={t.id}
                        onClick={() => void goTournament(t)}
                        onLongPress={t.status === 'draft' ? () => handleDeleteDraft(t) : undefined}
                        className={`px-4 py-4 flex items-center justify-between gap-3 active:bg-court-soft/80 transition-colors ${
                          idx > 0 ? 'border-t border-court-line/70' : ''
                        }`}
                      >
                        <View className='flex items-center gap-3 min-w-0 flex-1'>
                          <View
                            className={`w-2 h-2 rounded-full flex-shrink-0 ${
                              t.status === 'running'
                                ? 'bg-brand-500'
                                : t.status === 'draft'
                                ? 'bg-accent-amber'
                                : 'bg-court-muted'
                            }`}
                          />
                          <View className='min-w-0 flex-1'>
                            <Text
                              className={`block text-[15px] font-bold text-court-ink truncate ${
                                /^[【（]/.test(t.name) ? '-indent-[0.35em]' : ''
                              }`}
                            >
                              {t.name}
                            </Text>
                            <Text className='block mt-1 text-[12px] text-court-muted tabular-nums truncate'>
                              {metaParts.join(' · ')}
                            </Text>
                          </View>
                        </View>
                        <View className='flex items-center gap-1.5 flex-shrink-0'>
                          {t.status === 'draft' && (
                            <View
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteDraft(t);
                              }}
                              className='p-1.5 rounded-full active:bg-court-soft'
                            >
                              <Trash2 size={14} color='#9CA3AF' strokeWidth={1.85} />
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
                          <ChevronRight size={15} color='#9CA3AF' strokeWidth={2} />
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

      {inviteModalOpen && (
        <View
          onClick={() => setInviteModalOpen(false)}
          className='fixed inset-0 z-50 bg-black/35 flex items-center justify-center px-6'
        >
          <View
            onClick={(e) => e.stopPropagation()}
            className='w-full max-w-[340px] bg-white rounded-[22px] p-5 shadow-float sheet-up flex flex-col gap-3.5'
          >
            <Text className='block text-[17px] font-bold text-court-ink'>口令入局</Text>
            <View className='px-3.5 h-[44px] rounded-[12px] bg-court-soft flex items-center'>
              <Input
                value={inviteInput}
                cursorSpacing={96}
                onInput={(e) => {
                  setInviteInput(e.detail.value);
                  if (inviteError) setInviteError('');
                }}
                onConfirm={handleSubmitInviteCode}
                placeholder='粘贴口令，如 【羽球局:#xxx】'
                className='w-full h-full text-[14px] text-court-ink'
              />
            </View>
            {inviteError ? (
              <Text className='block text-[12px] text-accent-red'>{inviteError}</Text>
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
        </View>
      )}

      <FloatingTabBar inShell />
    </View>
  );
}
