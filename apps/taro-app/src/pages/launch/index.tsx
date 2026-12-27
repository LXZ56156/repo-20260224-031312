import { useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro, { useDidShow, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import {
  ArrowUpRight,
  Droplets,
  Receipt,
  Shuffle,
  SlidersHorizontal,
  Swords,
  Users
} from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { FloatingTabBar } from '@/components/FloatingTabBar';
import { AppButton, SectionHeader, SegmentTabs, SurfaceCard, ToggleSwitch } from '@/components/ui';
import { buildDefaultAppSharePayload } from '@/core/shareDefaults';
import { cloudCreateTournament, fetchTournamentDetail, isH5Preview } from '@/platform/cloud';
import { useUserProfile } from '@/store/profileStore';
import { tabBarStore } from '@/store/tabBarStore';
import { MODE_LABELS, tournamentStore, type MatchMode } from '@/store/tournamentStore';

const MATCH_MODES: Array<{
  key: MatchMode;
  name: string;
  tag: string;
}> = [
  {
    key: 'multi_rotate',
    name: '多人轮转',
    tag: '自由搭档 · 均衡上场'
  },
  {
    key: 'fixed_pair_rr',
    name: '固定搭档循环',
    tag: '两两固定 · 循环交手'
  },
  {
    key: 'squad_doubles',
    name: '小队双打对抗',
    tag: '红蓝分组 · 积分对决'
  }
];

const ROTATE_PRESETS: Array<{
  label: string;
  name: string;
  courts: number;
  rounds: number;
}> = [
  { label: '6人转', name: '6人转双打局', courts: 1, rounds: 5 },
  { label: '7人转', name: '7人转双打局', courts: 1, rounds: 6 },
  { label: '8人转', name: '8人转双打局', courts: 2, rounds: 4 }
];

export function LaunchTabView({ embedded = false }: { embedded?: boolean }) {
  const userProfile = useUserProfile();
  const [title, setTitle] = useState('');
  const [courtCount, setCourtCount] = useState(2);
  const [roundsCount, setRoundsCount] = useState(4);
  const [pointsPerGame, setPointsPerGame] = useState<11 | 15 | 21>(21);
  const [preferMixedDoubles, setPreferMixedDoubles] = useState(true);
  const [showMoreConfig, setShowMoreConfig] = useState(false);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (mode: MatchMode) => {
    if (creating) return;
    const resolvedName = title.trim() || `${MODE_LABELS[mode]} · ${courtCount}片场`;

    if (isH5Preview()) {
      tournamentStore.createDraftTournament({
        name: resolvedName,
        mode,
        courtCount,
        roundsCount,
        pointsPerGame,
        preferMixedDoubles
      });
      tournamentStore.setSyncState('local', 'H5 本地预览');
      Taro.navigateTo({ url: '/pages/lobby/index' });
      return;
    }

    setCreating(true);
    Taro.showLoading({ title: '正在建局...', mask: true });
    let offlineError = '';
    let targetUrl = '/pages/lobby/index';
    try {
      const creatorName = userProfile.nickName?.trim() || '球员1';
      const creatorSeed = [
        {
          id: `creator_${Date.now()}`,
          name: creatorName,
          gender: userProfile.gender || 'unknown',
          squad: 'A' as const
        }
      ];

      const res = await cloudCreateTournament({
        name: resolvedName,
        mode,
        courts: courtCount,
        pointsPerGame,
        nickname: creatorName,
        creatorGender: userProfile.gender || 'unknown',
        avatar: userProfile.avatar || ''
      });

      if (res.ok && res.data?.tournamentId) {
        const cloudId = res.data.tournamentId;
        const detail = await fetchTournamentDetail(cloudId);
        if (detail) {
          tournamentStore.hydrateFromCloudDoc({
            ...detail,
            courtCount,
            roundsCount,
            pointsPerGame,
            preferMixedDoubles
          });
        } else {
          tournamentStore.createDraftTournament({
            name: resolvedName,
            mode,
            courtCount,
            roundsCount,
            pointsPerGame,
            preferMixedDoubles,
            seedPlayers: creatorSeed,
            cloudId
          });
        }
        targetUrl = `/pages/lobby/index?id=${encodeURIComponent(cloudId)}`;
      } else {
        tournamentStore.createDraftTournament({
          name: resolvedName,
          mode,
          courtCount,
          roundsCount,
          pointsPerGame,
          preferMixedDoubles,
          seedPlayers: creatorSeed
        });
        tournamentStore.setSyncState('error', '离线建局·已存本地');
        offlineError = res.error || '离线建局·已存本地';
      }
    } finally {
      Taro.hideLoading();
      setCreating(false);
    }

    if (offlineError) {
      Taro.showToast({ title: offlineError, icon: 'none' });
    }
    Taro.navigateTo({ url: targetUrl });
  };

  return (
    <View className='min-h-screen bg-court-bg pb-32'>
      <SafeNavBar title='发起' />

      <View className='px-5 pt-3 flex flex-col gap-5 tab-page-fade'>
        {/* Bento 2 列高定浅色快捷工具（玉光快速打水 × 清朗费用 AA） */}
        <View className='grid grid-cols-2 gap-3'>
          <SurfaceCard
            variant='hero-dark'
            onClick={() => Taro.navigateTo({ url: '/pages/water/index' })}
            className='p-4 flex flex-col justify-between min-h-[126px]'
          >
            <View className='flex items-center justify-between'>
              <View className='w-10 h-10 rounded-[13px] bg-brand-50 border border-brand-200/60 flex items-center justify-center'>
                <Droplets size={20} color='#059669' strokeWidth={1.85} />
              </View>
              <ArrowUpRight size={18} color='#9CA3AF' strokeWidth={1.85} />
            </View>
            <View className='mt-4'>
              <Text className='block text-[16px] font-bold text-court-ink tracking-tight'>快速打水</Text>
              <Text className='block mt-0.5 text-[12px] font-semibold text-brand-600'>记一局</Text>
            </View>
          </SurfaceCard>

          <SurfaceCard
            onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
            className='p-4 flex flex-col justify-between min-h-[126px]'
          >
            <View className='flex items-center justify-between'>
              <View className='w-10 h-10 rounded-[13px] bg-accent-blueSoft flex items-center justify-center'>
                <Receipt size={20} color='#2563EB' strokeWidth={1.85} />
              </View>
              <ArrowUpRight size={18} color='#9CA3AF' strokeWidth={1.85} />
            </View>
            <View className='mt-4'>
              <Text className='block text-[16px] font-bold text-court-ink tracking-tight'>费用 AA 计算</Text>
              <Text className='block mt-0.5 text-[12px] font-medium text-court-muted'>场租 · 用球</Text>
            </View>
          </SurfaceCard>
        </View>

        {/* 完整比赛 · iOS Inset Grouped 配置面板 */}
        <View className='flex flex-col gap-3'>
          <SectionHeader
            title='完整比赛'
            right={
              <View
                onClick={() => setShowMoreConfig((v) => !v)}
                className='flex items-center gap-1 active:opacity-70'
              >
                <SlidersHorizontal size={13} color='#111315' strokeWidth={2} />
                <Text className='text-[13px] font-semibold text-court-ink whitespace-nowrap'>
                  {showMoreConfig ? '收起' : '更多设置'}
                </Text>
              </View>
            }
          />

          <SurfaceCard className='overflow-hidden'>
            <View className='px-4 py-2.5 flex items-center justify-between gap-3'>
              <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>场地</Text>
              <SegmentTabs
                size='sm'
                className='w-[216px]'
                value={String(courtCount)}
                onChange={(v) => setCourtCount(Number(v))}
                options={[1, 2, 3, 4].map((c) => ({ key: String(c), label: `${c}片` }))}
              />
            </View>

            <View className='px-4 py-2.5 border-t border-court-line/70 flex items-center justify-between gap-3'>
              <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>分制</Text>
              <SegmentTabs
                size='sm'
                className='w-[216px]'
                value={String(pointsPerGame)}
                onChange={(v) => setPointsPerGame(Number(v) as 11 | 15 | 21)}
                options={([11, 15, 21] as const).map((pts) => ({ key: String(pts), label: `${pts}分` }))}
              />
            </View>

            {showMoreConfig && (
              <>
                <View className='px-4 py-2.5 border-t border-court-line/70 flex items-center justify-between gap-3'>
                  <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>快捷</Text>
                  <View className='flex items-center gap-1.5'>
                    {ROTATE_PRESETS.map((preset) => {
                      const active =
                        title.trim() === preset.name &&
                        courtCount === preset.courts &&
                        roundsCount === preset.rounds;
                      return (
                        <View
                          key={preset.label}
                          onClick={() => {
                            setTitle(preset.name);
                            setCourtCount(preset.courts);
                            setRoundsCount(preset.rounds);
                          }}
                          className={`px-3 py-1 rounded-full tap-pill ${
                            active ? 'bg-brand-500' : 'bg-court-soft'
                          }`}
                        >
                          <Text
                            className={`text-[12px] font-semibold whitespace-nowrap ${
                              active ? 'text-white' : 'text-court-body'
                            }`}
                          >
                            {preset.label}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>

                <View className='px-4 py-2.5 border-t border-court-line/70 flex items-center justify-between gap-3'>
                  <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>轮数</Text>
                  <SegmentTabs
                    size='sm'
                    className='w-[216px]'
                    value={String(roundsCount)}
                    onChange={(v) => setRoundsCount(Number(v))}
                    options={[3, 4, 5, 6].map((r) => ({ key: String(r), label: `${r}轮` }))}
                  />
                </View>

                <View className='px-4 py-2.5 border-t border-court-line/70 flex items-center justify-between gap-3'>
                  <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>名称</Text>
                  <Input
                    value={title}
                    maxlength={24}
                    cursorSpacing={96}
                    onInput={(e) => setTitle(e.detail.value)}
                    placeholder='赛事名称（选填）'
                    className='flex-1 min-w-0 h-[34px] text-right text-[14px] text-court-ink'
                  />
                </View>

                <View className='px-4 py-2.5 border-t border-court-line/70 flex items-center justify-between gap-3'>
                  <Text className='text-[14px] font-medium text-court-ink'>混双均衡</Text>
                  <ToggleSwitch checked={preferMixedDoubles} onChange={setPreferMixedDoubles} />
                </View>
              </>
            )}
          </SurfaceCard>

          <SurfaceCard className='overflow-hidden'>
            {MATCH_MODES.map((m, idx) => {
              const ModeIcon = idx === 0 ? Shuffle : idx === 1 ? Users : Swords;
              return (
                <View
                  key={m.key}
                  className={`px-4 py-3.5 flex items-center justify-between gap-3 ${
                    idx > 0 ? 'border-t border-court-line/70' : ''
                  }`}
                >
                  <View className='flex items-center gap-3 min-w-0 flex-1'>
                    <View
                      className={`w-10 h-10 rounded-[13px] flex items-center justify-center flex-shrink-0 ${
                        idx === 0 ? 'bg-brand-50 border border-brand-200/60' : 'bg-court-soft'
                      }`}
                    >
                      <ModeIcon
                        size={18}
                        color={idx === 0 ? '#059669' : '#4B5563'}
                        strokeWidth={1.85}
                      />
                    </View>
                    <View className='min-w-0 flex-1'>
                      <Text className='block text-[15px] font-bold text-court-ink'>{m.name}</Text>
                      <Text className='block mt-0.5 text-[12px] text-court-muted'>{m.tag}</Text>
                    </View>
                  </View>
                  <AppButton
                    variant={idx === 0 ? 'primary' : 'secondary'}
                    size='md'
                    disabled={creating}
                    primaryCta={idx === 0}
                    className='flex-shrink-0 !px-5 !text-[13px]'
                    onClick={() => handleCreate(m.key)}
                  >
                    去发起
                  </AppButton>
                </View>
              );
            })}
          </SurfaceCard>
        </View>
      </View>
      {!embedded && <FloatingTabBar />}
    </View>
  );
}

export default function LaunchPage() {
  useDidShow(() => {
    tabBarStore.setSelected(1);
  });

  useShareAppMessage(() => {
    const payload = buildDefaultAppSharePayload(1);
    return {
      title: payload.title,
      path: payload.path
    };
  });

  useShareTimeline(() => {
    const payload = buildDefaultAppSharePayload(1);
    return {
      title: payload.title,
      query: payload.timelineQuery
    };
  });

  return <LaunchTabView />;
}
