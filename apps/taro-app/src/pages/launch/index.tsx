import { useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { AppButton, SectionHeader, SurfaceCard, ToggleSwitch } from '@/components/ui';
import { cloudCreateTournament, fetchTournamentDetail, isH5Preview } from '@/platform/cloud';
import { useUserProfile } from '@/store/profileStore';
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

export default function LaunchPage() {
  const userProfile = useUserProfile();
  const [title, setTitle] = useState('');
  const [courtCount, setCourtCount] = useState(2);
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
        roundsCount: 4,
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
            pointsPerGame,
            preferMixedDoubles
          });
        } else {
          tournamentStore.createDraftTournament({
            name: resolvedName,
            mode,
            courtCount,
            roundsCount: 4,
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
          roundsCount: 4,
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
    <View className='min-h-screen bg-court-bg pb-28'>
      <SafeNavBar title='发起' />

      <View className='px-4 pt-1.5 space-y-3.5'>
        {/* 快捷工具组：快速打水 + 费用 AA */}
        <View className='space-y-2 reveal reveal-1'>
          <SurfaceCard
            variant='hero'
            onClick={() => Taro.navigateTo({ url: '/pages/water/index' })}
            className='px-4 py-3.5 flex items-center justify-between gap-3'
          >
            <View className='flex items-center gap-3 min-w-0 flex-1'>
              <View className='w-10 h-10 rounded-[12px] bg-brand-50 flex items-center justify-center flex-shrink-0'>
                <View
                  className='w-[14px] h-[14px] bg-brand-500'
                  style={{
                    borderRadius: '0 50% 50% 50%',
                    transform: 'translateY(1.5px) rotate(45deg)'
                  }}
                />
              </View>
              <Text className='text-[16px] font-bold text-court-ink tracking-tight truncate'>
                快速打水
              </Text>
            </View>
            <View
              data-primary-cta='true'
              className='h-[44px] px-4 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center text-[13px] font-semibold flex-shrink-0 whitespace-nowrap active:scale-95 transition-transform'
            >
              记一局
            </View>
          </SurfaceCard>

          <SurfaceCard
            onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
            className='px-4 py-3 flex items-center justify-between gap-3'
          >
            <View className='flex items-center gap-3 min-w-0 flex-1'>
              <View className='w-10 h-10 rounded-[12px] bg-accent-blueSoft flex items-center justify-center flex-shrink-0'>
                <View className='w-[20px] h-[20px] rounded-full bg-accent-blue flex items-center justify-center'>
                  <Text className='text-[11px] font-bold text-white leading-none tabular-nums'>¥</Text>
                </View>
              </View>
              <Text className='text-[15px] font-semibold text-court-ink truncate'>费用 AA 计算</Text>
            </View>
            <Text className='text-[18px] text-court-muted/60 leading-none flex-shrink-0'>›</Text>
          </SurfaceCard>
        </View>

        {/* 完整比赛 · iOS Inset Grouped 配置面板 */}
        <View className='space-y-2.5 reveal reveal-2'>
          <SectionHeader
            title='完整比赛'
            right={
              <Text
                onClick={() => setShowMoreConfig((v) => !v)}
                className='text-[13px] font-semibold text-brand-600 whitespace-nowrap active:opacity-70'
              >
                {showMoreConfig ? '收起' : '更多设置'}
              </Text>
            }
          />

          <SurfaceCard className='overflow-hidden'>
            <View className='px-4 py-2.5 flex items-center justify-between gap-3'>
              <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>场地</Text>
              <View className='grid grid-cols-4 gap-1 p-[3px] rounded-xl bg-black/[0.06] w-[212px]'>
                {[1, 2, 3, 4].map((c) => (
                  <Text
                    key={c}
                    onClick={() => setCourtCount(c)}
                    className={`py-1.5 text-center rounded-[9px] text-[12px] tabular-nums whitespace-nowrap transition-all ${
                      courtCount === c
                        ? 'bg-white text-court-ink font-semibold shadow-card'
                        : 'text-court-muted font-medium'
                    }`}
                  >
                    {c}片
                  </Text>
                ))}
              </View>
            </View>

            <View className='px-4 py-2.5 border-t border-court-line/70 flex items-center justify-between gap-3'>
              <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>分制</Text>
              <View className='grid grid-cols-3 gap-1 p-[3px] rounded-xl bg-black/[0.06] w-[212px]'>
                {([11, 15, 21] as const).map((pts) => (
                  <Text
                    key={pts}
                    onClick={() => setPointsPerGame(pts)}
                    className={`py-1.5 text-center rounded-[9px] text-[12px] tabular-nums whitespace-nowrap transition-all ${
                      pointsPerGame === pts
                        ? 'bg-white text-court-ink font-semibold shadow-card'
                        : 'text-court-muted font-medium'
                    }`}
                  >
                    {pts}分
                  </Text>
                ))}
              </View>
            </View>

            {showMoreConfig && (
              <>
                <View className='px-4 py-2.5 border-t border-court-line/70 flex items-center justify-between gap-3'>
                  <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>名称</Text>
                  <Input
                    value={title}
                    maxlength={24}
                    onInput={(e) => setTitle(e.detail.value)}
                    placeholder='选填，默认按赛制命名'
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

          <SurfaceCard className='overflow-hidden reveal reveal-3'>
            {MATCH_MODES.map((m, idx) => (
              <View
                key={m.key}
                className={`px-4 py-3 flex items-center justify-between gap-3 ${
                  idx > 0 ? 'border-t border-court-line/70' : ''
                }`}
              >
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[15px] font-semibold text-court-ink'>{m.name}</Text>
                  <Text className='block mt-0.5 text-[12px] text-court-muted'>{m.tag}</Text>
                </View>
                <AppButton
                  variant={idx === 0 ? 'primary' : 'secondary'}
                  size='md'
                  disabled={creating}
                  primaryCta={idx === 0}
                  className='flex-shrink-0 !px-4 !text-[13px]'
                  onClick={() => handleCreate(m.key)}
                >
                  发起并导名单
                </AppButton>
              </View>
            ))}
          </SurfaceCard>
        </View>
      </View>
    </View>
  );
}
