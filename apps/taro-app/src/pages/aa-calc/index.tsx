import { useMemo, useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro, {
  usePageScroll,
  useShareAppMessage,
  useShareTimeline
} from '@tarojs/taro';
import { Wallet } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  AppButton,
  SectionHeader,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import {
  calculateAA,
  buildBillText,
  formatCents,
  type AAParticipantInput,
  type AAParticipantResult
} from '@/core/aaCalc';
import { copyTextWithToast } from '@/platform/clipboard';
import { getSafeWindowMetrics } from '@/platform/windowMetrics';
import { useActiveTournament } from '@/store/tournamentStore';

const SHUTTLE_PRESETS = [
  { label: '1筒 ¥90', value: '90' },
  { label: '2筒 ¥180', value: '180' },
  { label: '3筒 ¥270', value: '270' }
];

export default function AACalcPage() {
  const tournament = useActiveTournament();
  const [courtFee, setCourtFee] = useState('160');
  const [shuttleFee, setShuttleFee] = useState('90');
  const [extraFee, setExtraFee] = useState('');
  const [mode, setMode] = useState<'count' | 'roster'>('roster');
  const [anonymousCount, setAnonymousCount] = useState(
    Math.max(4, (tournament.players || []).length)
  );
  const [participants, setParticipants] = useState<AAParticipantInput[]>(() =>
    (tournament.players || []).map((p, idx) => ({
      id: String(p?.id || `p_${idx + 1}`),
      name: String(p?.name || `球友${idx + 1}`),
      weight: 1
    }))
  );
  const [payerId, setPayerId] = useState(String(tournament.players?.[0]?.id || ''));
  const [newName, setNewName] = useState('');
  const [showCompactSummary, setShowCompactSummary] = useState(false);
  const navTop = useMemo(() => getSafeWindowMetrics().totalTopHeight, []);

  usePageScroll((res) => {
    setShowCompactSummary(res.scrollTop > 110);
  });

  useShareAppMessage(() => ({
    title: '羽毛球 AA 费用计算 · 一键均摊场地与用球',
    path: '/pages/aa-calc/index'
  }));

  useShareTimeline(() => ({
    title: '羽毛球 AA 费用计算 · 一键均摊场地与用球',
    query: ''
  }));

  const syncFromTournament = () => {
    const safePlayers = tournament.players || [];
    setParticipants(
      safePlayers.map((p, idx) => ({
        id: String(p?.id || `p_${idx + 1}`),
        name: String(p?.name || `球友${idx + 1}`),
        weight: 1
      }))
    );
    setAnonymousCount(Math.max(1, safePlayers.length));
    setPayerId(String(safePlayers[0]?.id || ''));
    Taro.showToast({ title: `已同步 ${safePlayers.length} 人名单`, icon: 'none' });
  };

  const result = useMemo(
    () =>
      calculateAA({
        courtFeeYuan: courtFee,
        shuttleFeeYuan: shuttleFee,
        extraFeeYuan: extraFee,
        participants: mode === 'roster' ? participants : [],
        anonymousCount: mode === 'roster' ? 0 : anonymousCount,
        payerId: mode === 'roster' ? payerId : ''
      }),
    [courtFee, shuttleFee, extraFee, mode, participants, anonymousCount, payerId]
  );

  const resultItemById = useMemo(() => {
    const map = new Map<string, AAParticipantResult>();
    if (result.ok) {
      for (const item of result.items) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [result]);

  const hasCustomWeights = useMemo(
    () =>
      mode === 'roster' &&
      participants.some((p) => {
        const w = Number(p?.weight ?? 1);
        return Number.isFinite(w) && w !== 1;
      }),
    [mode, participants]
  );

  const standardShareText = useMemo(() => {
    if (!result.ok) return '0.00';
    if (!hasCustomWeights) return result.perPersonApproxText;
    const totalWeight = result.items.reduce(
      (sum, item) => sum + (Number.isFinite(item.weight) ? item.weight : 0),
      0
    );
    if (totalWeight <= 0) return '0.00';
    return formatCents(Math.round(result.totalCents / totalWeight));
  }, [result, hasCustomWeights]);

  const activeShareCount = useMemo(() => {
    if (!result.ok) {
      if (mode !== 'roster') return anonymousCount;
      return participants.filter((p) => Number(p?.weight ?? 1) > 0).length;
    }
    if (mode !== 'roster') return result.memberCount;
    return result.items.filter((item) => Number(item.weight) > 0).length;
  }, [result, mode, anonymousCount, participants]);

  const hasExemptMembers =
    mode === 'roster' && result.ok && activeShareCount < result.memberCount;

  const cycleWeight = (id: string) => {
    const targetId = String(id || '');
    if (!targetId) return;
    const weights = [1, 0.5, 1.5, 2, 0];
    setParticipants((prev) =>
      prev.map((item) => {
        if (String(item?.id || '') !== targetId) return item;
        const current = Number(item?.weight ?? 1);
        const idx = weights.indexOf(current);
        return {
          ...item,
          weight: weights[(idx >= 0 ? idx + 1 : 1) % weights.length]
        };
      })
    );
  };

  const togglePayer = (id: string, isCurrentlyPayer: boolean, name?: string) => {
    const targetId = String(id || '');
    const nextId = isCurrentlyPayer ? '' : targetId;
    setPayerId(nextId);
    if (name) {
      Taro.showToast({
        title: nextId ? `已设 ${name} 为垫付人` : '已取消垫付人',
        icon: 'none',
        duration: 1400
      });
    }
  };

  const removeMember = (id: string) => {
    const targetId = String(id || '');
    setParticipants((prev) => prev.filter((item) => String(item?.id || '') !== targetId));
    if (payerId === targetId) setPayerId('');
  };

  const addMember = () => {
    const name = String(newName || '').trim();
    if (!name) return;
    const normalized = name.toLowerCase();
    if (
      participants.some(
        (p) => String(p?.name || '').trim().toLowerCase() === normalized
      )
    ) {
      Taro.showToast({ title: '该球友已在分摊名单中', icon: 'none' });
      return;
    }
    setParticipants((prev) => [...prev, { id: `m_${Date.now()}`, name, weight: 1 }]);
    setNewName('');
  };

  const copyBill = () => {
    if (!result.ok) {
      Taro.showToast({ title: result.error || '请先输入有效费用', icon: 'none' });
      return;
    }
    if (result.totalCents <= 0) {
      Taro.showToast({ title: '请先输入有效费用', icon: 'none' });
      return;
    }
    copyTextWithToast(
      buildBillText(result, `${tournament.name} AA 账单`),
      '账单已复制，可直接发群',
      'success'
    );
  };

  const displayMemberCount = result.ok
    ? result.memberCount
    : mode === 'roster'
    ? participants.length
    : anonymousCount;

  return (
    <View className='min-h-screen bg-court-bg pb-32'>
      <SafeNavBar title='费用 AA 计算' showBack />

      {showCompactSummary && (
        <View
          style={{ top: `${navTop}px` }}
          className='fixed left-0 right-0 z-30 ios-glass-bar px-4 py-2 flex items-center justify-between gap-2 sheet-up'
        >
          <View className='flex items-baseline gap-2 min-w-0'>
            <Text className='text-[12px] font-medium text-court-muted whitespace-nowrap'>
              总费用
            </Text>
            <Text className='text-[15px] font-black text-court-ink tabular-nums whitespace-nowrap'>
              ¥{result.ok ? result.totalText : '0.00'}
            </Text>
            {hasExemptMembers && (
              <Text className='text-[11px] font-medium text-court-muted tabular-nums whitespace-nowrap'>
                ({activeShareCount}人分摊)
              </Text>
            )}
          </View>
          <View className='flex items-baseline gap-1.5 flex-shrink-0'>
            <Text className='text-[11px] font-medium text-court-muted whitespace-nowrap'>
              {hasCustomWeights ? '标准份' : '人均'}
            </Text>
            <Text className='text-[15px] font-bold text-brand-600 tabular-nums whitespace-nowrap'>
              ¥{standardShareText}
            </Text>
          </View>
        </View>
      )}

      <View className='px-5 pt-3 flex flex-col gap-4'>
        {/* 瓷釉玉光账单总览卡 */}
        <SurfaceCard variant='hero-dark' className='p-6 reveal reveal-1'>
          <View className='flex items-end justify-between gap-3'>
            <View className='min-w-0 flex-1'>
              <Text className='block text-[12px] font-medium text-court-muted tabular-nums'>
                {hasExemptMembers && result.ok
                  ? `总费用 · ${result.memberCount} 人（${activeShareCount}人分摊）`
                  : `总费用 · ${displayMemberCount} 人`}
              </Text>
              <View className='mt-2'>
                <Text className='block text-[36px] font-black text-court-ink tracking-tight tabular-nums truncate'>
                  ¥{result.ok ? result.totalText : '0.00'}
                </Text>
              </View>
            </View>
            <View className='text-right pb-0.5 flex-shrink-0'>
              <Text className='block text-[11px] font-medium text-court-muted whitespace-nowrap'>
                {hasCustomWeights ? '标准份' : '人均'}
              </Text>
              <Text className='block mt-0.5 text-[22px] font-extrabold text-brand-600 tabular-nums whitespace-nowrap'>
                ¥{standardShareText}
              </Text>
            </View>
          </View>

          {result.ok && result.payerName && (
            <View className='mt-5 px-3.5 py-2.5 rounded-control bg-brand-50 border border-brand-200/70 flex items-center gap-2'>
              <Wallet size={15} color='#059669' strokeWidth={1.85} />
              <Text className='text-[12px] font-semibold text-brand-700 tabular-nums'>
                垫付人：{result.payerName} · 应收 ¥{result.payerReceivableText}
              </Text>
            </View>
          )}

          {!result.ok && (
            <View className='mt-4 px-3.5 py-2.5 rounded-control bg-rose-50 border border-rose-200/70'>
              <Text className='text-accent-rose text-[12px] font-semibold'>
                {result.error}
              </Text>
            </View>
          )}
        </SurfaceCard>

        {/* 费用输入 */}
        <SurfaceCard className='p-4 reveal reveal-2'>
          <SectionHeader title='费用明细' className='mb-3 !px-0' />
          <View className='grid grid-cols-3 gap-2'>
            {[
              { label: '场租', val: courtFee, set: setCourtFee },
              { label: '用球', val: shuttleFee, set: setShuttleFee },
              { label: '杂费', val: extraFee, set: setExtraFee }
            ].map((f) => (
              <View key={f.label} className='min-w-0'>
                <Text className='block text-[11px] font-semibold text-court-muted mb-1'>{f.label}</Text>
                <View className='flex items-center h-[42px] px-2 rounded-control bg-court-soft border border-black/[0.04]'>
                  <Text className='text-[12px] font-bold text-court-muted mr-1 flex-shrink-0'>¥</Text>
                  <Input
                    type='digit'
                    value={f.val}
                    placeholder='0.00'
                    onInput={(e) => f.set(e.detail.value)}
                    className='flex-1 min-w-0 h-full text-[15px] font-extrabold text-court-ink tabular-nums'
                  />
                </View>
              </View>
            ))}
          </View>

          <View className='mt-3.5 pt-3 border-t border-court-line/60 flex flex-col gap-2.5'>
            <View className='flex items-center gap-2'>
              <Text className='text-[11px] font-semibold text-court-muted flex-shrink-0 whitespace-nowrap'>
                场租快填
              </Text>
              <View className='grid grid-cols-4 gap-1.5 flex-1'>
                {['120', '160', '200', '240'].map((v) => (
                  <Text
                    key={`c_${v}`}
                    onClick={() => setCourtFee(v)}
                    className={`py-1 text-center rounded-full text-[11px] font-bold tabular-nums whitespace-nowrap transition-all duration-150 active:scale-95 ${
                      courtFee === v
                        ? 'bg-brand-500 text-white shadow-card'
                        : 'bg-court-soft text-court-muted'
                    }`}
                  >
                    ¥{v}
                  </Text>
                ))}
              </View>
            </View>

            <View className='flex items-center gap-2'>
              <Text className='text-[11px] font-semibold text-court-muted flex-shrink-0 whitespace-nowrap'>
                用球快填
              </Text>
              <View className='grid grid-cols-3 gap-1.5 flex-1'>
                {SHUTTLE_PRESETS.map((preset) => (
                  <Text
                    key={`s_${preset.value}`}
                    onClick={() => setShuttleFee(preset.value)}
                    className={`py-1 text-center rounded-full text-[11px] font-bold tabular-nums whitespace-nowrap transition-all duration-150 active:scale-95 ${
                      shuttleFee === preset.value
                        ? 'bg-brand-500 text-white shadow-card'
                        : 'bg-court-soft text-court-muted'
                    }`}
                  >
                    {preset.label}
                  </Text>
                ))}
              </View>
            </View>
          </View>
        </SurfaceCard>

        {/* 分摊对象 */}
        <SurfaceCard className='p-4'>
          <View className='flex items-center justify-between gap-2 mb-3'>
            <Text className='text-[15px] font-bold text-court-ink whitespace-nowrap'>分摊对象</Text>
            <View className='flex items-center p-1 rounded-full bg-court-soft gap-1 flex-shrink-0'>
              <Text
                onClick={() => setMode('count')}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${
                  mode === 'count' ? 'bg-white text-brand-700 shadow-card' : 'text-court-muted'
                }`}
              >
                按人数
              </Text>
              <Text
                onClick={() => setMode('roster')}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${
                  mode === 'roster' ? 'bg-white text-brand-700 shadow-card' : 'text-court-muted'
                }`}
              >
                按名单/权重
              </Text>
            </View>
          </View>

          {mode === 'roster' && (
            <View className='flex items-center justify-between mb-2.5'>
              <Text className='text-[11px] text-court-muted tabular-nums'>
                已载入 {participants.length} 人
              </Text>
              <Text
                onClick={syncFromTournament}
                className='text-[11px] font-bold text-brand-600 whitespace-nowrap active:opacity-70'
              >
                同步球局名单 ({(tournament.players || []).length}人)
              </Text>
            </View>
          )}

          {mode === 'count' ? (
            <View className='flex items-center justify-between py-2'>
              <Text className='text-[14px] font-bold text-court-ink'>参与人数</Text>
              <View className='flex items-center gap-4'>
                <View
                  onClick={() => setAnonymousCount((c) => Math.max(1, c - 1))}
                  className='w-[44px] h-[44px] rounded-full bg-court-soft flex items-center justify-center text-[18px] font-bold'
                >
                  −
                </View>
                <Text className='text-[18px] font-black text-court-ink min-w-[54px] text-center tabular-nums'>
                  {anonymousCount} 人
                </Text>
                <View
                  onClick={() => setAnonymousCount((c) => Math.min(60, c + 1))}
                  className='w-[44px] h-[44px] rounded-full bg-court-soft flex items-center justify-center text-[18px] font-bold'
                >
                  ＋
                </View>
              </View>
            </View>
          ) : (
            <View className='flex flex-col gap-3'>
              <View className='flex items-center gap-2'>
                <Input
                  value={newName}
                  maxlength={16}
                  cursorSpacing={96}
                  placeholder='输入球友昵称添加'
                  onInput={(e) => setNewName(e.detail.value)}
                  onConfirm={addMember}
                  className='flex-1 h-[40px] px-3 rounded-control bg-court-soft text-[14px]'
                />
                <AppButton size='sm' className='w-[76px]' onClick={addMember}>
                  添加
                </AppButton>
              </View>

              {participants.length === 0 ? (
                <View className='py-6 px-3 text-center rounded-control bg-court-soft/60'>
                  <Text className='block text-[13px] font-bold text-court-muted'>
                    当前名单为空，请在上方添加球友或切换「按人数」
                  </Text>
                </View>
              ) : (
                <View className='flex flex-col gap-2'>
                  {participants.map((p, idx) => {
                    const id = String(p?.id || `p_${idx + 1}`);
                    const name = String(p?.name || `球友${idx + 1}`);
                    const weight =
                      typeof p?.weight === 'number' && Number.isFinite(p.weight) && p.weight >= 0
                        ? p.weight
                        : 1;
                    const computed = resultItemById.get(id);
                    const isPayer = computed ? computed.isPayer : payerId === id;

                    return (
                      <View
                        key={id}
                        className='p-3 rounded-control bg-court-soft/75 flex flex-col gap-2'
                      >
                        {/* 第一行：姓名/状态标 + 完整不截断金额 */}
                        <View className='flex items-center justify-between gap-2'>
                          <View className='flex items-center gap-1.5 min-w-0 flex-1'>
                            <Text className='text-[14px] font-bold text-court-ink truncate'>
                              {name}
                            </Text>
                            {isPayer && (
                              <Text className='px-1.5 py-0.5 rounded bg-blue-50 text-accent-blue text-[10px] font-bold whitespace-nowrap flex-shrink-0'>
                                垫付
                              </Text>
                            )}
                            {weight !== 1 && (
                              <Text
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums whitespace-nowrap flex-shrink-0 ${
                                  weight === 0
                                    ? 'bg-court-soft border border-court-line/80 text-court-muted'
                                    : 'bg-brand-50 text-brand-700'
                                }`}
                              >
                                ×{weight}
                              </Text>
                            )}
                          </View>
                          <Text
                            className={`text-[14px] font-bold tabular-nums whitespace-nowrap flex-shrink-0 ${
                              !computed
                                ? 'text-court-muted'
                                : isPayer
                                ? 'text-accent-blue'
                                : weight === 0
                                ? 'text-court-muted'
                                : 'text-court-ink'
                            }`}
                          >
                            {!computed
                              ? '--'
                              : isPayer
                              ? `应收 ¥${computed.netText}`
                              : weight === 0
                              ? '免分摊'
                              : `应付 ¥${computed.shareText}`}
                          </Text>
                        </View>

                        {/* 第二行：独立操作控制条，保证 375/390px 0 截断 */}
                        <View className='flex items-center justify-between gap-2 pt-1 border-t border-court-line/50'>
                          <Text className='text-[11px] text-court-muted tabular-nums whitespace-nowrap'>
                            {computed && isPayer
                              ? `本人份 ¥${computed.shareText}`
                              : weight === 0
                              ? '不计入分摊'
                              : `权重 ×${weight}`}
                          </Text>
                          <View className='flex items-center gap-1.5 flex-shrink-0'>
                            <Text
                              onClick={() => cycleWeight(id)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums whitespace-nowrap active:scale-95 transition-transform ${
                                weight === 0
                                  ? 'bg-court-soft border border-court-line/80 text-court-muted'
                                  : weight !== 1
                                  ? 'bg-brand-50 text-brand-700'
                                  : 'bg-white text-court-muted'
                              }`}
                            >
                              ×{weight}
                            </Text>
                            <Text
                              onClick={() => togglePayer(id, isPayer, name)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap active:scale-95 transition-transform ${
                                isPayer
                                  ? 'bg-blue-50 text-accent-blue'
                                  : 'bg-white text-court-muted'
                              }`}
                            >
                              {isPayer ? '已垫付' : '垫付'}
                            </Text>
                            <View
                              onClick={() => removeMember(id)}
                              className='w-6 h-6 rounded-full bg-white text-[12px] text-slate-400 flex items-center justify-center active:text-accent-rose'
                            >
                              <Text>×</Text>
                            </View>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}
        </SurfaceCard>
      </View>

      <StickyActionBar>
        <AppButton block size='md' primaryCta onClick={copyBill}>
          复制文字账单发群
        </AppButton>
      </StickyActionBar>
    </View>
  );
}
