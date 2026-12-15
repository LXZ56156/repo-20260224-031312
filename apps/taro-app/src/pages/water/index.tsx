import { useEffect, useMemo, useState } from 'react';
import { View, Text, Button } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  buildWaterSettlementText,
  computeWaterBalances,
  type WaterEntry,
  type WaterPlayer
} from '@/core/waterCalc';
import { useActiveTournament } from '@/store/tournamentStore';

export default function WaterPage() {
  const tournament = useActiveTournament();
  const players: WaterPlayer[] = useMemo(
    () => tournament.players.slice(0, 8).map((p) => ({ id: p.id, name: p.name })),
    [tournament.players]
  );

  const storageKey = `badminton_v7_water_${tournament.id}`;

  const [entries, setEntries] = useState<WaterEntry[]>(() => {
    try {
      const saved = Taro.getStorageSync(storageKey);
      if (Array.isArray(saved)) return saved as WaterEntry[];
    } catch {
      // ignore
    }
    return [
      {
        id: 'w_init_1',
        winners: players.slice(0, 2).map((p) => p.id),
        losers: players.slice(2, 4).map((p) => p.id),
        stake: 1,
        note: '首局热身',
        createdAt: Date.now() - 600000
      }
    ];
  });

  useEffect(() => {
    try {
      Taro.setStorageSync(storageKey, entries);
    } catch {
      // ignore
    }
  }, [storageKey, entries]);

  const [winners, setWinners] = useState<string[]>(() =>
    players.slice(0, 2).map((p) => p.id)
  );
  const [losers, setLosers] = useState<string[]>(() =>
    players.slice(2, 4).map((p) => p.id)
  );
  const [stake, setStake] = useState(1);

  const balances = useMemo(() => computeWaterBalances(players, entries), [players, entries]);
  const nameById = useMemo(
    () => new Map(players.map((p) => [p.id, p.name])),
    [players]
  );

  const togglePick = (id: string, side: 'winner' | 'loser') => {
    if (side === 'winner') {
      setLosers((prev) => prev.filter((x) => x !== id));
      setWinners((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id]
      );
    } else {
      setWinners((prev) => prev.filter((x) => x !== id));
      setLosers((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id]
      );
    }
  };

  const handleRecord = () => {
    if (winners.length === 0 || losers.length === 0 || winners.length !== losers.length) {
      Taro.showToast({ title: '请分别选等额胜方与负方（1v1 或 2v2）', icon: 'none' });
      return;
    }
    setEntries((prev) => [
      {
        id: `w_${Date.now()}`,
        winners: [...winners],
        losers: [...losers],
        stake,
        createdAt: Date.now()
      },
      ...prev
    ]);
    Taro.showToast({ title: `已记 +${stake} 瓶`, icon: 'success' });
  };

  const handleUndo = () => {
    if (entries.length === 0) return;
    setEntries((prev) => prev.slice(1));
    Taro.showToast({ title: '已撤销上一笔', icon: 'none' });
  };

  const handleReset = () => {
    if (entries.length === 0) return;
    setEntries([]);
    Taro.showToast({ title: '已清空当前水账', icon: 'none' });
  };

  const handleCopy = () => {
    const text = buildWaterSettlementText(tournament.name, '瓶水', balances, entries.length);
    Taro.setClipboardData({
      data: text,
      success: () => Taro.showToast({ title: '打水结算已复制', icon: 'success' })
    });
  };

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar title='独立打水记账' subtitle='零和守恒 · 极速 1 步记一局' showBack />

      <View className='px-4 pt-4 space-y-4'>
        {/* 净胜瓶数总览 */}
        <View className='bg-white rounded-hero p-4 border border-court-line shadow-sm space-y-3'>
          <View className='flex items-center justify-between gap-2'>
            <View>
              <Text className='block text-[15px] font-extrabold text-court-ink'>
                当前水账（共 {entries.length} 笔）
              </Text>
              <Text className='block text-[11px] text-court-muted mt-0.5'>
                娱乐记账，对称记局严格零和
              </Text>
            </View>
            <View className='flex items-center gap-1.5 flex-shrink-0'>
              {entries.length > 0 && (
                <Text
                  onClick={handleReset}
                  className='px-2.5 py-1.5 rounded-full bg-slate-100 text-court-muted text-[11px] font-bold active:opacity-70'
                >
                  清空
                </Text>
              )}
              <Text
                onClick={handleCopy}
                className='px-3 py-1.5 rounded-full bg-brand-50 text-brand-700 text-[11px] font-bold border border-brand-100 active:opacity-70'
              >
                复制结算
              </Text>
            </View>
          </View>

          <View className='grid grid-cols-2 gap-2'>
            {balances.map((row) => (
              <View
                key={row.id}
                className='px-3 py-2.5 rounded-xl bg-court-bg flex items-center justify-between gap-2'
              >
                <Text className='text-[13px] font-bold text-court-ink truncate'>{row.name}</Text>
                <Text
                  className={`text-[14px] font-black tabular-nums flex-shrink-0 ${
                    row.netBottles > 0
                      ? 'text-brand-600'
                      : row.netBottles < 0
                      ? 'text-rose-500'
                      : 'text-slate-400'
                  }`}
                >
                  {row.netBottles > 0 ? `+${row.netBottles}` : row.netBottles} 瓶
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* 极速记一笔 */}
        <View className='bg-white rounded-card p-4 border border-brand-100 space-y-3'>
          <View className='flex items-center justify-between'>
            <Text className='text-[15px] font-bold text-court-ink'>快记一局</Text>
            <View className='flex items-center gap-1.5'>
              {[1, 2, 3].map((n) => (
                <Text
                  key={n}
                  onClick={() => setStake(n)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    stake === n
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'bg-court-bg text-court-muted border-court-line'
                  }`}
                >
                  {n}瓶
                </Text>
              ))}
            </View>
          </View>

          <View className='space-y-2'>
            <Text className='block text-[11px] font-bold text-brand-700'>
              胜方（+{stake}瓶，最多选 2 人）
            </Text>
            <View className='flex flex-wrap gap-1.5'>
              {players.map((p) => {
                const active = winners.includes(p.id);
                return (
                  <Text
                    key={`w_${p.id}`}
                    onClick={() => togglePick(p.id, 'winner')}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border ${
                      active
                        ? 'bg-brand-600 text-white border-brand-600'
                        : 'bg-court-bg text-court-ink border-court-line'
                    }`}
                  >
                    {p.name}
                  </Text>
                );
              })}
            </View>
          </View>

          <View className='space-y-2'>
            <Text className='block text-[11px] font-bold text-rose-600'>
              负方（-{stake}瓶，最多选 2 人）
            </Text>
            <View className='flex flex-wrap gap-1.5'>
              {players.map((p) => {
                const active = losers.includes(p.id);
                return (
                  <Text
                    key={`l_${p.id}`}
                    onClick={() => togglePick(p.id, 'loser')}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border ${
                      active
                        ? 'bg-rose-500 text-white border-rose-500'
                        : 'bg-court-bg text-court-ink border-court-line'
                    }`}
                  >
                    {p.name}
                  </Text>
                );
              })}
            </View>
          </View>

          <View className='flex items-center gap-2 pt-1'>
            <Button
              onClick={handleRecord}
              className='flex-1 h-[42px] leading-[42px] rounded-xl bg-brand-600 text-white text-[14px] font-bold m-0'
            >
              记一笔（±{stake} 瓶）
            </Button>
            {entries.length > 0 && (
              <Button
                onClick={handleUndo}
                className='w-[84px] h-[42px] leading-[42px] rounded-xl bg-slate-100 text-slate-700 text-[13px] font-bold m-0'
              >
                撤销
              </Button>
            )}
          </View>
        </View>

        {/* 流水记录 */}
        {entries.length > 0 && (
          <View className='space-y-2'>
            <Text className='block text-[13px] font-bold text-court-ink px-1'>最近流水</Text>
            {entries.slice(0, 6).map((e, idx) => (
              <View
                key={e.id}
                className='bg-white rounded-card px-4 py-3 border border-court-line flex items-center justify-between gap-2'
              >
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[13px] font-bold text-court-ink truncate'>
                    {e.winners.map((id) => nameById.get(id) || id).join(' / ')} 胜{' '}
                    {e.losers.map((id) => nameById.get(id) || id).join(' / ')}
                  </Text>
                  <Text className='block text-[11px] text-court-muted mt-0.5'>
                    第 {entries.length - idx} 笔{e.note ? ` · ${e.note}` : ''}
                  </Text>
                </View>
                <Text className='px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[12px] font-bold flex-shrink-0'>
                  ±{e.stake} 瓶
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}
