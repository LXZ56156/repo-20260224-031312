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
              <Text className='px-2.5 py-0.5 rounded-full bg-white/90 border border-court-line'>
                {activeMatch.modeLabel}
              </Text>
              <Text className='px-2.5 py-0.5 rounded-full bg-white/90 border border-court-line'>
                {activeMatch.playerCount} 人
              </Text>
              <Text className='px-2.5 py-0.5 rounded-full bg-white/90 border border-court-line'>
                {activeMatch.courtCount} 片场地
              </Text>
            </View>

            {/* 内嵌任务进度条（承袭 main hero-task-strip 层次） */}
            <View className='mt-3.5 p-3 rounded-control bg-white/90 border border-court-line/75'>
              <View className='flex items-center justify-between text-[12px] mb-2'>
                <Text className='text-court-muted font-medium'>对局进度</Text>
                <Text className='font-extrabold text-brand-700 tabular-nums'>
                  {activeMatch.finishedMatches} / {activeMatch.totalMatches} 场 ({progressPct}%)
                </Text>
              </View>
              <View className='h-2 rounded-full bg-slate-100 overflow-hidden'>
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
                  onClick={() => goTournament(activeMatch)}
                >
                  {activeMatch.status === 'draft' ? '进入大厅导名单' : '进入赛程与录分'}
                </AppButton>
                <AppButton
                  variant='secondary'
                  size='md'
                  className='w-[96px] flex-shrink-0'
                  onClick={goLobby}
                >
                  名单大厅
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

        {/* 快捷功能 2x2 均衡栅格 */}
        <View className='space-y-2.5 reveal reveal-2'>
          <SectionHeader title='场边快捷入口' />
          <View className='grid grid-cols-2 gap-2.5'>
            <SurfaceCard onClick={goLaunch} className='p-3.5'>
              <View className='flex items-center justify-between'>
                <View className='w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center'>
                  <Text className='text-[16px] font-black text-brand-600'>＋</Text>
                </View>
                <Text className='text-[15px] font-bold text-slate-300'>›</Text>
              </View>
              <Text className='block mt-2.5 text-[15px] font-extrabold text-court-ink whitespace-nowrap'>
                发起新比赛
              </Text>
              <Text className='block mt-0.5 text-[11px] text-court-muted whitespace-nowrap'>
                轮转 · 固搭 · 小队
              </Text>
            </SurfaceCard>

            <SurfaceCard onClick={goStats} className='p-3.5'>
              <View className='flex items-center justify-between'>
                <View className='w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center'>
                  <Text className='text-[15px] font-black text-accent-gold'>★</Text>
                </View>
                <Text className='text-[15px] font-bold text-slate-300'>›</Text>
              </View>
              <Text className='block mt-2.5 text-[15px] font-extrabold text-court-ink whitespace-nowrap'>
                我的战绩
              </Text>
              <Text className='block mt-0.5 text-[11px] text-court-muted whitespace-nowrap'>
                胜率 · 黄金搭档
              </Text>
            </SurfaceCard>

            <SurfaceCard onClick={goAACalc} className='p-3.5'>
              <View className='flex items-center justify-between'>
                <View className='w-9 h-9 rounded-xl bg-accent-blueSoft border border-blue-200/80 flex items-center justify-center'>
                  <Text className='text-[14px] font-black text-accent-blue'>¥</Text>
                </View>
                <Text className='text-[15px] font-bold text-slate-300'>›</Text>
              </View>
              <Text className='block mt-2.5 text-[15px] font-extrabold text-court-ink whitespace-nowrap'>
                费用 AA 计算
              </Text>
              <Text className='block mt-0.5 text-[11px] text-court-muted whitespace-nowrap'>
                按分守恒 · 发群
              </Text>
            </SurfaceCard>

            <SurfaceCard onClick={goWater} className='p-3.5'>
              <View className='flex items-center justify-between'>
                <View className='w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center'>
                  <Text className='text-[14px] font-black text-brand-600'>水</Text>
                </View>
                <Text className='text-[15px] font-bold text-slate-300'>›</Text>
              </View>
              <Text className='block mt-2.5 text-[15px] font-extrabold text-court-ink whitespace-nowrap'>
                打水记账
              </Text>
              <Text className='block mt-0.5 text-[11px] text-court-muted whitespace-nowrap'>
                零和 · 胜负瓶数
              </Text>
            </SurfaceCard>
          </View>
        </View>

        {/* 口令入局轻量条 */}
        <SurfaceCard className='p-2.5 flex items-center gap-2 reveal reveal-3'>
          <Input
            value={inviteInput}
            onInput={(e) => setInviteInput(e.detail.value)}
            placeholder='粘贴球局口令或房间号快速加入'
            className='flex-1 min-w-0 h-[40px] px-3 rounded-control bg-court-soft border border-court-line/70 text-[12px] text-court-ink'
          />
          <Text
            onClick={handleJoinByCode}
            className='px-4 h-[40px] leading-[40px] rounded-control bg-brand-500 text-white text-[12px] font-bold flex-shrink-0 whitespace-nowrap shadow-card active:scale-95 transition-transform'
          >
            {joining ? '加入中...' : '口令入局'}
          </Text>
        </SurfaceCard>

        {/* 最近球局 */}
        {recentList.length > 0 && (
          <View className='space-y-2.5 reveal reveal-4'>
            <SectionHeader
              title='最近球局'
              right={
                <Text className='px-2.5 py-0.5 rounded-full bg-white border border-court-line text-[11px] font-semibold text-court-muted tabular-nums'>
                  共 {items.length} 场
                </Text>
              }
            />
            {recentList.map((t) => (
              <SurfaceCard
                key={t.id}
                onClick={() => goTournament(t)}
                className='p-3.5 flex items-center justify-between gap-3'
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
