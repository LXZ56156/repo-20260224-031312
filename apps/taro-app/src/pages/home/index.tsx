import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView } from '@tarojs/components';
import Taro, { useDidShow, usePullDownRefresh, useRouter } from '@tarojs/taro';
import { Activity, CircleCheck, ChevronRight, Clock } from 'lucide-react-taro';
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
import {
  countTournamentStatuses,
  filterAndSortTournaments,
  type TournamentSortMode,
  type TournamentStatusFilter
} from '@/core/tournamentList';
import {
  cloudJoinTournament,
  fetchMyTournaments,
  fetchTournamentDetail,
  isH5Preview,
  type PreviewScenario,
  type TournamentSummary
} from '@/platform/cloud';
import { useUserProfile } from '@/store/profileStore';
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
  const userProfile = useUserProfile();
  const { selected: activeTab, prevSelected, transitionId } = useTabBarState();
  const [scenario, setScenario] = useState<PreviewScenario>('active');
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [items, setItems] = useState<TournamentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<TournamentStatusFilter>('all');
  const [sortMode, setSortMode] = useState<TournamentSortMode>('updated');
  const [openingId, setOpeningId] = useState<string>('');
  const mountedRef = useRef(false);
  const handledShareRef = useRef('');
  const h5 = isH5Preview();

  const loadTournaments = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const list = await fetchMyTournaments(scenario);
        setItems(list);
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
    if (mountedRef.current && !h5 && activeTab === 0) {
      void loadTournaments(true);
    }
  });

  usePullDownRefresh(() => {
    void loadTournaments(true).finally(() => {
      Taro.stopPullDownRefresh();
    });
  });

  const activeMatch = items.find((item) => item.status === 'running') || items[0] || null;
  const statusCounts = useMemo(() => countTournamentStatuses(items), [items]);
  const visibleList = useMemo(
    () => filterAndSortTournaments(items, statusFilter, sortMode),
    [items, statusFilter, sortMode]
  );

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

  useEffect(() => {
    const sharedCode = router.params?.shareCode || router.params?.id || '';
    const decoded = sharedCode ? decodeURIComponent(sharedCode).trim() : '';
    if (!decoded || handledShareRef.current === decoded) return;
    handledShareRef.current = decoded;

    void cloudJoinTournament({
      tournamentId: decoded,
      nickName: userProfile.nickName || '球友',
      gender: userProfile.gender,
      avatar: userProfile.avatar
    }).then((res) => {
      if (!res.ok) {
        if (res.code === 'PROFILE_MINIMUM_REQUIRED') {
          Taro.showModal({
            title: '请先完善球友名片',
            content: '加入球局需要先设置昵称与性别，是否前往「我的」完善？',
            confirmText: '去设置',
            success: (modalRes) => {
              if (modalRes.confirm) {
                tabBarStore.triggerSwitch(2);
                Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
              }
            }
          });
          return;
        }
        Taro.showToast({ title: res.error || '加入球局失败', icon: 'none' });
        return;
      }
      if (h5 && res.data?.tournament) {
        tournamentStore.loadTournamentSummaryIntoActive(res.data.tournament);
      }
      goLobby(res.data?.tournament?.id || decoded);
    });
  }, [h5, router.params?.shareCode, router.params?.id, userProfile.nickName, userProfile.gender, userProfile.avatar]);

  const progressPct = activeMatch
    ? computeProgressPercent(activeMatch.finishedMatches, activeMatch.totalMatches)
    : 0;

  const tabAnimCls =
    transitionId === 0
      ? ''
      : activeTab > prevSelected
      ? 'tab-slide-right'
      : activeTab < prevSelected
      ? 'tab-slide-left'
      : 'tab-page-fade';

  return (
    <View className='min-h-screen bg-court-bg'>
      {activeTab === 1 ? (
        <View key={`tab-1-${transitionId}`} className={tabAnimCls}>
          <LaunchTabView embedded />
        </View>
      ) : activeTab === 2 ? (
        <View key={`tab-2-${transitionId}`} className={tabAnimCls}>
          <StatsTabView embedded />
        </View>
      ) : (
        <View key={`tab-0-${transitionId}`} className={`min-h-screen bg-court-bg pb-32 ${tabAnimCls}`}>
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
          <View className='space-y-3'>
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
        ) : (
          <EmptyState
            title='还没有球局'
            actionLabel='快速发起第一场球'
            onAction={goLaunch}
          />
        )}

        {/* 我的赛事 · iOS Inset Grouped List */}
        {items.length > 0 && (
          <View className='flex flex-col gap-3'>
            <SectionHeader
              title='我的赛事'
              right={
                items.length > 1 ? (
                  <View className='flex items-center gap-2.5'>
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
                ) : (
                  <Text className='text-[12px] font-medium text-court-muted tabular-nums'>
                    {visibleList.length}
                  </Text>
                )
              }
            />

            {items.length > 1 && (
              <ScrollView
                scrollX
                enableFlex
                showScrollbar={false}
                className='w-full whitespace-nowrap no-scrollbar'
              >
                <View className='inline-flex items-center gap-1.5 pr-2 pb-0.5'>
                  {FILTER_OPTIONS.map((opt) => {
                    const active = statusFilter === opt.key;
                    const count = statusCounts[opt.key];
                    return (
                      <Text
                        key={opt.key}
                        onClick={() => setStatusFilter(opt.key)}
                        className={`px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap flex-shrink-0 tabular-nums tap-pill ${
                          active
                            ? 'bg-court-ink text-white shadow-card'
                            : 'ios-glass-pill text-court-body'
                        }`}
                      >
                        {opt.label} {count}
                      </Text>
                    );
                  })}
                </View>
              </ScrollView>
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
                      className={`px-4 py-4 flex items-center justify-between gap-3 active:bg-court-soft/80 transition-colors ${
                        idx > 0 ? 'border-t border-court-line/70' : ''
                      }`}
                    >
                      <View className='flex items-center gap-3.5 min-w-0 flex-1'>
                        <View
                          className={`w-10 h-10 rounded-[13px] flex items-center justify-center flex-shrink-0 ${
                            t.status === 'running'
                              ? 'bg-brand-50'
                              : t.status === 'draft'
                              ? 'bg-amber-50'
                              : 'bg-court-soft'
                          }`}
                        >
                          {t.status === 'finished' ? (
                            <CircleCheck size={18} color='#6B7280' strokeWidth={1.8} />
                          ) : t.status === 'running' ? (
                            <Activity size={18} color='#059669' strokeWidth={2} />
                          ) : (
                            <Clock size={18} color='#D97706' strokeWidth={1.8} />
                          )}
                        </View>
                        <View className='min-w-0 flex-1'>
                          <Text className='block text-[15px] font-bold text-court-ink truncate'>
                            {t.name}
                          </Text>
                          <Text className='block mt-1 text-[12px] text-court-muted tabular-nums truncate'>
                            {metaParts.join(' · ')}
                          </Text>
                        </View>
                      </View>
                      <View className='flex items-center gap-1 flex-shrink-0'>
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
      )}
      <FloatingTabBar inShell />
    </View>
  );
}
