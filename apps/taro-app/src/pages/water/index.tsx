import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  AppButton,
  SectionHeader,
  SurfaceCard
} from '@/components/ui';
import {
  buildWaterSettlementText,
  computeWaterBalances,
  type WaterEntry,
  type WaterPlayer
} from '@/core/waterCalc';
import { isH5Preview } from '@/platform/cloud';
import { useActiveTournament } from '@/store/tournamentStore';

export default function WaterPage() {
  const tournament = useActiveTournament();
  const h5 = isH5Preview();
  const [extraPlayers, setExtraPlayers] = useState<WaterPlayer[]>([]);
  const [newPlayerName, setNewPlayerName] = useState('');
  const seqRef = useRef(0);

  const players: WaterPlayer[] = useMemo(() => {
    const base = tournament.players.map((p) => ({ id: p.id, name: p.name }));
    const seen = new Set(base.map((p) => p.id));
    return [...base, ...extraPlayers.filter((p) => !seen.has(p.id))];
  }, [tournament.players, extraPlayers]);

  const storageKey = `badminton_v7_water_${tournament.id}`;
  const loadedKeyRef = useRef(storageKey);

  const loadEntriesForKey = (key: string): WaterEntry[] => {
    try {
      const saved = Taro.getStorageSync(key);
      if (Array.isArray(saved)) return saved as WaterEntry[];
    } catch {
      // ignore
    }
    if (!h5 || players.length < 4) return [];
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
  };

  const [entries, setEntries] = useState<WaterEntry[]>(() => loadEntriesForKey(storageKey));

  useEffect(() => {
    if (loadedKeyRef.current !== storageKey) {
      loadedKeyRef.current = storageKey;
      setEntries(loadEntriesForKey(storageKey));
      setWinners(players.slice(0, Math.min(2, players.length)).map((p) => p.id));
      setLosers(players.slice(2, Math.min(4, players.length)).map((p) => p.id));
      return;
    }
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

  const handleAddWaterPlayer = () => {
    const clean = newPlayerName.trim();
    if (!clean) return;
    if (players.some((p) => p.name.trim().toLowerCase() === clean.toLowerCase())) {
      Taro.showToast({ title: '该球友已在名单中', icon: 'none' });
      return;
    }
    seqRef.current += 1;
    setExtraPlayers((prev) => [...prev, { id: `wp_${Date.now()}_${seqRef.current}`, name: clean }]);
    setNewPlayerName('');
  };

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
    seqRef.current += 1;
    setEntries((prev) => [
      {
        id: `w_${Date.now()}_${seqRef.current}`,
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
    Taro.showModal({
      title: '确认清空水账',
      content: `确定要清空当前 ${entries.length} 笔打水记录吗？此操作不可撤销。`,
      confirmText: '确认清空',
      confirmColor: '#DC2626',
      success: (res) => {
        if (res.confirm) {
          setEntries([]);
          Taro.showToast({ title: '已清空当前水账', icon: 'none' });
        }
      }
    });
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
        <SurfaceCard variant='hero' className='p-4 space-y-3 reveal reveal-1'>
          <View className='flex items-center justify-between gap-2'>
            <View>
              <Text className='block text-[15px] font-extrabold text-court-ink tabular-nums'>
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
                  className='px-2.5 py-1 rounded-full bg-white text-court-muted border border-court-line text-[11px] font-bold whitespace-nowrap active:opacity-70'
                >
                  清空
                </Text>
              )}
              <Text
                onClick={handleCopy}
                className='px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-[11px] font-bold border border-brand-200 whitespace-nowrap active:opacity-70'
              >
                复制结算
              </Text>
            </View>
          </View>

          <View className='grid grid-cols-2 gap-2'>
            {balances.map((row) => (
              <View
                key={row.id}
                className='px-3 py-2.5 rounded-control bg-white/95 border border-court-line flex items-center justify-between gap-2'
              >
                <Text className='text-[13px] font-extrabold text-court-ink truncate'>{row.name}</Text>
                <Text
                  className={`text-[14px] font-black tabular-nums flex-shrink-0 whitespace-nowrap ${
                    row.netBottles > 0
                      ? 'text-brand-600'
                      : row.netBottles < 0
                      ? 'text-accent-rose'
                      : 'text-court-muted'
                  }`}
                >
                  {row.netBottles > 0 ? `+${row.netBottles}` : row.netBottles} 瓶
                </Text>
              </View>
            ))}
          </View>

          <View className='flex items-center gap-2 pt-1'>
            <Input
              value={newPlayerName}
              maxlength={16}
              placeholder='临时加打水球友（如：阿杰）'
              onInput={(e) => setNewPlayerName(e.detail.value)}
              onConfirm={handleAddWaterPlayer}
              className='flex-1 h-[36px] px-3 rounded-control bg-white/95 border border-court-line text-[12px] text-court-ink'
            />
            <Text
              onClick={handleAddWaterPlayer}
              className='px-3 py-2 rounded-control bg-brand-500 text-white text-[12px] font-bold whitespace-nowrap active:opacity-80'
            >
              + 加人
            </Text>
          </View>
        </SurfaceCard>

        {/* 极速记一笔 */}
        <SurfaceCard className='p-4 space-y-3.5 reveal reveal-2'>
          <View className='flex items-center justify-between'>
            <Text className='text-[15px] font-extrabold text-court-ink'>快记一局</Text>
            <View className='flex items-center gap-1.5'>
              {[1, 2, 3].map((n) => (
                <Text
                  key={n}
                  onClick={() => setStake(n)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border tabular-nums whitespace-nowrap transition-all duration-150 active:scale-95 ${
                    stake === n
                      ? 'bg-brand-500 text-white border-brand-500 shadow-card'
                      : 'bg-court-soft text-court-muted border-court-line'
                  }`}
                >
                  {n}瓶
                </Text>
              ))}
            </View>
          </View>

          <View className='space-y-2'>
            <Text className='block text-[11px] font-bold text-brand-700 tabular-nums'>
              胜方（+{stake}瓶，最多选 2 人）
            </Text>
            <View className='grid grid-cols-4 gap-1.5'>
              {players.map((p) => {
                const active = winners.includes(p.id);
                return (
                  <Text
                    key={`w_${p.id}`}
                    onClick={() => togglePick(p.id, 'winner')}
                    className={`px-1.5 py-1.5 text-center rounded-full text-[12px] font-bold border truncate transition-all duration-150 active:scale-95 ${
                      active
                        ? 'bg-brand-500 text-white border-brand-500 shadow-card'
                        : 'bg-court-soft text-court-ink border-court-line'
                    }`}
                  >
                    {active ? `✓ ${p.name}` : p.name}
                  </Text>
                );
              })}
            </View>
          </View>

          <View className='space-y-2'>
            <Text className='block text-[11px] font-bold text-accent-rose tabular-nums'>
              负方（-{stake}瓶，最多选 2 人）
            </Text>
            <View className='grid grid-cols-4 gap-1.5'>
              {players.map((p) => {
                const active = losers.includes(p.id);
                return (
                  <Text
                    key={`l_${p.id}`}
                    onClick={() => togglePick(p.id, 'loser')}
                    className={`px-1.5 py-1.5 text-center rounded-full text-[12px] font-bold border truncate transition-all duration-150 active:scale-95 ${
                      active
                        ? 'bg-accent-rose text-white border-accent-rose shadow-card'
                        : 'bg-court-soft text-court-ink border-court-line'
                    }`}
                  >
                    {active ? `✕ ${p.name}` : p.name}
                  </Text>
                );
              })}
            </View>
          </View>

          <View className='flex items-center gap-2.5 pt-1'>
            <AppButton
              size='md'
              primaryCta
              className='flex-1'
              onClick={handleRecord}
            >
              记一笔（±{stake} 瓶）
            </AppButton>
            {entries.length > 0 && (
              <AppButton
                variant='ghost'
                size='md'
                className='w-[84px]'
                onClick={handleUndo}
              >
                撤销
              </AppButton>
            )}
          </View>
        </SurfaceCard>

        {/* 流水记录 */}
        {entries.length > 0 && (
          <View className='space-y-2.5 reveal reveal-3'>
            <SectionHeader title='最近流水' />
            {entries.slice(0, 6).map((e, idx) => (
              <SurfaceCard
                key={e.id}
                className='px-4 py-3 flex items-center justify-between gap-2'
              >
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[13px] font-extrabold text-court-ink truncate'>
                    {e.winners.map((id) => nameById.get(id) || id).join(' / ')} 胜{' '}
                    {e.losers.map((id) => nameById.get(id) || id).join(' / ')}
                  </Text>
                  <Text className='block text-[11px] text-court-muted mt-0.5 tabular-nums'>
                    第 {entries.length - idx} 笔{e.note ? ` · ${e.note}` : ''}
                  </Text>
                </View>
                <Text className='px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[12px] font-extrabold flex-shrink-0 tabular-nums whitespace-nowrap'>
                  ±{e.stake} 瓶
                </Text>
              </SurfaceCard>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}
