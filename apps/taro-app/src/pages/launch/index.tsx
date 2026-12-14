import { View, Text, Button } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';

const MATCH_MODES = [
  {
    key: 'multi_rotate',
    name: '多人轮转（推荐）',
    badge: '93% 球局首选',
    accent: 'bg-brand-500',
    desc: '自由混搭双打，算法自动均衡出场次数、避开重复搭档与连打'
  },
  {
    key: 'fixed_pair_rr',
    name: '固定搭档循环',
    badge: '双打搭档',
    accent: 'bg-accent-amber',
    desc: '两人固定成对，按循环赛制两两交手，支持自动/手动编队'
  },
  {
    key: 'squad_doubles',
    name: '小队双打对抗',
    badge: 'A/B 分队',
    accent: 'bg-accent-blue',
    desc: '红蓝两队分组对抗，自动排阵并累计小队总积分与胜场'
  }
];

export default function LaunchPage() {
  const handleSelectMode = (name: string) => {
    Taro.showToast({ title: `已选：${name}`, icon: 'none' });
  };

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar title='发起球局' showBack subtitle='先选赛制开局，赛后可算 AA' />

      <View className='px-4 pt-4 space-y-4'>
        <Text className='block text-[12px] font-bold tracking-wider text-court-muted px-1'>
          羽毛球比赛
        </Text>

        <View className='space-y-3'>
          {MATCH_MODES.map((m, idx) => (
            <View
              key={m.key}
              className={`bg-white rounded-card p-4 border relative overflow-hidden ${
                idx === 0 ? 'border-brand-500/40 shadow-sm' : 'border-court-line'
              }`}
            >
              <View className={`absolute left-0 top-0 bottom-0 w-1.5 ${m.accent}`} />
              <View className='pl-2'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[16px] font-bold text-court-ink'>{m.name}</Text>
                  <Text className='text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600'>
                    {m.badge}
                  </Text>
                </View>
                <Text className='block mt-1.5 text-[13px] text-court-muted leading-relaxed'>
                  {m.desc}
                </Text>
                <View className='mt-4 flex items-center justify-end'>
                  <Button
                    className='w-[112px] h-[40px] leading-[40px] rounded-xl bg-brand-600 text-white text-[14px] font-bold m-0'
                    onClick={() => handleSelectMode(m.name)}
                  >
                    发起
                  </Button>
                </View>
              </View>
            </View>
          ))}
        </View>

        <Text className='block text-[12px] font-bold tracking-wider text-court-muted px-1 pt-2'>
          轻量工具
        </Text>

        <View className='bg-white rounded-card p-4 border border-accent-blue/30 relative overflow-hidden'>
          <View className='absolute left-0 top-0 bottom-0 w-1.5 bg-accent-blue' />
          <View className='pl-2'>
            <View className='flex items-center justify-between gap-2'>
              <Text className='text-[16px] font-bold text-court-ink'>费用 AA 计算</Text>
              <Text className='text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700'>
                按分守恒
              </Text>
            </View>
            <Text className='block mt-1.5 text-[13px] text-court-muted'>
              场租/用球/杂费一键分摊，支持自定义权重与垫付净额，不代收款
            </Text>
            <View className='mt-4 flex items-center justify-end'>
              <Button
                className='w-[112px] h-[40px] leading-[40px] rounded-xl bg-accent-blue text-white text-[14px] font-bold m-0'
                onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
              >
                去算账
              </Button>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}
