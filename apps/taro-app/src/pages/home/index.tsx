import { useEffect, useState } from 'react';
import { View, Text, Button, Input } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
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
  running: { label: '进行中', cls: 'bg-brand-50 text-brand-700 border-brand-100' },
  draft: { label: '待开赛', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  finished: { label: '已完赛', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
};

export default function HomePage() {
  const userProfile = useUserProfile();
  const [scenario, setScenario] = useState<PreviewScenario>('active');
  const [items, setItems] = useState<TournamentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteInput, setInviteInput] = useState('');
  const [joining, setJoining] = useState(false);
  const h5 = isH5Preview();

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

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar title='羽球轮转助手' subtitle='轻量赛事排阵 · 录分 · AA 结算' />

      <View className='px-4 pt-4 space-y-4'>
        {/* H5 预览状态切换条（仅浏览器视觉验收可见） */}
        {h5 && (
          <View className='flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900 text-white'>
            <Text className='text-[11px] text-slate-300 font-medium'>预览态切换</Text>
            <View className='flex items-center gap-1.5'>
              {(['active', 'large', 'empty'] as PreviewScenario[]).map((key) => (
                <Text
                  key={key}
                  onClick={() => setScenario(key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                    scenario === key ? 'bg-brand-500 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {key === 'active' ? '常规' : key === 'large' ? '24人大局' : '空态'}
                </Text>
              ))}
            </View>
          </View>
        )}

        {/* 主任务 Hero 卡 */}
        {loading ? (
          <View className='bg-white rounded-hero p-5 border border-court-line'>
            <Text className='text-[14px] text-court-muted'>正在加载球局...</Text>
          </View>
        ) : activeMatch ? (
          <View className='bg-white rounded-hero p-5 border border-brand-100 shadow-sm relative overflow-hidden'>
            <View className='flex items-center justify-between gap-2'>
              <Text className='text-[12px] font-bold tracking-wider text-brand-700 uppercase'>
                当前焦点球局
              </Text>
              <Text
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  STATUS_BADGE[activeMatch.status].cls
                }`}
              >
                {STATUS_BADGE[activeMatch.status].label}
              </Text>
            </View>

            <Text className='block mt-2.5 text-[20px] font-extrabold text-court-ink leading-snug'>
              {activeMatch.name}
            </Text>

            <View className='mt-3 flex items-center gap-4 text-[13px] text-court-muted'>
              <Text>{activeMatch.modeLabel}</Text>
              <Text>·</Text>
              <Text>{activeMatch.playerCount} 人</Text>
              <Text>·</Text>
              <Text>{activeMatch.courtCount} 片场地</Text>
            </View>

            {/* 进度条 */}
            <View className='mt-4'>
              <View className='flex items-center justify-between text-[12px] mb-1.5'>
                <Text className='text-court-muted'>对局进度</Text>
                <Text className='font-bold text-court-ink'>
                  {activeMatch.finishedMatches} / {activeMatch.totalMatches} 场
                </Text>
              </View>
              <View className='h-2 rounded-full bg-slate-100 overflow-hidden'>
                <View
                  className='h-full rounded-full bg-brand-500'
                  style={{
                    width: `${
                      activeMatch.totalMatches > 0
                        ? Math.min(100, Math.round((activeMatch.finishedMatches / activeMatch.totalMatches) * 100))
                        : 0
                    }%`
                  }}
                />
              </View>
            </View>

            <View className='mt-5 flex items-center gap-2.5'>
              <Button
                className='flex-1 h-[44px] leading-[44px] rounded-xl bg-brand-600 text-white text-[15px] font-bold m-0'
                onClick={() => goTournament(activeMatch)}
              >
                {activeMatch.status === 'draft' ? '进入大厅导名单' : '进入赛程与录分'}
              </Button>
              <Button
                className='w-[96px] h-[44px] leading-[44px] rounded-xl bg-brand-50 text-brand-700 text-[14px] font-semibold m-0'
                onClick={goLobby}
              >
                名单大厅
              </Button>
            </View>
          </View>
        ) : (
          <View className='bg-white rounded-hero p-6 border border-court-line text-center'>
            <Text className='block text-[18px] font-extrabold text-court-ink'>
              30 秒排好一场双打轮转
            </Text>
            <Text className='block mt-2 text-[13px] text-court-muted leading-relaxed'>
              支持粘贴微信接龙、自动避重排阵、现场单手录分与赛后精确 AA 算账
            </Text>
            <Button
              className='mt-5 h-[46px] leading-[46px] rounded-xl bg-brand-600 text-white text-[15px] font-bold m-0'
              onClick={goLaunch}
            >
              快速发起第一场球
            </Button>
          </View>
        )}

        {/* 快捷入口（2x2 均衡栅格） */}
        <View className='grid grid-cols-2 gap-3'>
          <View
            onClick={goLaunch}
            className='bg-white rounded-card p-4 border border-court-line active:opacity-80'
          >
            <Text className='block text-[11px] font-bold text-brand-600'>核心主入口</Text>
            <Text className='block mt-1 text-[16px] font-bold text-court-ink'>发起新比赛</Text>
            <Text className='block mt-1 text-[12px] text-court-muted'>多人轮转 · 固搭 · 小队</Text>
          </View>
          <View
            onClick={goStats}
            className='bg-white rounded-card p-4 border border-court-line active:opacity-80'
          >
            <Text className='block text-[11px] font-bold text-emerald-600'>战绩与档案</Text>
            <Text className='block mt-1 text-[16px] font-bold text-court-ink'>我的战绩</Text>
            <Text className='block mt-1 text-[12px] text-court-muted'>胜率走势 · 黄金搭档</Text>
          </View>
          <View
            onClick={goAACalc}
            className='bg-white rounded-card p-4 border border-court-line active:opacity-80'
          >
            <Text className='block text-[11px] font-bold text-accent-blue'>赛后轻量工具</Text>
            <Text className='block mt-1 text-[16px] font-bold text-court-ink'>费用 AA 计算</Text>
            <Text className='block mt-1 text-[12px] text-court-muted'>按分守恒 · 一键发群</Text>
          </View>
          <View
            onClick={goWater}
            className='bg-white rounded-card p-4 border border-court-line active:opacity-80'
          >
            <Text className='block text-[11px] font-bold text-amber-600'>1 步轻量工具</Text>
            <Text className='block mt-1 text-[16px] font-bold text-court-ink'>打水记账</Text>
            <Text className='block mt-1 text-[12px] text-court-muted'>零和校验 · 胜负瓶数</Text>
          </View>
        </View>

        {/* 口令入局轻量条 */}
        <View className='bg-white rounded-card p-3 border border-court-line flex items-center gap-2'>
          <Input
            value={inviteInput}
            onInput={(e) => setInviteInput(e.detail.value)}
            placeholder='粘贴球局口令或房间号快速加入'
            className='flex-1 min-w-0 h-[36px] px-3 rounded-xl bg-slate-50 text-[12px] text-court-ink'
          />
          <Text
            onClick={handleJoinByCode}
            className='px-3.5 h-[36px] leading-[36px] rounded-xl bg-slate-900 text-white text-[12px] font-bold flex-shrink-0 active:opacity-80'
          >
            {joining ? '加入中...' : '口令入局'}
          </Text>
        </View>

        {/* 最近球局 */}
        {recentList.length > 0 && (
          <View className='space-y-2.5'>
            <View className='flex items-center justify-between px-1'>
              <Text className='text-[14px] font-bold text-court-ink'>最近球局</Text>
              <Text className='text-[12px] text-court-muted'>共 {items.length} 场</Text>
            </View>
            {recentList.map((t) => (
              <View
                key={t.id}
                onClick={() => goTournament(t)}
                className='bg-white rounded-card p-4 border border-court-line flex items-center justify-between gap-3 active:opacity-80'
              >
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[15px] font-bold text-court-ink truncate'>
                    {t.name}
                  </Text>
                  <Text className='block mt-1 text-[12px] text-court-muted'>
                    {t.modeLabel} · {t.playerCount}人 · {t.updatedAtLabel}
                  </Text>
                </View>
                <Text
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border flex-shrink-0 ${
                    STATUS_BADGE[t.status].cls
                  }`}
                >
                  {STATUS_BADGE[t.status].label}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}
