import { useMemo, useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  AppButton,
  SectionHeader,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import { calculateAA, buildBillText, type AAParticipantInput } from '@/core/aaCalc';
import { useActiveTournament } from '@/store/tournamentStore';

export default function AACalcPage() {
  const tournament = useActiveTournament();
  const [courtFee, setCourtFee] = useState('160');
  const [shuttleFee, setShuttleFee] = useState('90');
  const [extraFee, setExtraFee] = useState('');
  const [mode, setMode] = useState<'count' | 'roster'>('roster');
  const [anonymousCount, setAnonymousCount] = useState(Math.max(4, tournament.players.length));
  const [participants, setParticipants] = useState<AAParticipantInput[]>(() =>
    tournament.players.map((p) => ({ id: p.id, name: p.name, weight: 1 }))
  );
  const [payerId, setPayerId] = useState(tournament.players[0]?.id || '');
  const [newName, setNewName] = useState('');

  const syncFromTournament = () => {
    setParticipants(tournament.players.map((p) => ({ id: p.id, name: p.name, weight: 1 })));
    setAnonymousCount(Math.max(1, tournament.players.length));
    setPayerId(tournament.players[0]?.id || '');
    Taro.showToast({ title: `已同步 ${tournament.players.length} 人名单`, icon: 'none' });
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

  const cycleWeight = (id: string) => {
    const weights = [1, 0.5, 1.5, 2, 0];
    setParticipants((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const idx = weights.indexOf(Number(item.weight ?? 1));
        return { ...item, weight: weights[(idx + 1) % weights.length] };
      })
    );
  };

  const removeMember = (id: string) => {
    setParticipants((prev) => prev.filter((item) => item.id !== id));
    if (payerId === id) setPayerId('');
  };

  const addMember = () => {
    const name = newName.trim();
    if (!name) return;
    if (participants.some((p) => p.name.trim().toLowerCase() === name.toLowerCase())) {
      Taro.showToast({ title: '该球友已在分摊名单中', icon: 'none' });
      return;
    }
    setParticipants((prev) => [...prev, { id: `m_${Date.now()}`, name, weight: 1 }]);
    setNewName('');
  };

  const copyBill = () => {
    if (!result.ok || result.totalCents <= 0) {
      Taro.showToast({ title: '请先输入有效费用', icon: 'none' });
      return;
    }
    Taro.setClipboardData({
      data: buildBillText(result, `${tournament.name} AA 账单`),
      success: () => Taro.showToast({ title: '账单已复制，可直接发群', icon: 'success' })
    });
  };

  return (
    <View className='min-h-screen bg-court-bg pb-28'>
      <SafeNavBar title='费用 AA 计算' showBack subtitle='整数“分”精确守恒 · 不代收款' />

      <View className='px-4 pt-4 space-y-4'>
        {/* 轻专业玉绿账单总览 Hero */}
        <SurfaceCard variant='hero' className='p-5 reveal reveal-1'>
          <View className='flex items-end justify-between gap-3'>
            <View>
              <Text className='block text-[12px] font-bold text-brand-700'>
                本场总费用 · {result.ok ? result.memberCount : anonymousCount} 人
              </Text>
              <Text className='block mt-1.5 text-[34px] font-black text-court-ink leading-none tabular-nums'>
                ¥{result.ok ? result.totalText : '0.00'}
              </Text>
            </View>
            <View className='px-3.5 py-2 rounded-2xl bg-white/95 border border-brand-200/80 shadow-card text-right'>
              <Text className='block text-[10px] font-semibold text-court-muted'>人均约</Text>
              <Text className='block mt-0.5 text-[18px] font-black text-brand-600 tabular-nums'>
                ¥{result.ok ? result.perPersonApproxText : '0.00'}
              </Text>
            </View>
          </View>

          {result.ok && result.payerName && (
            <View className='mt-3.5 px-3 py-2 rounded-control bg-white/90 border border-brand-100 text-brand-700 text-[12px] font-semibold tabular-nums'>
              垫付人：{result.payerName}（净应收 ¥{result.payerReceivableText}）
            </View>
          )}

          {!result.ok && (
            <View className='mt-3.5 px-3 py-2 rounded-control bg-rose-50 border border-rose-200 text-rose-600 text-[12px] font-semibold'>
              {result.error}
            </View>
          )}

          <Text className='block mt-3 text-[11px] text-court-muted'>
            {result.ok ? result.remainderRuleText : '仅作费用分摊提示，不含代收款'}
          </Text>
        </SurfaceCard>

        {/* 费用输入 */}
        <SurfaceCard className='p-4 reveal reveal-2'>
          <SectionHeader title='费用明细（元）' className='mb-3 !px-0' />
          <View className='grid grid-cols-3 gap-2.5'>
            {[
              { label: '场租', val: courtFee, set: setCourtFee },
              { label: '用球', val: shuttleFee, set: setShuttleFee },
              { label: '杂费', val: extraFee, set: setExtraFee }
            ].map((f) => (
              <View key={f.label}>
                <Text className='block text-[11px] font-semibold text-court-muted mb-1'>{f.label}</Text>
                <View className='flex items-center h-[42px] px-2.5 rounded-control bg-court-soft border border-court-line'>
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

          <View className='mt-3.5 pt-3 border-t border-court-line/80 flex items-center gap-2'>
            <Text className='text-[11px] font-semibold text-court-muted flex-shrink-0 whitespace-nowrap'>
              场租快填
            </Text>
            <View className='grid grid-cols-4 gap-1.5 flex-1'>
              {['120', '160', '200', '240'].map((v) => (
                <Text
                  key={`c_${v}`}
                  onClick={() => setCourtFee(v)}
                  className={`py-1 text-center rounded-full text-[11px] font-bold border tabular-nums whitespace-nowrap transition-all duration-150 active:scale-95 ${
                    courtFee === v
                      ? 'bg-brand-500 text-white border-brand-500 shadow-card'
                      : 'bg-court-soft text-court-muted border-court-line'
                  }`}
                >
                  ¥{v}
                </Text>
              ))}
            </View>
          </View>
        </SurfaceCard>

        {/* 分摊对象 */}
        <SurfaceCard className='p-4'>
          <View className='flex items-center justify-between gap-2 mb-3'>
            <Text className='text-[15px] font-extrabold text-court-ink whitespace-nowrap'>分摊对象</Text>
            <View className='flex items-center p-1 rounded-full bg-court-soft border border-court-line gap-1 flex-shrink-0'>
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
                当前已载入 {participants.length} 人 · 点权重可切换
              </Text>
              <Text
                onClick={syncFromTournament}
                className='text-[11px] font-bold text-brand-600 whitespace-nowrap active:opacity-70'
              >
                同步球局名单 ({tournament.players.length}人)
              </Text>
            </View>
          )}

          {mode === 'count' ? (
            <View className='flex items-center justify-between py-2'>
              <Text className='text-[14px] font-bold text-court-ink'>参与人数</Text>
              <View className='flex items-center gap-4'>
                <View
                  onClick={() => setAnonymousCount((c) => Math.max(1, c - 1))}
                  className='w-[44px] h-[44px] rounded-full bg-court-soft border border-court-line flex items-center justify-center text-[18px] font-bold'
                >
                  −
                </View>
                <Text className='text-[18px] font-black text-court-ink min-w-[54px] text-center tabular-nums'>
                  {anonymousCount} 人
                </Text>
                <View
                  onClick={() => setAnonymousCount((c) => Math.min(60, c + 1))}
                  className='w-[44px] h-[44px] rounded-full bg-court-soft border border-court-line flex items-center justify-center text-[18px] font-bold'
                >
                  ＋
                </View>
              </View>
            </View>
          ) : (
            <View className='space-y-3'>
              <View className='flex items-center gap-2'>
                <Input
                  value={newName}
                  maxlength={16}
                  placeholder='输入球友昵称添加'
                  onInput={(e) => setNewName(e.detail.value)}
                  onConfirm={addMember}
                  className='flex-1 h-[40px] px-3 rounded-control bg-court-soft border border-court-line text-[14px]'
                />
                <AppButton size='sm' className='w-[76px]' onClick={addMember}>
                  添加
                </AppButton>
              </View>

              {participants.length === 0 ? (
                <View className='py-6 text-center rounded-control bg-court-soft/60 border border-dashed border-court-line'>
                  <Text className='block text-[13px] font-bold text-court-muted'>
                    当前名单为空，请在上方输入球友昵称或切换「按人数均摊」
                  </Text>
                </View>
              ) : result.ok && (
                <View className='space-y-2'>
                  {result.items.map((item) => (
                    <View
                      key={item.id}
                      className='flex items-center justify-between gap-2 p-3 rounded-control bg-court-soft/70 border border-court-line'
                    >
                      <View className='min-w-0 flex-1'>
                        <Text className='block text-[14px] font-extrabold text-court-ink truncate'>
                          {item.name}
                        </Text>
                        <Text
                          className={`block mt-0.5 text-[12px] tabular-nums ${
                            item.isPayer ? 'text-accent-blue font-bold' : 'text-court-muted'
                          }`}
                        >
                          {item.isPayer
                            ? `垫付人 · 应收 ¥${item.netText}`
                            : item.weight === 0
                            ? '免分摊（×0）'
                            : `应付 ¥${item.shareText}`}
                        </Text>
                      </View>
                      <View className='flex items-center gap-1.5 flex-shrink-0'>
                        <Text
                          onClick={() => cycleWeight(item.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border tabular-nums whitespace-nowrap ${
                            item.weight !== 1
                              ? 'bg-brand-50 border-brand-500 text-brand-700'
                              : 'bg-white border-court-line text-court-muted'
                          }`}
                        >
                          ×{item.weight}
                        </Text>
                        <Text
                          onClick={() => setPayerId(item.isPayer ? '' : item.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                            item.isPayer
                              ? 'bg-blue-50 border-accent-blue text-accent-blue'
                              : 'bg-white border-court-line text-court-muted'
                          }`}
                        >
                          {item.isPayer ? '已垫付' : '垫付'}
                        </Text>
                        <Text
                          onClick={() => removeMember(item.id)}
                          className='w-6 h-6 rounded-full bg-white border border-court-line text-[12px] text-slate-400 flex items-center justify-center active:text-accent-rose'
                        >
                          ×
                        </Text>
                      </View>
                    </View>
                  ))}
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
