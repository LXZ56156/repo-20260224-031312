import { Text, View } from '@tarojs/components';
import type { RosterPlayer } from '@/core/rotation';

interface MiniCourtIndicatorProps {
  teamA: [RosterPlayer, RosterPlayer];
  teamB: [RosterPlayer, RosterPlayer];
  serverSide: 'A' | 'B';
  isEvenServe: boolean;
  serverScore: number;
  onSelectServer?: (side: 'A' | 'B') => void;
}

/**
 * F1 极简双打半场线框（纯 CSS 零图片）：
 * - 按真实羽球规则（偶数分右发球区、奇数分左发球区）高亮当前发球格与对角接发格
 * - 轻点左/右半场可手动切换先发方
 */
export function MiniCourtIndicator({
  teamA,
  teamB,
  serverSide,
  isEvenServe,
  serverScore,
  onSelectServer
}: MiniCourtIndicatorProps) {
  // 俯视视角：左队面对右球网（左队右区=下格，左区=上格）；右队面对左球网（右队右区=上格，左区=下格）
  const aServeTop = serverSide === 'A' && !isEvenServe;
  const aServeBot = serverSide === 'A' && isEvenServe;
  const bRecvTop = serverSide === 'A' && isEvenServe;
  const bRecvBot = serverSide === 'A' && !isEvenServe;

  const bServeTop = serverSide === 'B' && isEvenServe;
  const bServeBot = serverSide === 'B' && !isEvenServe;
  const aRecvTop = serverSide === 'B' && !isEvenServe;
  const aRecvBot = serverSide === 'B' && isEvenServe;

  const cellCls = (isServe: boolean, isRecv: boolean, side: 'A' | 'B') => {
    if (isServe) {
      return side === 'A'
        ? 'bg-brand-100/80 border border-brand-400/60'
        : 'bg-accent-blueSoft border border-accent-blue/40';
    }
    if (isRecv) {
      return 'bg-amber-50/90 border border-accent-amber/45';
    }
    return 'bg-court-soft/65 border border-transparent';
  };

  return (
    <View className='mt-2.5 flex flex-col gap-1.5'>
      <View className='relative rounded-[12px] border border-court-line bg-white p-1 grid grid-cols-2 gap-1.5 overflow-hidden'>
        {/* 居中虚线球网 */}
        <View
          className='absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-0 border-l border-dashed border-court-placeholder/70 pointer-events-none z-10'
        />

        {/* 左半场（A 队） */}
        <View
          onClick={onSelectServer ? () => onSelectServer('A') : undefined}
          className='flex flex-col gap-1 min-w-0'
        >
          <View className={`h-[26px] rounded-[8px] px-2 flex items-center justify-between gap-1 ${cellCls(aServeTop, aRecvTop, 'A')}`}>
            <Text className='text-[11px] font-semibold text-court-ink truncate min-w-0'>
              {teamA[1]?.name || '搭档'}
            </Text>
            {aServeTop && <Text className='text-[10px] font-bold text-brand-700 flex-shrink-0 leading-none'>发</Text>}
            {aRecvTop && <Text className='text-[10px] font-bold text-accent-gold flex-shrink-0 leading-none'>接</Text>}
          </View>
          <View className={`h-[26px] rounded-[8px] px-2 flex items-center justify-between gap-1 ${cellCls(aServeBot, aRecvBot, 'A')}`}>
            <Text className='text-[11px] font-semibold text-court-ink truncate min-w-0'>
              {teamA[0]?.name || '选手'}
            </Text>
            {aServeBot && <Text className='text-[10px] font-bold text-brand-700 flex-shrink-0 leading-none'>发</Text>}
            {aRecvBot && <Text className='text-[10px] font-bold text-accent-gold flex-shrink-0 leading-none'>接</Text>}
          </View>
        </View>

        {/* 右半场（B 队） */}
        <View
          onClick={onSelectServer ? () => onSelectServer('B') : undefined}
          className='flex flex-col gap-1 min-w-0'
        >
          <View className={`h-[26px] rounded-[8px] px-2 flex items-center justify-between gap-1 ${cellCls(bServeTop, bRecvTop, 'B')}`}>
            {bServeTop && <Text className='text-[10px] font-bold text-accent-blue flex-shrink-0 leading-none'>发</Text>}
            {bRecvTop && <Text className='text-[10px] font-bold text-accent-gold flex-shrink-0 leading-none'>接</Text>}
            {!bServeTop && !bRecvTop && <View className='w-1' />}
            <Text className='text-[11px] font-semibold text-court-ink truncate min-w-0 text-right'>
              {teamB[0]?.name || '对手'}
            </Text>
          </View>
          <View className={`h-[26px] rounded-[8px] px-2 flex items-center justify-between gap-1 ${cellCls(bServeBot, bRecvBot, 'B')}`}>
            {bServeBot && <Text className='text-[10px] font-bold text-accent-blue flex-shrink-0 leading-none'>发</Text>}
            {bRecvBot && <Text className='text-[10px] font-bold text-accent-gold flex-shrink-0 leading-none'>接</Text>}
            {!bServeBot && !bRecvBot && <View className='w-1' />}
            <Text className='text-[11px] font-semibold text-court-ink truncate min-w-0 text-right'>
              {teamB[1]?.name || '搭档'}
            </Text>
          </View>
        </View>
      </View>

      <View className='flex items-center justify-between px-1'>
        <Text className='text-[11px] font-medium text-court-muted tabular-nums'>
          {serverSide === 'A' ? '左队' : '右队'}发 · {serverScore}分({isEvenServe ? '偶右' : '奇左'})
        </Text>
        <Text className='text-[11px] font-medium text-court-placeholder'>点半场可切发球</Text>
      </View>
    </View>
  );
}
