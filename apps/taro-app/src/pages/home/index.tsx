import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input, ScrollView } from '@tarojs/components';
import Taro, { useDidShow, usePullDownRefresh, useRouter } from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  AppButton,
  EmptyState,
  SectionHeader,
  SurfaceCard
} from '@/components/ui';
import { computeProgressPercent } from '@/core/cloudNormalizer';
import { parseInviteCode } from '@/core/shareInvite';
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
import { tournamentStore } from '@/store/tournamentStore';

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
  const [scenario, setScenario] = useState<PreviewScenario>('active');
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [items, setItems] = useState<TournamentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteInput, setInviteInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [statusFilter, setStatusFilter] = useState<TournamentStatusFilter>('all');
  const [sortMode, setSortMode] = useState<TournamentSortMode>('updated');
  const [openingId, setOpeningId] = useState<string>('');
  const mountedRef = useRef(false);
  const h5 = isH5Preview();

  useEffect(() => {
    const sharedCode = router.params?.shareCode || router.params?.id || '';
    if (sharedCode) {
      const decoded = decodeURIComponent(sharedCode);
      setInviteInput(`【羽球局:#${decoded}】`);
      Taro.showToast({ title: '已填入分享邀请码，点加入即可入局', icon: 'none' });
    }
  }, [router.params?.shareCode, router.params?.id]);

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
    if (mountedRef.current && !h5) {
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

  const goLaunch = () => Taro.switchTab({ url: '/pages/launch/index' });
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

  const handleJoinByCode = async () => {
    if (joining) return;
    const parsed = parseInviteCode(inviteInput);
    if (!parsed.ok || !parsed.tournamentId) {
      Taro.showToast({ title: parsed.error || '请输入有效球局口令', icon: 'none' });
      return;
    }
    setJoining(true);
    try {
      const res = await cloudJoinTournament({
        tournamentId: parsed.tournamentId,
        nickName: userProfile.nickName || '球友',
        gender: userProfile.gender,
        avatar: userProfile.avatar
      });
      if (!res.ok) {
        if (res.code === 'PROFILE_MINIMUM_REQUIRED') {
          Taro.showModal({
            title: '请先完善球友名片',
            content: '加入云端球局需要先设置昵称与性别，是否前往「我的」完善？',
            confirmText: '去设置',
            success: (modalRes) => {
              if (modalRes.confirm) {
                Taro.switchTab({ url: '/pages/stats/index' });
              }
            }
          });
          return;
        }
        Taro.showToast({ title: res.error || '加入球局失败', icon: 'none' });
        return;
      }
      setInviteInput('');
      if (res.data?.tournament) {
        // 小程序端 cloudJoinTournament 内部已水合完整云端文档，仅 H5 本地模式需要回填摘要
        if (h5) {
          tournamentStore.loadTournamentSummaryIntoActive(res.data.tournament);
        }
        Taro.showToast({ title: `已加入「${res.data.tournament.name}」`, icon: 'none' });
        goLobby(res.data.tournament.id);
      } else {
        Taro.showToast({ title: '已加入球局', icon: 'success' });
        goLobby(parsed.tournamentId);
      }
    } finally {
      setJoining(false);
    }
  };

  const progressPct = activeMatch
    ? computeProgressPercent(activeMatch.finishedMatches, activeMatch.totalMatches)
    : 0;

  return (
    <View className='min-h-screen bg-court-bg pb-24'>
      <SafeNavBar
        title='羽球轮转助手'
        subtitle='智能排阵 · 记分牌 · 精确 AA'
        rightSlot={
          h5 ? (
            <Text
              data-h5-scenario-toggle='true'
              onClick={() => setScenarioOpen((v) => !v)}
              className='px-2 py-1 rounded-full bg-brand-50 text-brand-700 border border-brand-100 text-[10px] font-bold whitespace-nowrap active:opacity-75'
            >
              {scenarioOpen ? '收起态' : '演示态'}
            </Text>
          ) : null
        }
      />

      <View className='px-4 pt-3.5 space-y-4'>
        {/* H5 折叠演示态切换器（默认隐藏，保持真实用户首屏纯净） */}
        {h5 && scenarioOpen && (
          <View className='sheet-up flex items-center justify-between px-3 py-2 rounded-control bg-white border border-brand-200 shadow-card'>
            <Text className='text-[11px] text-court-muted font-semibold'>H5 预览态</Text>
            <View className='flex items-center gap-1.5'>
              {(['active', 'large', 'empty'] as PreviewScenario[]).map((key) => (
                <Text
                  key={key}
                  onClick={() => setScenario(key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors ${
                    scenario === key
                      ? 'bg-brand-500 text-white shadow-card'
                      : 'bg-court-soft text-court-muted border border-court-line'
                  }`}
                >
                  {key === 'active' ? '常规' : key === 'large' ? '24人大局' : '空态'}
                </Text>
              ))}
            </View>
          </View>
        )}

        {/* 主任务 轻专业玉绿 Hero 卡（承袭 main 亮色通透质感） */}
        {loading ? (
          <SurfaceCard className='p-5'>
            <Text className='text-[14px] text-court-muted'>正在加载球局...</Text>
          </SurfaceCard>
        ) : activeMatch ? (
          <SurfaceCard variant='hero' className='p-4 relative overflow-hidden reveal reveal-1'>
            <View className='flex items-center justify-between gap-2'>
              <View className='flex items-center gap-2'>
                <View
                  className={`w-2 h-2 rounded-full ${
                    activeMatch.status === 'running' ? 'bg-brand-500 live-dot' : 'bg-amber-400'
                  }`}
                />
                <Text className='text-[12px] font-bold text-brand-700'>当前焦点球局</Text>
              </View>
              <Text
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border whitespace-nowrap ${
                  STATUS_BADGE[activeMatch.status].cls
                }`}
              >
                {STATUS_BADGE[activeMatch.status].label}
              </Text>
            </View>

            <Text className='block mt-2 text-[20px] font-extrabold text-court-ink leading-snug tracking-tight'>
              {activeMatch.name}
            </Text>

            <View className='mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-court-body tabular-nums'>
              {Boolean(activeMatch.modeLabel) && (
                <Text className='px-2.5 py-0.5 rounded-full bg-white/90 border border-court-line'>
                  {activeMatch.modeLabel}
                </Text>
              )}
              {activeMatch.playerCount > 0 && (
                <Text className='px-2.5 py-0.5 rounded-full bg-white/90 border border-court-line'>
                  {activeMatch.playerCount} 人
                </Text>
              )}
              {activeMatch.courtCount > 0 && (
                <Text className='px-2.5 py-0.5 rounded-full bg-white/90 border border-court-line'>
                  {activeMatch.courtCount} 片场地
                </Text>
              )}
            </View>

            <View className='mt-3.5 p-3 rounded-control bg-white/90 border border-court-line/75'>
              <View className='flex items-center justify-between text-[12px] mb-2'>
                <Text className='text-court-muted font-medium'>对局进度</Text>
                <Text className='font-extrabold text-brand-700 tabular-nums'>
                  {activeMatch.totalMatches > 0
                    ? `${activeMatch.finishedMatches} / ${activeMatch.totalMatches} 场 (${progressPct}%)`
                    : '待生成赛程'}
                </Text>
              </View>
              <View className='h-2 rounded-full bg-slate-200/75 overflow-hidden'>
                <View
                  className='h-full rounded-full hero-progress-fill'
                  style={{ width: `${progressPct}%` }}
                />
              </View>

              <View className='mt-3.5 flex items-center gap-2.5'>
                <AppButton
                  variant='primary'
                  size='md'
                  primaryCta
                  className='flex-1'
                  onClick={() => void goTournament(activeMatch)}
                >
                  {activeMatch.status === 'draft'
                    ? '进入大厅导名单'
                    : activeMatch.status === 'finished'
                    ? '查看战绩复盘'
                    : '进入赛程与录分'}
                </AppButton>
                <AppButton
                  variant='secondary'
                  size='md'
                  className='w-[96px] flex-shrink-0'
                  onClick={() =>
                    activeMatch.status === 'finished'
                      ? goLaunch()
                      : void goTournament(activeMatch, 'lobby')
                  }
                >
                  {activeMatch.status === 'finished' ? '发起新局' : '名单大厅'}
                </AppButton>
              </View>
            </View>
          </SurfaceCard>
        ) : (
          <EmptyState
            badge='随时开局'
            title='30 秒排好一场双打轮转'
            description='支持粘贴微信接龙、自动避重排阵、现场单手录分与赛后精确 AA 算账'
            actionLabel='快速发起第一场球'
            onAction={goLaunch}
          />
        )}

        {/* 口令入局轻量条 */}
        <SurfaceCard className='p-2.5 flex items-center gap-2 reveal reveal-2'>
          <Input
            value={inviteInput}
            onInput={(e) => setInviteInput(e.detail.value)}
            placeholder='粘贴球局口令或房间号快速加入'
            className='flex-1 min-w-0 h-[40px] px-3 rounded-control bg-court-soft border border-court-line text-[12px] text-court-ink'
          />
          <Text
            onClick={handleJoinByCode}
            className='app-btn-primary px-4 h-[40px] leading-[40px] rounded-control text-[12px] font-bold flex-shrink-0 whitespace-nowrap active:scale-95 transition-transform'
          >
            {joining ? '加入中...' : '口令入局'}
          </Text>
        </SurfaceCard>

        {/* 我的赛事（对齐线上 main：状态筛选 + 排序 + 卡片列表） */}
        {items.length > 0 && (
          <View className='space-y-2.5 reveal reveal-3'>
            <SectionHeader
              title='我的赛事'
              right={
                <Text className='px-2.5 py-0.5 rounded-full bg-white border border-court-line text-[11px] font-semibold text-court-muted tabular-nums'>
                  {visibleList.length} 个
                </Text>
              }
            />

            {items.length > 1 && (
              <View className='space-y-2'>
                <ScrollView
                  scrollX
                  enableFlex
                  showScrollbar={false}
                  className='w-full whitespace-nowrap no-scrollbar'
                >
                  <View className='inline-flex items-center gap-1.5 pr-4 pb-0.5'>
                    {FILTER_OPTIONS.map((opt) => {
                      const active = statusFilter === opt.key;
                      const count = statusCounts[opt.key];
                      return (
                        <Text
                          key={opt.key}
                          onClick={() => setStatusFilter(opt.key)}
                          className={`px-3 py-1.5 rounded-full text-[12px] font-bold border whitespace-nowrap flex-shrink-0 tabular-nums transition-colors ${
                            active
                              ? 'bg-brand-500 text-white border-brand-500 shadow-card'
                              : 'bg-white text-court-body border-court-line'
                          }`}
                        >
                          {opt.label} {count}
                        </Text>
                      );
                    })}
                  </View>
                </ScrollView>

                <View className='flex items-center gap-1.5'>
                  <Text className='text-[11px] font-semibold text-court-muted flex-shrink-0 mr-0.5'>
                    排序
                  </Text>
                  {SORT_OPTIONS.map((opt) => {
                    const active = sortMode === opt.key;
                    return (
                      <Text
                        key={opt.key}
                        onClick={() => setSortMode(opt.key)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-brand-50 text-brand-700 border-brand-200'
                            : 'bg-white text-court-muted border-court-line'
                        }`}
                      >
                        {opt.label}
                        {active ? ' ✓' : ''}
                      </Text>
                    );
                  })}
                </View>
              </View>
            )}

            {visibleList.length === 0 ? (
              <SurfaceCard className='p-4 flex items-center justify-between gap-3'>
                <Text className='text-[13px] text-court-muted'>当前状态下暂无球局</Text>
                <Text
                  onClick={() => setStatusFilter('all')}
                  className='px-3 py-1 rounded-full bg-brand-50 text-brand-700 border border-brand-200 text-[12px] font-bold whitespace-nowrap'
                >
                  查看全部
                </Text>
              </SurfaceCard>
            ) : (
              visibleList.map((t) => {
                const metaParts = [
                  t.modeLabel,
                  t.playerCount > 0 ? `${t.playerCount}人` : '',
                  t.status === 'running' && t.totalMatches > 0
                    ? `${t.finishedMatches}/${t.totalMatches}场`
                    : '',
                  t.updatedAtLabel
                ].filter(Boolean);
                return (
                  <SurfaceCard
                    key={t.id}
                    onClick={() => void goTournament(t)}
                    className='p-3.5 flex items-center justify-between gap-3'
                  >
                    <View className='min-w-0 flex-1'>
                      <Text className='block text-[15px] font-extrabold text-court-ink truncate'>
                        {t.name}
                      </Text>
                      <Text className='block mt-1 text-[12px] text-court-muted tabular-nums truncate'>
                        {metaParts.join(' · ')}
                      </Text>
                    </View>
                    <Text
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full border flex-shrink-0 whitespace-nowrap ${
                        STATUS_BADGE[t.status].cls
                      }`}
                    >
                      {STATUS_BADGE[t.status].label}
                    </Text>
                  </SurfaceCard>
                );
              })
            )}
          </View>
        )}
      </View>
    </View>
  );
}
