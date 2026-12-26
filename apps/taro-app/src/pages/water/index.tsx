import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { Droplets } from 'lucide-react-taro';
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
import { copyTextWithToast } from '@/platform/clipboard';
import { isH5Preview } from '@/platform/cloud';
import { useActiveTournament } from '@/store/tournamentStore';

interface PersistedWaterState {
  entries: WaterEntry[];
  extraPlayers: WaterPlayer[];
}

function createInitialH5Entries(basePlayers: WaterPlayer[], h5: boolean): WaterEntry[] {
  if (!h5 || basePlayers.length < 4) return [];
  return [
    {
      id: 'w_init_1',
      winners: basePlayers.slice(0, 2).map((p) => p.id),
      losers: basePlayers.slice(2, 4).map((p) => p.id),
      stake: 1,
      note: '首局热身',
      createdAt: Date.now() - 600000
    }
  ];
}

function loadWaterStateForKey(
  key: string,
  basePlayers: WaterPlayer[],
  h5: boolean
): PersistedWaterState {
  try {
    const saved = Taro.getStorageSync(key);
    if (Array.isArray(saved)) {
      return { entries: saved as WaterEntry[], extraPlayers: [] };
    }
    if (saved && typeof saved === 'object') {
      const obj = saved as Partial<PersistedWaterState>;
      const entries = Array.isArray(obj.entries) ? obj.entries : [];
      const extraPlayers = Array.isArray(obj.extraPlayers)
        ? obj.extraPlayers.filter(
            (p): p is WaterPlayer =>
              Boolean(p && typeof p.id === 'string' && typeof p.name === 'string')
          )
        : [];
      return { entries, extraPlayers };
    }
  } catch {
    // ignore storage read error
  }
  return {
    entries: createInitialH5Entries(basePlayers, h5),
    extraPlayers: []
  };
}

