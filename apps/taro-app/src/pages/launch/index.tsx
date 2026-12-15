import { useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { AppButton, SectionHeader, SurfaceCard } from '@/components/ui';
import { cloudCreateTournament } from '@/platform/cloud';
import { MODE_LABELS, tournamentStore, type MatchMode } from '@/store/tournamentStore';

const MATCH_MODES: Array<{
  key: MatchMode;
  name: string;
  badge: string;
  barCls: string;
  desc: string;
}> = [
  {
    key: 'multi_rotate',
    name: '多人轮转（推荐）',
    badge: '93% 球局首选',
    barCls: 'bg-brand-600',
    desc: '自由混搭双打，算法自动均衡出场次数、避开重复搭档与连打'
  },
  {
    key: 'fixed_pair_rr',
    name: '固定搭档循环',
    badge: '双打搭档',
    barCls: 'bg-accent-amber',
    desc: '两人固定成对，按循环赛制两两交手，支持自动/手动编队'
  },
  {
    key: 'squad_doubles',
    name: '小队双打对抗',
    badge: 'A/B 分队',
    barCls: 'bg-accent-blue',
    desc: '红蓝两队分组对抗，自动排阵并累计小队总积分与胜场'
  }
];

export default function LaunchPage() {
  const [title, setTitle] = useState('');
  const [courtCount, setCourtCount] = useState(2);
  const [pointsPerGame, setPointsPerGame] = useState<11 | 15 | 21>(21);
  const [preferMixedDoubles, setPreferMixedDoubles] = useState(true);

  const handleCreate = (mode: MatchMode) => {
    const resolvedName = title.trim() || `${MODE_LABELS[mode]} · ${courtCount}片场`;
    tournamentStore.createDraftTournament({
      name: resolvedName,
      mode,
      courtCount,
      roundsCount: 4,
      pointsPerGame,
      preferMixedDoubles
    });

    tournamentStore.setSyncState('syncing', '正在建局...');
    void cloudCreateTournament({
      name: resolvedName,
      mode,
      courts: courtCount,
      pointsPerGame
    }).then((res) => {
      if (res.offlineFallback) {
        tournamentStore.setSyncState('local', 'H5 本地预览');
      } else if (res.ok) {
        tournamentStore.setSyncState('synced', '云端已建局', res.data?.tournamentId);
      } else {
        tournamentStore.setSyncState('error', '离线建局·已存本地');
      }
    });

    Taro.navigateTo({ url: '/pages/lobby/index' });
  };

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar title='发起球局' showBack subtitle='先选场地与分制，30 秒开赛' />

      <View className='px-4 pt-4 space-y-5'>
        {/* 预设参数卡 */}
        <SurfaceCard className='p-4 space-y-3.5'>
          <View>
            <Text className='block text-[12px] font-bold text-court-muted mb-1.5'>
              球局名称（可选）
            </Text>
            <Input
              value={title}
              onInput={(e) => setTitle(e.detail.value)}
              placeholder='例如：周六晚佛山羽协双打轮转'
              className='h-[42px] px-3.5 rounded-control bg-court-soft border border-court-line text-[14px] text-court-ink'
            />
          </View>

          <View className='flex items-center justify-between pt-1'>
            <Text className='text-[13px] font-bold text-court-ink'>场地数量</Text>
            <View className='flex items-center gap-1.5'>
              {[1, 2, 3, 4].map((c) => (
                <Text
                  key={c}
                  onClick={() => setCourtCount(c)}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-bold border tabular-nums whitespace-nowrap ${
                    courtCount === c
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'bg-court-soft text-court-muted border-court-line'
                  }`}
                >
                  {c}片
                </Text>
              ))}
            </View>
          </View>

          <View className='flex items-center justify-between pt-1'>
            <Text className='text-[13px] font-bold text-court-ink'>每局分制</Text>
            <View className='flex items-center gap-1.5'>
              {([11, 15, 21] as const).map((pts) => (
                <Text
                  key={pts}
                  onClick={() => setPointsPerGame(pts)}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-bold border tabular-nums whitespace-nowrap ${
                    pointsPerGame === pts
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'bg-court-soft text-court-muted border-court-line'
                  }`}
                >
                  {pts}分
                </Text>
              ))}
            </View>
          </View>

          <View className='flex items-center justify-between pt-1 border-t border-court-line/70'>
            <View className='pt-2'>
              <Text className='block text-[13px] font-bold text-court-ink'>混双性别均衡</Text>
              <Text className='block text-[11px] text-court-muted'>优先配对称男女组合</Text>
            </View>
            <Text
              onClick={() => setPreferMixedDoubles((v) => !v)}
              className={`mt-2 px-3 py-1.5 rounded-full text-[12px] font-bold border whitespace-nowrap ${
                preferMixedDoubles
                  ? 'bg-brand-50 text-brand-700 border-brand-500'
                  : 'bg-court-soft text-court-muted border-court-line'
              }`}
            >
              {preferMixedDoubles ? '已开启' : '未开启'}
            </Text>
          </View>
        </SurfaceCard>

        {/* 赛制选择 */}
        <View className='space-y-3'>
          <SectionHeader title='选择赛制并进入大厅' kicker='MATCH FORMAT' />
          {MATCH_MODES.map((m, idx) => (
            <SurfaceCard
              key={m.key}
              variant={idx === 0 ? 'elevated' : 'default'}
              className='p-4 relative overflow-hidden'
            >
              <View className={`absolute left-0 top-0 bottom-0 w-1.5 ${m.barCls}`} />
              <View className='pl-2.5'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[16px] font-extrabold text-court-ink'>{m.name}</Text>
                  <Text className='text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-court-soft text-court-muted border border-court-line whitespace-nowrap'>
                    {m.badge}
                  </Text>
                </View>
                <Text className='block mt-1.5 text-[13px] text-court-muted leading-relaxed'>
                  {m.desc}
                </Text>
                <View className='mt-4 flex items-center justify-end'>
                  <AppButton
                    variant={idx === 0 ? 'primary' : 'dark'}
                    size='md'
                    primaryCta={idx === 0}
                    className='w-[132px]'
                    onClick={() => handleCreate(m.key)}
                  >
                    发起并导名单
                  </AppButton>
                </View>
              </View>
            </SurfaceCard>
          ))}
        </View>

        {/* 轻量工具 */}
        <View className='space-y-3'>
          <SectionHeader title='场边轻量工具' kicker='UTILITIES' />
          <View className='grid grid-cols-2 gap-3'>
            <SurfaceCard className='p-4 flex flex-col justify-between gap-3'>
              <View>
                <Text className='text-[11px] font-bold text-accent-blue'>按分守恒</Text>
                <Text className='block mt-1 text-[15px] font-extrabold text-court-ink'>费用 AA 计算</Text>
                <Text className='block mt-1 text-[12px] text-court-muted'>权重与垫付净额一键发群</Text>
              </View>
              <AppButton
                variant='secondary'
                size='sm'
                block
                onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
              >
                去算账
              </AppButton>
            </SurfaceCard>

            <SurfaceCard className='p-4 flex flex-col justify-between gap-3'>
              <View>
                <Text className='text-[11px] font-bold text-brand-700'>零和守恒</Text>
                <Text className='block mt-1 text-[15px] font-extrabold text-court-ink'>独立打水记账</Text>
                <Text className='block mt-1 text-[12px] text-court-muted'>1 步快记胜负瓶数可撤销</Text>
              </View>
              <AppButton
                variant='secondary'
                size='sm'
                block
                onClick={() => Taro.navigateTo({ url: '/pages/water/index' })}
              >
                去记水账
              </AppButton>
            </SurfaceCard>
          </View>
        </View>
      </View>
    </View>
  );
}
