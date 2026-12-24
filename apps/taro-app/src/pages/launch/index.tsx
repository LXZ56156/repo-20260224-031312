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
  badge: string;
  badgeCls: string;
  desc: string;
}> = [
  {
    key: 'multi_rotate',
    name: '多人轮转（推荐）',
    badge: '93% 球局首选',
    badgeCls: 'bg-brand-50 text-brand-700 border-brand-200',
    desc: '自由混搭双打，算法自动均衡出场次数、避开重复搭档与连打'
  },
  {
    key: 'fixed_pair_rr',
    name: '固定搭档循环',
    badge: '双打搭档',
    badgeCls: 'bg-amber-50 text-amber-700 border-amber-200',
    desc: '两人固定成对，按循环赛制两两交手，支持自动/手动编队'
  },
  {
    key: 'squad_doubles',
    name: '小队双打对抗',
    badge: '红蓝分队',
    badgeCls: 'bg-accent-blueSoft text-accent-blue border-blue-200',
    desc: '红蓝两队分组对抗，自动排阵并累计小队总积分与胜场'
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
    <View className='min-h-screen bg-court-bg pb-24'>
      <SafeNavBar title='发起' subtitle='快速打水，或发起完整比赛' />

      <View className='px-4 pt-3.5 space-y-4'>
        {/* 顶部第一张卡：承袭线上 main 老用户最熟悉的「快速打水」习惯位置 */}
        <SurfaceCard variant='hero' className='p-4 reveal reveal-1'>
          <View className='flex items-center justify-between gap-2'>
            <View className='min-w-0 flex-1'>
              <View className='flex items-center gap-2'>
                <Text className='text-[17px] font-extrabold text-court-ink'>快速打水</Text>
                <Text className='px-2 py-0.5 rounded-full bg-white/90 border border-brand-200 text-[10px] font-bold text-brand-700 whitespace-nowrap'>
                  独立记账
                </Text>
              </View>
              <Text className='block mt-1 text-[12px] text-court-muted'>
                球局输赢记水专用，1 步快记胜负瓶数并支持随时撤销
              </Text>
            </View>
          </View>
          <View className='mt-3'>
            <AppButton
              variant='primary'
              size='md'
              block
              primaryCta
              onClick={() => Taro.navigateTo({ url: '/pages/water/index' })}
            >
              新建打水 · 去记水账
            </AppButton>
          </View>
        </SurfaceCard>

        {/* 轻量费用结算条（不抢占顶部打水入口） */}
        <SurfaceCard
          onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
          className='px-4 py-3 flex items-center justify-between gap-3 reveal reveal-2'
        >
          <View className='min-w-0 flex-1'>
            <View className='flex items-center gap-1.5'>
              <Text className='text-[15px] font-extrabold text-court-ink'>费用 AA 计算</Text>
              <Text className='px-2 py-0.5 rounded-full bg-accent-blueSoft text-[10px] font-bold text-accent-blue whitespace-nowrap'>
                按分守恒
              </Text>
            </View>
            <Text className='block mt-0.5 text-[12px] text-court-muted truncate'>
              场租/用球精确均摊，支持权重与垫付净额一键发群
            </Text>
          </View>
          <Text className='px-3 py-1.5 rounded-full bg-court-soft border border-court-line text-[12px] font-bold text-court-ink flex-shrink-0 whitespace-nowrap'>
            去算账 ›
          </Text>
        </SurfaceCard>

        {/* 完整比赛区域 */}
        <View className='space-y-3 reveal reveal-3'>
          <SectionHeader
            title='完整比赛'
            right={
              <Text
                onClick={() => setShowMoreConfig((v) => !v)}
                className='px-2.5 py-0.5 rounded-full bg-white border border-court-line text-[11px] font-bold text-brand-700 whitespace-nowrap'
              >
                {showMoreConfig ? '收起设置' : '名称与混双设置'}
              </Text>
            }
          />

          {/* 紧凑场地/分制快选条 */}
          <SurfaceCard className='p-3.5 space-y-2.5'>
            <View className='flex items-center justify-between gap-3'>
              <Text className='text-[13px] font-bold text-court-ink flex-shrink-0'>场地数量</Text>
              <View className='grid grid-cols-4 gap-1.5 w-[216px]'>
                {[1, 2, 3, 4].map((c) => (
                  <Text
                    key={c}
                    onClick={() => setCourtCount(c)}
                    className={`py-1.5 text-center rounded-full text-[12px] font-bold border tabular-nums whitespace-nowrap transition-all duration-150 active:scale-95 ${
                      courtCount === c
                        ? 'bg-brand-500 text-white border-brand-500 shadow-card'
                        : 'bg-court-soft text-court-muted border-court-line'
                    }`}
                  >
                    {c}片
                  </Text>
                ))}
              </View>
            </View>

            <View className='flex items-center justify-between gap-3'>
              <Text className='text-[13px] font-bold text-court-ink flex-shrink-0'>每局分制</Text>
              <View className='grid grid-cols-3 gap-1.5 w-[216px]'>
                {([11, 15, 21] as const).map((pts) => (
                  <Text
                    key={pts}
                    onClick={() => setPointsPerGame(pts)}
                    className={`py-1.5 text-center rounded-full text-[12px] font-bold border tabular-nums whitespace-nowrap transition-all duration-150 active:scale-95 ${
                      pointsPerGame === pts
                        ? 'bg-brand-500 text-white border-brand-500 shadow-card'
                        : 'bg-court-soft text-court-muted border-court-line'
                    }`}
                  >
                    {pts}分
                  </Text>
                ))}
              </View>
            </View>

            {showMoreConfig && (
              <View className='sheet-up pt-2.5 border-t border-court-line/70 space-y-3'>
                <View>
                  <Text className='block text-[12px] font-bold text-court-muted mb-1.5'>
                    球局名称（可选）
                  </Text>
                  <Input
                    value={title}
                    maxlength={24}
                    onInput={(e) => setTitle(e.detail.value)}
                    placeholder='例如：周六晚佛山羽协双打轮转'
                    className='h-[40px] px-3 rounded-control bg-court-soft border border-court-line text-[13px] text-court-ink'
                  />
                </View>

                <View className='flex items-center justify-between'>
                  <View>
                    <Text className='block text-[13px] font-bold text-court-ink'>混双性别均衡</Text>
                    <Text className='block text-[11px] text-court-muted mt-0.5'>
                      优先配对称男女组合
                    </Text>
                  </View>
                  <ToggleSwitch checked={preferMixedDoubles} onChange={setPreferMixedDoubles} />
                </View>
              </View>
            )}
          </SurfaceCard>

          {MATCH_MODES.map((m, idx) => (
            <SurfaceCard key={m.key} className='p-4'>
              <View className='flex items-center justify-between gap-2'>
                <Text className='text-[16px] font-extrabold text-court-ink'>{m.name}</Text>
                <Text
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border whitespace-nowrap ${m.badgeCls}`}
                >
                  {m.badge}
                </Text>
              </View>
              <Text className='block mt-1.5 text-[13px] text-court-muted leading-relaxed'>
                {m.desc}
              </Text>
              <View className='mt-3.5'>
                <AppButton
                  variant={idx === 0 ? 'primary' : 'secondary'}
                  size='md'
                  block
                  disabled={creating}
                  primaryCta={idx === 0}
                  onClick={() => handleCreate(m.key)}
                >
                  发起并导名单
                </AppButton>
              </View>
            </SurfaceCard>
          ))}
        </View>
      </View>
    </View>
  );
}
