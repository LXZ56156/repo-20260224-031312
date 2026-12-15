import { useMemo, useState } from 'react';
import { View, Text, Input, Button } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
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
        anonymousCount,
        payerId: mode === 'roster' ? payerId : ''
      }),
    [courtFee, shuttleFee, extraFee, mode, participants, anonymousCount, payerId]
  );

  const cycleWeight = (id: string) => {
    const weights = [1, 0.5, 1.5, 2];
    setParticipants((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const idx = weights.indexOf(Number(item.weight ?? 1));
        return { ...item, weight: weights[(idx + 1) % weights.length] };
      })
    );
  };

  const addMember = () => {
    const name = newName.trim();
    if (!name) return;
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
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar title='费用 AA 计算' showBack subtitle='整数“分”精确守恒 · 不代收款' />

      <View className='px-4 pt-4 space-y-4'>
        {/* 结果置顶卡 */}
        <View className='bg-white rounded-hero p-5 border border-brand-100 shadow-sm'>
          <View className='flex items-end justify-between gap-3'>
            <View>
              <Text className='block text-[12px] font-semibold text-court-muted'>
                总费用（{result.ok ? result.memberCount : anonymousCount} 人）
              </Text>
              <Text className='block mt-1 text-[30px] font-extrabold text-court-ink leading-none'>
                ¥{result.ok ? result.totalText : '0.00'}
              </Text>
            </View>
            <View className='px-3.5 py-2 rounded-2xl bg-brand-50 border border-brand-100 text-right'>
              <Text className='block text-[11px] text-brand-700'>人均约</Text>
              <Text className='block mt-0.5 text-[18px] font-extrabold text-brand-700'>
                ¥{result.ok ? result.perPersonApproxText : '0.00'}
              </Text>
            </View>
          </View>

          {result.ok && result.payerName && (
            <View className='mt-3.5 px-3 py-2 rounded-xl bg-blue-50 text-blue-700 text-[12px] font-semibold'>
              垫付人：{result.payerName}（净应收 ¥{result.payerReceivableText}）
            </View>
          )}

          {!result.ok && (
            <View className='mt-3.5 px-3 py-2 rounded-xl bg-red-50 text-red-600 text-[12px] font-semibold'>
              {result.error}
            </View>
          )}

          <Button
            className='mt-4 h-[44px] leading-[44px] rounded-xl bg-brand-600 text-white text-[15px] font-bold m-0'
            onClick={copyBill}
          >
            复制文字账单发群
          </Button>
          <Text className='block mt-2 text-center text-[11px] text-court-muted'>
            {result.ok ? result.remainderRuleText : '仅作费用分摊提示，不含代收款'}
          </Text>
        </View>

        {/* 费用输入 */}
        <View className='bg-white rounded-card p-4 border border-court-line'>
          <Text className='block text-[15px] font-bold text-court-ink mb-3'>费用明细（元）</Text>
          <View className='grid grid-cols-3 gap-2.5'>
            {[
              { label: '场租', val: courtFee, set: setCourtFee },
              { label: '用球', val: shuttleFee, set: setShuttleFee },
              { label: '杂费', val: extraFee, set: setExtraFee }
            ].map((f) => (
              <View key={f.label}>
                <Text className='block text-[11px] text-court-muted mb-1'>{f.label}</Text>
                <Input
                  type='digit'
                  value={f.val}
                  placeholder='0.00'
                  onInput={(e) => f.set(e.detail.value)}
                  className='h-[42px] px-2.5 rounded-xl bg-slate-50 border border-court-line text-[15px] font-bold text-court-ink'
                />
              </View>
            ))}
          </View>

          {/* 常用金额一键快填 */}
          <View className='mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5'>
            <Text className='text-[11px] text-court-muted mr-0.5'>场租快填</Text>
            {['120', '160', '200', '240'].map((v) => (
              <Text
                key={`c_${v}`}
                onClick={() => setCourtFee(v)}
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums ${
                  courtFee === v
                    ? 'bg-brand-600 text-white border-brand-600'
                    : 'bg-slate-50 text-court-muted border-court-line'
                }`}
              >
                ¥{v}
              </Text>
            ))}
          </View>
        </View>

        {/* 分摊对象 */}
        <View className='bg-white rounded-card p-4 border border-court-line'>
          <View className='flex items-center justify-between gap-2 mb-3'>
            <Text className='text-[15px] font-bold text-court-ink whitespace-nowrap'>分摊对象</Text>
            <View className='flex items-center p-1 rounded-full bg-slate-100 gap-1 flex-shrink-0'>
              <Text
                onClick={() => setMode('count')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                  mode === 'count' ? 'bg-white text-brand-700 shadow-sm' : 'text-court-muted'
                }`}
              >
                按人数
              </Text>
              <Text
                onClick={() => setMode('roster')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                  mode === 'roster' ? 'bg-white text-brand-700 shadow-sm' : 'text-court-muted'
                }`}
              >
                按名单/权重
              </Text>
            </View>
          </View>
          {mode === 'roster' && (
            <View className='flex items-center justify-between mb-2.5'>
              <Text className='text-[11px] text-court-muted'>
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
              <Text className='text-[14px] font-semibold text-court-ink'>参与人数</Text>
              <View className='flex items-center gap-4'>
                <View
                  onClick={() => setAnonymousCount((c) => Math.max(1, c - 1))}
                  className='w-[40px] h-[40px] rounded-full bg-slate-100 flex items-center justify-center text-[18px] font-bold'
                >
                  −
                </View>
                <Text className='text-[16px] font-extrabold text-court-ink min-w-[48px] text-center'>
                  {anonymousCount} 人
                </Text>
                <View
                  onClick={() => setAnonymousCount((c) => Math.min(60, c + 1))}
                  className='w-[40px] h-[40px] rounded-full bg-slate-100 flex items-center justify-center text-[18px] font-bold'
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
                  placeholder='输入球友昵称添加'
                  onInput={(e) => setNewName(e.detail.value)}
                  className='flex-1 h-[40px] px-3 rounded-xl bg-slate-50 border border-court-line text-[14px]'
                />
                <Button
                  className='w-[76px] h-[40px] leading-[40px] rounded-xl bg-brand-600 text-white text-[13px] font-bold m-0'
                  onClick={addMember}
                >
                  添加
                </Button>
              </View>

              {result.ok && (
                <View className='space-y-2'>
                  {result.items.map((item) => (
                    <View
                      key={item.id}
                      className='flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-court-line'
                    >
                      <View className='min-w-0 flex-1'>
                        <Text className='block text-[14px] font-bold text-court-ink truncate'>
                          {item.name}
                        </Text>
                        <Text
                          className={`block mt-0.5 text-[12px] ${
                            item.isPayer ? 'text-blue-700 font-semibold' : 'text-court-muted'
                          }`}
                        >
                          {item.isPayer ? `垫付人 · 应收 ¥${item.netText}` : `应付 ¥${item.shareText}`}
                        </Text>
                      </View>
                      <View className='flex items-center gap-1.5 flex-shrink-0'>
                        <Text
                          onClick={() => cycleWeight(item.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                            item.weight !== 1
                              ? 'bg-brand-50 border-brand-500 text-brand-700'
                              : 'bg-white border-court-line text-slate-600'
                          }`}
                        >
                          ×{item.weight}
                        </Text>
                        <Text
                          onClick={() => setPayerId(item.isPayer ? '' : item.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                            item.isPayer
                              ? 'bg-blue-50 border-blue-500 text-blue-700'
                              : 'bg-white border-court-line text-slate-600'
                          }`}
                        >
                          {item.isPayer ? '已垫付' : '垫付'}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
