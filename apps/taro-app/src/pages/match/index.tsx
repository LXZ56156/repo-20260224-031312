import { useMemo, useState } from 'react';
import { View, Text, Button, CustomWrapper } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  computeStandings,
  generateDoublesSchedule,
  type DoublesMatch,
  type RosterPlayer
} from '@/core/rotation';

const DEMO_PLAYERS: RosterPlayer[] = [
  { id: 'p1', name: '林子轩', gender: 'male' },
  { id: 'p2', name: '陈思琪', gender: 'female' },
  { id: 'p3', name: '阿杰', gender: 'male' },
  { id: 'p4', name: '小周', gender: 'female' },
  { id: 'p5', name: '老王', gender: 'male' },
  { id: 'p6', name: '晓敏', gender: 'female' },
  { id: 'p7', name: '大飞', gender: 'male' },
  { id: 'p8', name: '佳佳', gender: 'female' }
];

function createInitialMatches(): DoublesMatch[] {
  const list = generateDoublesSchedule(DEMO_PLAYERS, 2, 4);
  if (list[0]) {
    list[0].scoreA = 21;
    list[0].scoreB = 17;
    list[0].status = 'finished';
  }
  if (list[1]) {
    list[1].scoreA = 18;
    list[1].scoreB = 21;
    list[1].status = 'finished';
  }
  if (list[2]) {
    list[2].scoreA = 14;
    list[2].scoreB = 12;
    list[2].status = 'playing';
  }
  if (list[3]) {
    list[3].status = 'playing';
  }
  return list;
}

function PlayerChip({ player }: { player: RosterPlayer }) {
  const dotCls =
    player.gender === 'female'
      ? 'bg-rose-400'
      : player.gender === 'male'
      ? 'bg-sky-500'
      : 'bg-amber-400';

  return (
    <View className='flex items-center gap-1.5 min-w-0'>
      <View className={`w-2 h-2 rounded-full flex-shrink-0 ${dotCls}`} />
      <Text className='text-[14px] font-bold text-court-ink truncate'>{player.name}</Text>
    </View>
  );
}

interface MatchCardProps {
  match: DoublesMatch;
  onUpdateScore: (id: string, deltaA: number, deltaB: number) => void;
  onQuickFinish: (id: string, winner: 'A' | 'B') => void;
  onFinishToggle: (id: string) => void;
}

/**
 * 使用 Taro <CustomWrapper> 隔离单场记分卡：
 * 在微信小程序端点击 +1 / -1 时，仅局部 setData 当前卡片，避免整页重绘卡顿。
 */
