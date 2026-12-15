import { useEffect, useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro, { useRouter } from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  AppButton,
  EmptyState,
  SectionHeader,
  SurfaceCard
} from '@/components/ui';
import { parseInviteCode } from '@/core/shareInvite';
import {
  cloudJoinTournament,
  fetchMyTournaments,
  isH5Preview,
  type PreviewScenario,
  type TournamentSummary
} from '@/platform/cloud';
import { useUserProfile } from '@/store/profileStore';
import { tournamentStore } from '@/store/tournamentStore';

const STATUS_BADGE: Record<TournamentSummary['status'], { label: string; cls: string; darkCls: string }> = {
  running: {
    label: '进行中',
    cls: 'bg-brand-50 text-brand-700 border-brand-100',
    darkCls: 'bg-accent-amber/20 text-amber-300 border-amber-400/40'
  },
  draft: {
    label: '待开赛',
    cls: 'bg-amber-50 text-amber-700 border-amber-200',
    darkCls: 'bg-white/15 text-amber-200 border-white/25'
  },
  finished: {
    label: '已完赛',
    cls: 'bg-court-soft text-court-muted border-court-line',
    darkCls: 'bg-white/15 text-brand-100 border-white/25'
  }
};

export default function HomePage() {
  const router = useRouter();
  const userProfile = useUserProfile();
  const [scenario, setScenario] = useState<PreviewScenario>('active');
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [items, setItems] = useState<TournamentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteInput, setInviteInput] = useState('');
  const [joining, setJoining] = useState(false);
  const h5 = isH5Preview();

  useEffect(() => {
    const sharedCode = router.params?.shareCode || router.params?.id || '';
    if (sharedCode) {
      const decoded = decodeURIComponent(sharedCode);
      setInviteInput(`【羽球局:#${decoded}】`);
      Taro.showToast({ title: '已填入分享邀请码，点加入即可入局', icon: 'none' });
    }
  }, [router.params?.shareCode, router.params?.id]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchMyTournaments(scenario)
      .then((list) => {
        if (alive) setItems(list);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [scenario]);

  const activeMatch = items.find((item) => item.status === 'running') || items[0] || null;
  const recentList = activeMatch ? items.filter((item) => item.id !== activeMatch.id) : [];

  const goLaunch = () => Taro.navigateTo({ url: '/pages/launch/index' });
  const goLobby = () => Taro.navigateTo({ url: '/pages/lobby/index' });
  const goMatch = () => Taro.navigateTo({ url: '/pages/match/index' });
  const goAACalc = () => Taro.navigateTo({ url: '/pages/aa-calc/index' });
  const goWater = () => Taro.navigateTo({ url: '/pages/water/index' });
  const goStats = () => Taro.navigateTo({ url: '/pages/stats/index' });

  const goTournament = (t: TournamentSummary) => {
    if (t.status === 'finished') {
      Taro.navigateTo({ url: `/pages/history-detail/index?id=${encodeURIComponent(t.id)}` });
      return;
    }
    tournamentStore.loadTournamentSummaryIntoActive(t);
    if (t.status === 'draft') {
      goLobby();
    } else {
      goMatch();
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
        Taro.showToast({ title: res.error || '加入球局失败', icon: 'none' });
        return;
      }
      setInviteInput('');
      if (res.data?.tournament) {
        tournamentStore.loadTournamentSummaryIntoActive(res.data.tournament);
        Taro.showToast({ title: `已加入「${res.data.tournament.name}」`, icon: 'none' });
        goLobby();
      } else {
        Taro.showToast({ title: '已加入球局', icon: 'success' });
        goLobby();
      }
    } finally {
      setJoining(false);
    }
  };

  const progressPct =
    activeMatch && activeMatch.totalMatches > 0
      ? Math.min(100, Math.round((activeMatch.finishedMatches / activeMatch.totalMatches) * 100))
      : 0;

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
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
          <View className='flex items-center justify-between px-3 py-2 rounded-control bg-court-ink text-white'>
            <Text className='text-[11px] text-slate-300 font-semibold'>H5 预览态</Text>
            <View className='flex items-center gap-1.5'>
              {(['active', 'large', 'empty'] as PreviewScenario[]).map((key) => (
                <Text
                  key={key}
                  onClick={() => setScenario(key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${
                    scenario === key ? 'bg-brand-500 text-white' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {key === 'active' ? '常规' : key === 'large' ? '24人大局' : '空态'}
                </Text>
              ))}
            </View>
          </View>
        )}

        {/* 主任务 Dark Court Pine Hero 卡 */}
        {loading ? (
          <SurfaceCard className='p-5'>
            <Text className='text-[14px] text-court-muted'>正在加载球局...</Text>
          </SurfaceCard>
        ) : activeMatch ? (
          <SurfaceCard variant='hero-dark' className='p-5 relative overflow-hidden'>
            <View className='flex items-center justify-between gap-2'>
              <View className='flex items-center gap-1.5'>
                <View className='w-2 h-2 rounded-full bg-accent-amber' />
                <Text className='text-[11px] font-bold tracking-[0.12em] text-brand-100 uppercase'>
                  当前焦点球局
                </Text>
              </View>
              <Text
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border whitespace-nowrap ${
                  STATUS_BADGE[activeMatch.status].darkCls
                }`}
              >
                {STATUS_BADGE[activeMatch.status].label}
              </Text>
            </View>

            <Text className='block mt-2.5 text-[21px] font-extrabold text-white leading-snug tracking-tight'>
              {activeMatch.name}
            </Text>

            <View className='mt-2.5 flex flex-wrap items-center gap-2 text-[12px] text-brand-100/90 tabular-nums'>
              <Text className='px-2 py-0.5 rounded-md bg-white/10'>{activeMatch.modeLabel}</Text>
              <Text className='px-2 py-0.5 rounded-md bg-white/10'>{activeMatch.playerCount} 人</Text>
              <Text className='px-2 py-0.5 rounded-md bg-white/10'>{activeMatch.courtCount} 片场地</Text>
            </View>

            {/* 进度条 */}
            <View className='mt-4 pt-3.5 border-t border-white/10'>
              <View className='flex items-center justify-between text-[12px] mb-1.5'>
                <Text className='text-brand-100/80'>对局进度</Text>
                <Text className='font-extrabold text-white tabular-nums'>
                  {activeMatch.finishedMatches} / {activeMatch.totalMatches} 场 ({progressPct}%)
                </Text>
              </View>
              <View className='h-2 rounded-full bg-white/15 overflow-hidden'>
                <View
                  className='h-full rounded-full bg-accent-amber'
                  style={{ width: `${progressPct}%` }}
                />
              </View>
            </View>

            <View className='mt-5 flex items-center gap-2.5'>
              <AppButton
                variant='gold'
                size='md'
                primaryCta
                className='flex-1'
                onClick={() => goTournament(activeMatch)}
              >
                {activeMatch.status === 'draft' ? '进入大厅导名单' : '进入赛程与录分'}
              </AppButton>
              <AppButton
                variant='ghost'
                size='md'
                className='w-[96px] !bg-white/12 !text-white !border-white/20'
                onClick={goLobby}
              >
                名单大厅
              </AppButton>
            </View>
          </SurfaceCard>
        ) : (
          <EmptyState
            badge='COURT READY'
            title='30 秒排好一场双打轮转'
            description='支持粘贴微信接龙、自动避重排阵、现场单手录分与赛后精确 AA 算账'
            actionLabel='快速发起第一场球'
            onAction={goLaunch}
          />
        )}

        {/* 快捷功能 2x2 均衡栅格 */}
        <View className='space-y-2.5'>
          <SectionHeader title='场边快捷入口' kicker='QUICK ACTIONS' />
          <View className='grid grid-cols-2 gap-3'>
            <SurfaceCard onClick={goLaunch} className='p-4 relative overflow-hidden'>
              <View className='w-8 h-1 rounded-full bg-brand-600 mb-2.5' />
              <Text className='block text-[16px] font-extrabold text-court-ink'>发起新比赛</Text>
              <Text className='block mt-1 text-[12px] text-court-muted'>多人轮转 · 固搭 · 小队</Text>
            </SurfaceCard>

            <SurfaceCard onClick={goStats} className='p-4 relative overflow-hidden'>
              <View className='w-8 h-1 rounded-full bg-accent-amber mb-2.5' />
              <Text className='block text-[16px] font-extrabold text-court-ink'>我的战绩</Text>
              <Text className='block mt-1 text-[12px] text-court-muted'>胜率走势 · 黄金搭档</Text>
            </SurfaceCard>

            <SurfaceCard onClick={goAACalc} className='p-4 relative overflow-hidden'>
              <View className='w-8 h-1 rounded-full bg-accent-blue mb-2.5' />
              <Text className='block text-[16px] font-extrabold text-court-ink'>费用 AA 计算</Text>
              <Text className='block mt-1 text-[12px] text-court-muted'>按分守恒 · 一键发群</Text>
            </SurfaceCard>

            <SurfaceCard onClick={goWater} className='p-4 relative overflow-hidden'>
              <View className='w-8 h-1 rounded-full bg-brand-500 mb-2.5' />
              <Text className='block text-[16px] font-extrabold text-court-ink'>打水记账</Text>
              <Text className='block mt-1 text-[12px] text-court-muted'>零和校验 · 胜负瓶数</Text>
            </SurfaceCard>
          </View>
        </View>

        {/* 口令入局轻量条 */}
        <SurfaceCard className='p-3 flex items-center gap-2'>
          <Input
            value={inviteInput}
            onInput={(e) => setInviteInput(e.detail.value)}
            placeholder='粘贴球局口令或房间号快速加入'
            className='flex-1 min-w-0 h-[40px] px-3 rounded-control bg-court-soft text-[12px] text-court-ink'
          />
          <Text
            onClick={handleJoinByCode}
            className='px-4 h-[40px] leading-[40px] rounded-control bg-court-ink text-white text-[12px] font-bold flex-shrink-0 whitespace-nowrap active:opacity-80'
          >
            {joining ? '加入中...' : '口令入局'}
          </Text>
        </SurfaceCard>

        {/* 最近球局 */}
        {recentList.length > 0 && (
          <View className='space-y-2.5'>
            <SectionHeader
              title='最近球局'
              kicker='RECENT MATCHES'
              right={
                <Text className='text-[12px] font-semibold text-court-muted tabular-nums'>
                  共 {items.length} 场
                </Text>
              }
            />
            {recentList.map((t) => (
              <SurfaceCard
                key={t.id}
                onClick={() => goTournament(t)}
                className='p-4 flex items-center justify-between gap-3'
              >
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[15px] font-extrabold text-court-ink truncate'>
                    {t.name}
                  </Text>
                  <Text className='block mt-1 text-[12px] text-court-muted tabular-nums'>
                    {t.modeLabel} · {t.playerCount}人 · {t.updatedAtLabel}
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
            ))}
          </View>
        )}
      </View>
    </View>
  );
}