export default function WaterPage() {
  const tournament = useActiveTournament();
  const h5 = isH5Preview();
  const basePlayers: WaterPlayer[] = useMemo(
    () => tournament.players.map((p) => ({ id: p.id, name: p.name })),
    [tournament.players]
  );

  const storageKey = `badminton_v7_water_${tournament.id}`;
  const loadedKeyRef = useRef(storageKey);
  const seqRef = useRef(0);

  const initialState = useMemo(
    () => loadWaterStateForKey(storageKey, basePlayers, h5),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [entries, setEntries] = useState<WaterEntry[]>(initialState.entries);
  const [extraPlayers, setExtraPlayers] = useState<WaterPlayer[]>(initialState.extraPlayers);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [winners, setWinners] = useState<string[]>([]);
  const [losers, setLosers] = useState<string[]>([]);
  const [stake, setStake] = useState(1);
  const [conflictHint, setConflictHint] = useState('');
  const conflictTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (conflictTimerRef.current) clearTimeout(conflictTimerRef.current);
    };
  }, []);

  const flashConflictHint = (msg: string) => {
    setConflictHint(msg);
    if (conflictTimerRef.current) clearTimeout(conflictTimerRef.current);
    conflictTimerRef.current = setTimeout(() => setConflictHint(''), 2400);
    Taro.showToast({ title: msg, icon: 'none', duration: 2000 });
  };

  const players: WaterPlayer[] = useMemo(() => {
    const seen = new Set(basePlayers.map((p) => p.id));
    return [...basePlayers, ...extraPlayers.filter((p) => !seen.has(p.id))];
  }, [basePlayers, extraPlayers]);

  useEffect(() => {
    if (loadedKeyRef.current !== storageKey) {
      loadedKeyRef.current = storageKey;
      const next = loadWaterStateForKey(storageKey, basePlayers, h5);
      setEntries(next.entries);
      setExtraPlayers(next.extraPlayers);
      setWinners([]);
      setLosers([]);
      return;
    }
    try {
      const payload: PersistedWaterState = { entries, extraPlayers };
      Taro.setStorageSync(storageKey, payload);
    } catch {
      // ignore storage write error
    }
  }, [storageKey, entries, extraPlayers, basePlayers, h5]);

  const handleAddWaterPlayer = () => {
    const clean = newPlayerName.trim();
    if (!clean) return;
    if (
      players.some(
        (p) => String(p.name || '').trim().toLowerCase() === clean.toLowerCase()
      )
    ) {
      Taro.showToast({ title: '该球友已在名单中', icon: 'none' });
      return;
    }
    seqRef.current += 1;
    setExtraPlayers((prev) => [
      ...prev,
      { id: `wp_${Date.now()}_${seqRef.current}`, name: clean }
    ]);
    setNewPlayerName('');
  };

  const balances = useMemo(
    () => computeWaterBalances(players, entries),
    [players, entries]
  );
  const nameById = useMemo(
    () => new Map(players.map((p) => [p.id, p.name])),
    [players]
  );

  const togglePick = (id: string, side: 'winner' | 'loser') => {
    const playerName = nameById.get(id) || '该球友';
    if (side === 'winner') {
      if (losers.includes(id)) {
        flashConflictHint(`${playerName}已在负方，不可同时选为胜方`);
        return;
      }
      setConflictHint('');
      setWinners((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id]
      );
    } else {
      if (winners.includes(id)) {
        flashConflictHint(`${playerName}已在胜方，不可同时选为负方`);
        return;
      }
      setConflictHint('');
      setLosers((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id]
      );
    }
  };

  const handleReuseLast = () => {
    const latest = entries[0];
    if (!latest) return;
    const validIds = new Set(players.map((p) => p.id));
    const nextWinners = latest.winners.filter((id) => validIds.has(id)).slice(0, 2);
    const nextLosers = latest.losers
      .filter((id) => validIds.has(id) && !nextWinners.includes(id))
      .slice(0, 2);
    setWinners(nextWinners);
    setLosers(nextLosers);
    setStake(latest.stake);
    Taro.showToast({ title: '已沿用上局阵容', icon: 'none' });
  };

  const handleRecord = () => {
    if (winners.length === 0 || losers.length === 0 || winners.length !== losers.length) {
      Taro.showToast({ title: '请各选 1 人或 2 人（1v1 / 2v2）', icon: 'none' });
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
    setWinners([]);
    setLosers([]);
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
      confirmColor: '#FF3B30',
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
    copyTextWithToast(text, '打水结算已复制', 'success');
  };

  const canRecord =
    winners.length > 0 && losers.length > 0 && winners.length === losers.length;

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar title='独立打水记账' showBack />

      <View className='px-5 pt-3 flex flex-col gap-4'>
        {/* 顶部浅色瓷釉水账汇总条 */}
        <SurfaceCard variant='hero-dark' className='px-4 py-3.5 reveal reveal-1'>
          <View className='flex items-center justify-between gap-2'>
            <View className='flex items-center gap-2.5'>
              <View className='w-8 h-8 rounded-[10px] bg-brand-50 border border-brand-200/70 flex items-center justify-center'>
                <Droplets size={16} color='#059669' strokeWidth={1.9} />
              </View>
              <Text className='text-[14px] font-bold text-court-ink tabular-nums whitespace-nowrap'>
                水账 · {entries.length} 笔
              </Text>
            </View>
            <View className='flex items-center gap-2 flex-shrink-0'>
              {entries.length > 0 && (
                <Text
                  onClick={handleReset}
                  className='px-3 py-1 rounded-full bg-court-soft text-court-muted text-[12px] font-semibold whitespace-nowrap active:opacity-70'
                >
                  清空
                </Text>
              )}
              <Text
                onClick={handleCopy}
                className='px-3.5 py-1.5 rounded-full bg-brand-50 border border-brand-200/70 text-brand-700 text-[12px] font-bold whitespace-nowrap active:opacity-75'
              >
                复制结算
              </Text>
            </View>
          </View>
        </SurfaceCard>

        {/* 首屏核心：快记一局 */}
        <SurfaceCard variant='hero' className='p-5 flex flex-col gap-4 reveal reveal-2'>
          <View className='flex items-center justify-between gap-2'>
            <Text className='text-[16px] font-bold text-court-ink'>快记一局</Text>
            <View className='flex items-center gap-1.5'>
              {[1, 2, 3].map((n) => (
                <Text
                  key={n}
                  onClick={() => setStake(n)}
                  className={`px-3 py-1 rounded-full text-[12px] font-bold tabular-nums whitespace-nowrap transition-all duration-150 active:scale-95 ${
                    stake === n
                      ? 'bg-brand-500 text-white shadow-card'
                      : 'bg-court-soft text-court-muted'
                  }`}
                >
                  {n}瓶
                </Text>
              ))}
            </View>
          </View>

          <View className='space-y-2'>
            <View className='flex items-center justify-between'>
              <Text className='text-[12px] font-bold text-brand-700 tabular-nums'>
                胜方（+{stake}瓶）
              </Text>
              <Text className='text-[11px] font-medium text-court-muted tabular-nums'>
                已选 {winners.length}/2
              </Text>
            </View>
            <View className='grid grid-cols-3 gap-2 pt-0.5'>
              {players.map((p) => {
                const active = winners.includes(p.id);
                const disabledByOpposite = losers.includes(p.id);
                return (
                  <View
                    key={`w_${p.id}`}
                    onClick={() => togglePick(p.id, 'winner')}
                    className={`relative px-2 py-2.5 rounded-full flex items-center justify-center transition-all duration-150 active:scale-95 ${
                      active
                        ? 'bg-brand-500 text-white shadow-card'
                        : disabledByOpposite
                        ? 'bg-court-soft/60 text-court-muted/55'
                        : 'bg-court-soft border border-black/[0.03] text-court-ink'
                    }`}
                  >
                    <Text className='text-[12px] font-bold whitespace-nowrap'>
                      {active ? `✓ ${p.name}` : p.name}
                    </Text>
                    {disabledByOpposite && (
                      <View className='absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-50 text-accent-rose shadow-card flex items-center justify-center'>
                        <Text className='text-[9px] font-bold leading-none'>负</Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>

          <View className='space-y-2'>
            <View className='flex items-center justify-between'>
              <Text className='text-[12px] font-bold text-accent-rose tabular-nums'>
                负方（-{stake}瓶）
              </Text>
              <Text className='text-[11px] font-medium text-court-muted tabular-nums'>
                已选 {losers.length}/2
              </Text>
            </View>
            <View className='grid grid-cols-3 gap-2 pt-0.5'>
              {players.map((p) => {
                const active = losers.includes(p.id);
                const disabledByOpposite = winners.includes(p.id);
                return (
                  <View
                    key={`l_${p.id}`}
                    onClick={() => togglePick(p.id, 'loser')}
                    className={`relative px-2 py-2.5 rounded-full flex items-center justify-center transition-all duration-150 active:scale-95 ${
                      active
                        ? 'bg-accent-rose text-white shadow-card'
                        : disabledByOpposite
                        ? 'bg-court-soft/60 text-court-muted/55'
                        : 'bg-court-soft border border-black/[0.03] text-court-ink'
                    }`}
                  >
                    <Text className='text-[12px] font-bold whitespace-nowrap'>
                      {active ? `✕ ${p.name}` : p.name}
                    </Text>
                    {disabledByOpposite && (
                      <View className='absolute -top-1 -right-1 w-4 h-4 rounded-full bg-brand-50 text-brand-700 shadow-card flex items-center justify-center'>
                        <Text className='text-[9px] font-bold leading-none'>胜</Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>

          <View className='space-y-2 pt-1'>
            <View className='flex items-center gap-2'>
              <AppButton
                size='md'
                variant={canRecord ? 'primary' : 'muted'}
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
                  className='w-[76px]'
                  onClick={handleUndo}
                >
                  撤销
                </AppButton>
              )}
            </View>

            {(entries.length > 0 || conflictHint || winners.length > 0 || losers.length > 0) && (
              <View className='flex items-center justify-between pt-0.5 gap-2'>
                <Text
                  className={`text-[11px] truncate ${
                    conflictHint ? 'text-accent-rose font-semibold' : 'text-court-muted'
                  }`}
                >
                  {conflictHint
                    ? conflictHint
                    : canRecord
                    ? `已就绪：${winners.length}v${losers.length}`
                    : '点选胜负方后记账，或一键沿用上局'}
                </Text>
                <View className='flex items-center gap-1.5 flex-shrink-0'>
                  {(winners.length > 0 || losers.length > 0) && (
                    <Text
                      onClick={() => {
                        setWinners([]);
                        setLosers([]);
                        setConflictHint('');
                      }}
                      className='px-2.5 py-1 rounded-full bg-court-soft text-court-muted text-[11px] font-semibold whitespace-nowrap tap-pill'
                    >
                      重选
                    </Text>
                  )}
                  {entries.length > 0 && (
                    <Text
                      onClick={handleReuseLast}
                      className='px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 text-[11px] font-semibold whitespace-nowrap tap-pill'
                    >
                      沿用上局
                    </Text>
                  )}
                </View>
              </View>
            )}
          </View>
        </SurfaceCard>

        {/* 净额总账榜 + 临时加人 */}
        <SurfaceCard className='p-4 space-y-3 reveal reveal-3'>
          <Text className='block text-[15px] font-bold text-court-ink'>净额总账</Text>
          <View className='grid grid-cols-2 gap-2'>
            {balances.map((row) => (
              <View
                key={row.id}
                className='px-3.5 py-2.5 rounded-control bg-court-soft/80 flex items-center justify-between gap-2'
              >
                <Text className='text-[13px] font-semibold text-court-ink truncate'>{row.name}</Text>
                <Text
                  className={`text-[14px] font-bold tabular-nums flex-shrink-0 whitespace-nowrap ${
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
              placeholder='添加打水球友'
              onInput={(e) => setNewPlayerName(e.detail.value)}
              onConfirm={handleAddWaterPlayer}
              className='flex-1 h-[38px] px-3.5 rounded-full bg-court-soft text-[13px] text-court-ink'
            />
            <View
              onClick={handleAddWaterPlayer}
              className='px-3.5 h-[38px] rounded-full bg-court-ink text-white text-[12px] font-semibold flex items-center justify-center whitespace-nowrap active:opacity-80 flex-shrink-0'
            >
              <Text className='leading-none'>+ 加人</Text>
            </View>
          </View>
        </SurfaceCard>

        {/* 流水记录 */}
        {entries.length > 0 && (
          <View className='space-y-2.5'>
            <SectionHeader title='最近流水' />
            <SurfaceCard className='overflow-hidden'>
              {entries.slice(0, 8).map((e, idx) => (
                <View
                  key={e.id}
                  className={`px-4 py-3 flex items-center justify-between gap-2 ${
                    idx > 0 ? 'border-t border-court-line/60' : ''
                  }`}
                >
                  <View className='min-w-0 flex-1'>
                    <Text className='block text-[13px] font-bold text-court-ink truncate'>
                      {e.winners.map((id) => nameById.get(id) || id).join(' / ')} 胜{' '}
                      {e.losers.map((id) => nameById.get(id) || id).join(' / ')}
                    </Text>
                    <Text className='block text-[11px] text-court-muted mt-0.5 tabular-nums'>
                      第 {entries.length - idx} 笔{e.note ? ` · ${e.note}` : ''}
                    </Text>
                  </View>
                  <Text className='px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[12px] font-bold flex-shrink-0 tabular-nums whitespace-nowrap'>
                    ±{e.stake} 瓶
                  </Text>
                </View>
              ))}
            </SurfaceCard>
          </View>
        )}
      </View>
    </View>
  );
}