function MatchScoreCard({
  match,
  onUpdateScore,
  onQuickFinish,
  onFinishToggle
}: MatchCardProps) {
  const isFinished = match.status === 'finished';
  const aWinning = match.scoreA > match.scoreB;
  const bWinning = match.scoreB > match.scoreA;

  return (
    <CustomWrapper>
      <View
        className={`bg-white rounded-card p-4 border shadow-sm ${
          match.status === 'playing' ? 'border-brand-500/40' : 'border-court-line'
        }`}
      >
        {/* 顶栏：轮次 + 场地 + 状态 */}
        <View className='flex items-center justify-between mb-3'>
          <View className='flex items-center gap-2'>
            <Text className='px-2 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-bold'>
              {match.court}号场
            </Text>
            <Text className='text-[12px] font-semibold text-court-muted'>
              第 {match.round} 轮
            </Text>
          </View>
          <Text
            onClick={() => onFinishToggle(match.id)}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              isFinished
                ? 'bg-slate-100 text-slate-600 border-slate-200'
                : match.status === 'playing'
                ? 'bg-brand-50 text-brand-700 border-brand-100'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {isFinished ? '已完赛 · 点此修改' : match.status === 'playing' ? '进行中' : '待上场'}
          </Text>
        </View>

        {/* 对阵与大比分 */}
        <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2'>
          {/* A 队 */}
          <View className='space-y-1.5 min-w-0'>
            <PlayerChip player={match.teamA[0]} />
            <PlayerChip player={match.teamA[1]} />
          </View>

          {/* 中央比分盘 */}
          <View className='flex items-center gap-2 px-3 py-2 rounded-2xl bg-court-bg'>
            <Text
              className={`text-[24px] font-black tabular-nums leading-none ${
                aWinning ? 'text-brand-600' : 'text-court-ink'
              }`}
            >
              {match.scoreA}
            </Text>
            <Text className='text-[14px] font-bold text-slate-400'>:</Text>
            <Text
              className={`text-[24px] font-black tabular-nums leading-none ${
                bWinning ? 'text-brand-600' : 'text-court-ink'
              }`}
            >
              {match.scoreB}
            </Text>
          </View>

          {/* B 队 */}
          <View className='space-y-1.5 min-w-0 items-end flex flex-col'>
            <PlayerChip player={match.teamB[0]} />
            <PlayerChip player={match.teamB[1]} />
          </View>
        </View>

        {/* 单手快录控制区（未完赛时展开） */}
        {!isFinished && (
          <View className='mt-3.5 pt-3 border-t border-court-line space-y-2'>
            <View className='flex items-center justify-between gap-1.5'>
              <View className='flex items-center gap-1 flex-shrink-0'>
                <Text
                  onClick={() => onUpdateScore(match.id, -1, 0)}
                  className='w-8 h-8 leading-8 text-center rounded-lg bg-slate-100 text-slate-700 text-[15px] font-bold active:opacity-70'
                >
                  -
                </Text>
                <Text
                  onClick={() => onUpdateScore(match.id, 1, 0)}
                  className='w-10 h-8 leading-8 text-center rounded-lg bg-brand-50 text-brand-700 text-[13px] font-bold border border-brand-100 active:opacity-70'
                >
                  +1
                </Text>
              </View>

              <Text
                onClick={() => onFinishToggle(match.id)}
                className='px-3.5 h-8 leading-8 rounded-lg bg-brand-600 text-white text-[12px] font-bold whitespace-nowrap flex-shrink-0 active:opacity-80'
              >
                结束本场
              </Text>

              <View className='flex items-center gap-1 flex-shrink-0'>
                <Text
                  onClick={() => onUpdateScore(match.id, 0, 1)}
                  className='w-10 h-8 leading-8 text-center rounded-lg bg-brand-50 text-brand-700 text-[13px] font-bold border border-brand-100 active:opacity-70'
                >
                  +1
                </Text>
                <Text
                  onClick={() => onUpdateScore(match.id, 0, -1)}
                  className='w-8 h-8 leading-8 text-center rounded-lg bg-slate-100 text-slate-700 text-[15px] font-bold active:opacity-70'
                >
                  -
                </Text>
              </View>
            </View>

            <View className='flex items-center justify-between text-[11px] text-court-muted'>
              <Text
                onClick={() => onQuickFinish(match.id, 'A')}
                className='px-2 py-0.5 rounded bg-slate-100 text-slate-600 active:opacity-70'
              >
                左队 21:15 胜
              </Text>
              <Text
                onClick={() => onQuickFinish(match.id, 'B')}
                className='px-2 py-0.5 rounded bg-slate-100 text-slate-600 active:opacity-70'
              >
                右队 15:21 胜
              </Text>
            </View>
          </View>
        )}
      </View>
    </CustomWrapper>
  );
}

export default function MatchPage() {
  const [tab, setTab] = useState<'schedule' | 'standings'>('schedule');
  const [matches, setMatches] = useState<DoublesMatch[]>(createInitialMatches);

  const standings = useMemo(
    () => computeStandings(DEMO_PLAYERS, matches),
    [matches]
  );

  const finishedCount = matches.filter((m) => m.status === 'finished').length;

  const handleUpdateScore = (id: string, deltaA: number, deltaB: number) => {
    setMatches((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        return {
          ...m,
          status: 'playing',
          scoreA: Math.max(0, Math.min(30, m.scoreA + deltaA)),
          scoreB: Math.max(0, Math.min(30, m.scoreB + deltaB))
        };
      })
    );
  };

  const handleQuickFinish = (id: string, winner: 'A' | 'B') => {
    setMatches((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              scoreA: winner === 'A' ? 21 : 15,
              scoreB: winner === 'B' ? 21 : 15,
              status: 'finished'
            }
          : m
      )
    );
  };

  const handleFinishToggle = (id: string) => {
    setMatches((prev) =>
      prev.map((m) =>
        m.id === id
          ? { ...m, status: m.status === 'finished' ? 'playing' : 'finished' }
          : m
      )
    );
  };

  return (
    <View className='min-h-screen bg-court-bg pb-24'>
      <SafeNavBar
        title='赛程与现场录分'
        subtitle={`已完成 ${finishedCount} / ${matches.length} 场 · 2 片场地`}
        showBack
      />

      <View className='px-4 pt-3 space-y-4'>
        {/* 顶部分段切换器 */}
        <View className='grid grid-cols-2 p-1 rounded-xl bg-white border border-court-line'>
          <Text
            onClick={() => setTab('schedule')}
            className={`text-center py-2 rounded-lg text-[13px] font-bold ${
              tab === 'schedule' ? 'bg-brand-600 text-white' : 'text-court-muted'
            }`}
          >
            现场赛程 ({matches.length})
          </Text>
          <Text
            onClick={() => setTab('standings')}
            className={`text-center py-2 rounded-lg text-[13px] font-bold ${
              tab === 'standings' ? 'bg-brand-600 text-white' : 'text-court-muted'
            }`}
          >
            实时战绩榜
          </Text>
        </View>

        {tab === 'schedule' ? (
          <View className='space-y-3'>
            {matches.map((m) => (
              <MatchScoreCard
                key={m.id}
                match={m}
                onUpdateScore={handleUpdateScore}
                onQuickFinish={handleQuickFinish}
                onFinishToggle={handleFinishToggle}
              />
            ))}
          </View>
        ) : (
          <View className='bg-white rounded-card border border-court-line overflow-hidden'>
            <View className='grid grid-cols-[44px_1fr_64px_64px] px-4 py-2.5 bg-slate-50 border-b border-court-line text-[11px] font-bold text-court-muted'>
              <Text>排名</Text>
              <Text>球友</Text>
              <Text className='text-right'>胜-负</Text>
              <Text className='text-right'>净胜分</Text>
            </View>
            {standings.map((row, idx) => (
              <View
                key={row.player.id}
                className='grid grid-cols-[44px_1fr_64px_64px] items-center px-4 py-3 border-b border-court-line last:border-b-0'
              >
                <Text
                  className={`text-[14px] font-black ${
                    idx === 0
                      ? 'text-amber-500'
                      : idx === 1
                      ? 'text-slate-500'
                      : idx === 2
                      ? 'text-orange-500'
                      : 'text-court-muted'
                  }`}
                >
                  #{idx + 1}
                </Text>
                <PlayerChip player={row.player} />
                <Text className='text-right text-[13px] font-bold text-court-ink tabular-nums'>
                  {row.wins}-{row.losses}
                </Text>
                <Text
                  className={`text-right text-[13px] font-bold tabular-nums ${
                    row.pointDiff > 0
                      ? 'text-brand-600'
                      : row.pointDiff < 0
                      ? 'text-rose-500'
                      : 'text-court-muted'
                  }`}
                >
                  {row.pointDiff > 0 ? `+${row.pointDiff}` : row.pointDiff}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* 底部快捷跳转 */}
      <View className='fixed bottom-0 left-0 right-0 z-20 bg-white/95 border-t border-court-line px-4 py-3 flex items-center gap-2.5'>
        <Button
          onClick={() => Taro.navigateTo({ url: '/pages/lobby/index' })}
          className='flex-1 h-[42px] leading-[42px] rounded-xl bg-court-bg text-court-ink text-[14px] font-bold m-0'
        >
          调整名单
        </Button>
        <Button
          onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
          className='flex-1 h-[42px] leading-[42px] rounded-xl bg-brand-600 text-white text-[14px] font-bold m-0'
        >
          赛后算 AA
        </Button>
      </View>
    </View>
  );
}
