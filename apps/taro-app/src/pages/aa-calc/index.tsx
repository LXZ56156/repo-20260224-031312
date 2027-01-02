import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro, {
  usePageScroll,
  useRouter,
  useShareAppMessage,
  useShareTimeline
} from '@tarojs/taro';
import { Calculator, ChevronDown, ChevronUp, Wallet, X } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  AppButton,
  PillTag,
  RollingDigits,
  SectionHeader,
  SegmentTabs,
  SkeletonCard,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import {
  applyGenderDiscount,
  buildBillText,
  calculateAA,
  computeShuttleCostYuan,
  formatCents,
  resetParticipantsEven,
  type AAParticipantInput,
  type AAParticipantResult
} from '@/core/aaCalc';
import { copyTextWithToast } from '@/platform/clipboard';
import {
  fetchCompletedTournamentById,
  getLastCloudFetchError
} from '@/platform/cloud';
import { getSafeWindowMetrics } from '@/platform/windowMetrics';
import { tournamentStore, useActiveTournament } from '@/store/tournamentStore';
import { COLORS, PLACEHOLDER_STYLE } from '../../theme/tokens';

const COURT_PRESETS = ['120', '160', '200', '240'] as const;

const SHUTTLE_PRESETS = [
  { label: '1筒 ¥90', value: '90' },
  { label: '2筒 ¥180', value: '180' },
  { label: '3筒 ¥270', value: '270' }
];

function mapPlayerGender(raw?: string): 'M' | 'F' | undefined {
  if (raw === 'male' || raw === 'M') return 'M';
  if (raw === 'female' || raw === 'F') return 'F';
  return undefined;
}

function toParticipants(
  players: Array<{ id?: string; name?: string; gender?: string }>
): AAParticipantInput[] {
  return (players || []).map((p, idx) => {
    const gender = mapPlayerGender(p?.gender);
    return {
      id: String(p?.id || `p_${idx + 1}`),
      name: String(p?.name || `球友${idx + 1}`),
      ...(gender ? { gender } : {}),
      weight: 1,
      adjustCents: 0
    };
  });
}

function resolveHeroTotalFontClass(text: string): string {
  const len = text.length;
  if (len <= 7) return 'text-[34px]';
  if (len <= 9) return 'text-[28px]';
  return 'text-[24px]';
}

function resolveHeroShareFontClass(text: string): string {
  const len = text.length;
  if (len <= 7) return 'text-[20px]';
  if (len <= 9) return 'text-[17px]';
  return 'text-[15px]';
}

function resolveFeeInputFontClass(raw: string): string {
  const len = String(raw || '').length;
  if (len >= 8) return 'text-[12px]';
  if (len >= 7) return 'text-[13px]';
  return 'text-[15px]';
}

export default function AACalcPage() {
  const router = useRouter();
  const tournament = useActiveTournament();
  const historyId = (() => {
    if (!router.params?.historyId) return '';
    try {
      return decodeURIComponent(String(router.params.historyId)).trim();
    } catch {
      return String(router.params.historyId).trim();
    }
  })();

  const initialSource = useMemo(() => {
    if (historyId) {
      const localHistory = tournamentStore.getCompletedHistory();
      const matched = localHistory.find((item) => item.id === historyId);
      if (matched) {
        return {
          title: matched.name,
          players: matched.players || [],
          matchedLocalHistory: true
        };
      }
      if (tournament.id === historyId || tournament.cloudId === historyId) {
        return {
          title: tournament.name,
          players: tournament.players || [],
          matchedLocalHistory: true
        };
      }
      return {
        title: '',
        players: [],
        matchedLocalHistory: false
      };
    }
    return {
      title: tournament.name || '羽球',
      players: tournament.players || [],
      matchedLocalHistory: false
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const needsRemoteHistory = Boolean(historyId && !initialSource.matchedLocalHistory);
  const [historyLoading, setHistoryLoading] = useState(needsRemoteHistory);
  const [historyLoadError, setHistoryLoadError] = useState<string | null>(null);

  const [billTitle, setBillTitle] = useState(initialSource.title);
  const [courtFee, setCourtFee] = useState('160');
  const [shuttleFee, setShuttleFee] = useState('90');
  const [extraFee, setExtraFee] = useState('');
  const [shuttleCalcOpen, setShuttleCalcOpen] = useState(false);
  const [shuttleCount, setShuttleCount] = useState('6');
  const [shuttleUnitPrice, setShuttleUnitPrice] = useState('8');

  const [mode, setMode] = useState<'count' | 'roster'>(() =>
    !historyId && initialSource.players.length === 0 ? 'count' : 'roster'
  );
  const [anonymousCount, setAnonymousCount] = useState(
    Math.max(4, initialSource.players.length)
  );
  const [participants, setParticipants] = useState<AAParticipantInput[]>(() =>
    toParticipants(initialSource.players)
  );
  const [payerId, setPayerId] = useState(String(initialSource.players[0]?.id || ''));
  const [newName, setNewName] = useState('');
  const [showCompactSummary, setShowCompactSummary] = useState(false);
  const userEditedRef = useRef(false);
  const aliveRef = useRef(true);
  const navTop = useMemo(() => getSafeWindowMetrics().totalTopHeight, []);

  const loadRemoteHistory = useCallback(async () => {
    if (!historyId || initialSource.matchedLocalHistory) return;
    setHistoryLoading(true);
    setHistoryLoadError(null);
    try {
      const snap = await fetchCompletedTournamentById(historyId);
      if (!aliveRef.current) return;
      if (!snap || !Array.isArray(snap.players) || snap.players.length === 0) {
        setHistoryLoadError(
          getLastCloudFetchError() || '未能加载该局历史名单，请重试或手动添加'
        );
        return;
      }
      if (!userEditedRef.current) {
        const next = toParticipants(snap.players);
        setBillTitle(snap.name || '羽球');
        setParticipants(next);
        setAnonymousCount(Math.max(1, next.length));
        setPayerId(String(next[0]?.id || ''));
        setMode('roster');
      }
      setHistoryLoadError(null);
    } finally {
      if (aliveRef.current) {
        setHistoryLoading(false);
      }
    }
  }, [historyId, initialSource.matchedLocalHistory]);

  // 若携带 historyId 且本地同步未命中，则异步从历史档案补全真实球友名单与标题（不覆盖用户已编辑状态）
  useEffect(() => {
    aliveRef.current = true;
    if (historyId && !initialSource.matchedLocalHistory) {
      void loadRemoteHistory();
    }
    return () => {
      aliveRef.current = false;
    };
  }, [historyId, initialSource.matchedLocalHistory, loadRemoteHistory]);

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
    userEditedRef.current = true;
    const safePlayers = tournament.players || [];
    const next = toParticipants(safePlayers);
    setBillTitle(tournament.name || '羽球');
    setParticipants(next);
    setAnonymousCount(Math.max(1, next.length));
    setPayerId(String(next[0]?.id || ''));
    Taro.showToast({ title: `已同步 ${next.length} 人名单`, icon: 'none' });
  };

  const computedShuttleYuan = useMemo(
    () => computeShuttleCostYuan(Number(shuttleCount), Number(shuttleUnitPrice)),
    [shuttleCount, shuttleUnitPrice]
  );

  const computedShuttleText = useMemo(
    () => computedShuttleYuan.toFixed(2),
    [computedShuttleYuan]
  );

  const applyShuttleCalc = () => {
    if (computedShuttleYuan <= 0) {
      Taro.showToast({ title: '请输入有效的颗数与单价', icon: 'none' });
      return;
    }
    userEditedRef.current = true;
    const inputVal = Number.isInteger(computedShuttleYuan)
      ? String(computedShuttleYuan)
      : computedShuttleYuan.toFixed(2);
    setShuttleFee(inputVal);
    setShuttleCalcOpen(false);
    Taro.showToast({ title: `已填入用球费 ¥${computedShuttleText}`, icon: 'none' });
  };

  const hasFemale = useMemo(
    () => participants.some((p) => p.gender === 'F'),
    [participants]
  );

  const isFemaleMinus5Active = useMemo(() => {
    const females = participants.filter((p) => p.gender === 'F');
    return (
      females.length > 0 &&
      females.every((p) => (p.adjustCents || 0) === -500 && (p.weight ?? 1) === 1)
    );
  }, [participants]);

  const isFemaleHalfActive = useMemo(() => {
    const females = participants.filter((p) => p.gender === 'F');
    return (
      females.length > 0 &&
      females.every((p) => (p.weight ?? 1) === 0.5 && (p.adjustCents || 0) === 0)
    );
  }, [participants]);

  const hasAnyAdjustment = useMemo(
    () =>
      participants.some(
        (p) => (p.weight ?? 1) !== 1 || (p.adjustCents || 0) !== 0
      ),
    [participants]
  );

  const handleFemaleMinus5 = () => {
    userEditedRef.current = true;
    setParticipants((prev) =>
      applyGenderDiscount(resetParticipantsEven(prev), 'F', 'adjust', -5)
    );
  };

  const handleFemaleHalf = () => {
    userEditedRef.current = true;
    setParticipants((prev) =>
      applyGenderDiscount(resetParticipantsEven(prev), 'F', 'weight', 0.5)
    );
  };

  const handleResetEven = () => {
    userEditedRef.current = true;
    setParticipants((prev) => resetParticipantsEven(prev));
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
        return (Number.isFinite(w) && w > 0 && w !== 1) || (p.adjustCents || 0) !== 0;
      }),
    [mode, participants]
  );

  const standardShareText = useMemo(() => {
    if (!result.ok) return '0.00';
    if (!hasCustomWeights) return result.perPersonApproxText;
    const totalWeight = result.items.reduce(
      (sum, item) => sum + (Number.isFinite(item.weight) && item.weight > 0 ? item.weight : 0),
      0
    );
    if (totalWeight <= 0) return '0.00';
    const totalAdjustCents = result.items.reduce(
      (sum, item) => sum + (Number.isFinite(item.adjustCents) ? item.adjustCents : 0),
      0
    );
    const pool = Math.max(0, result.totalCents - totalAdjustCents);
    return formatCents(Math.round(pool / totalWeight));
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
    userEditedRef.current = true;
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
    userEditedRef.current = true;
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
    userEditedRef.current = true;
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
    userEditedRef.current = true;
    setParticipants((prev) => [
      ...prev,
      { id: `m_${Date.now()}`, name, weight: 1, adjustCents: 0 }
    ]);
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
      buildBillText(result, `${billTitle || '羽球'} AA 账单`),
      '账单已复制，可直接发群',
      'success'
    );
  };

  const displayMemberCount = result.ok
    ? result.memberCount
    : mode === 'roster'
    ? participants.length
    : anonymousCount;

  const totalAmountDisplay = `¥${result.ok ? result.totalText : '0.00'}`;
  const shareAmountDisplay = `¥${standardShareText}`;
  const totalFontCls = resolveHeroTotalFontClass(totalAmountDisplay);
  const shareFontCls = resolveHeroShareFontClass(shareAmountDisplay);
  const isVeryLongSummary =
    totalAmountDisplay.length + shareAmountDisplay.length >= 18;

  return (
    <View className='min-h-screen bg-court-bg pb-[124px]'>
      <SafeNavBar title='费用 AA 计算' showBack />

      {showCompactSummary && !historyLoading && (
        <View
          style={{ top: `${navTop}px` }}
          className='fixed left-0 right-0 z-30 ios-glass-subbar px-4 py-2 flex items-center justify-between gap-2 sheet-up'
        >
          <View className='flex items-baseline gap-1.5 min-w-0'>
            <Text className='text-[12px] font-medium text-court-muted whitespace-nowrap flex-shrink-0'>
              总费用
            </Text>
            <Text className='text-[14px] font-black text-court-ink tabular-nums whitespace-nowrap'>
              {totalAmountDisplay}
            </Text>
            {hasExemptMembers && !isVeryLongSummary && (
              <Text className='text-[11px] font-medium text-court-muted tabular-nums truncate'>
                ({activeShareCount}人分摊)
              </Text>
            )}
          </View>
          <View className='flex items-baseline gap-1 flex-shrink-0'>
            <Text className='text-[12px] font-medium text-court-muted whitespace-nowrap'>
              {hasCustomWeights ? '标准份' : '人均'}
            </Text>
            <Text className='text-[14px] font-bold text-brand-600 tabular-nums whitespace-nowrap'>
              {shareAmountDisplay}
            </Text>
          </View>
        </View>
      )}

      <View className='px-5 pt-3 flex flex-col gap-4'>
        {historyLoading ? (
          <View className='flex flex-col gap-3'>
            <SkeletonCard variant='hero' />
            <SkeletonCard variant='list' />
            <SkeletonCard variant='list' />
          </View>
        ) : (
          <>
            {historyLoadError && (
              <SurfaceCard className='px-4 py-3 flex items-center justify-between gap-3 border border-rose-200/70 bg-rose-50/60'>
                <Text className='text-[12px] font-semibold text-accent-rose min-w-0 flex-1'>
                  {historyLoadError}
                </Text>
                <PillTag
                  size='sm'
                  tone='rose'
                  active
                  onClick={() => void loadRemoteHistory()}
                >
                  重试
                </PillTag>
              </SurfaceCard>
            )}

            {/* 瓷釉玉光账单总览卡 */}
            <SurfaceCard variant='hero-dark' className='p-5 reveal reveal-1'>
              {historyId && billTitle && (
                <Text className='block mb-1.5 text-[12px] font-semibold text-brand-700 truncate'>
                  {billTitle}
                </Text>
              )}
              <View className='flex flex-wrap items-end justify-between gap-x-3 gap-y-2.5'>
                <View className='min-w-0'>
                  <Text className='block text-[12px] font-medium text-court-muted tabular-nums whitespace-nowrap'>
                    {hasExemptMembers && result.ok
                      ? `总费用 · ${result.memberCount} 人（${activeShareCount}人分摊）`
                      : `总费用 · ${displayMemberCount} 人`}
                  </Text>
                  <View className='mt-2'>
                    <RollingDigits
                      value={totalAmountDisplay}
                      className={`${totalFontCls} leading-none font-black text-court-ink tracking-tight`}
                    />
                  </View>
                </View>
                <View className='text-right pb-0.5 flex-shrink-0 ml-auto'>
                  <Text className='block text-[12px] font-medium text-court-muted whitespace-nowrap'>
                    {hasCustomWeights ? '标准份' : '人均'}
                  </Text>
                  <View className='mt-1 flex justify-end'>
                    <RollingDigits
                      value={shareAmountDisplay}
                      className={`${shareFontCls} leading-none font-extrabold text-brand-600`}
                    />
                  </View>
                </View>
              </View>

              {result.ok && result.payerName && (
                <View className='mt-4 px-3 py-2.5 rounded-control bg-brand-50 border border-brand-200/70 flex items-center justify-between gap-2'>
                  <View className='flex items-center gap-1.5 min-w-0 flex-1'>
                    <View className='flex-shrink-0 flex items-center justify-center'>
                      <Wallet size={15} color={COLORS.brand[600]} strokeWidth={1.85} />
                    </View>
                    <Text className='text-[12px] font-semibold text-brand-700 min-w-0 truncate'>
                      垫付：{result.payerName}
                    </Text>
                  </View>
                  <Text className='text-[12px] font-bold text-brand-700 tabular-nums whitespace-nowrap flex-shrink-0'>
                    应收 ¥{result.payerReceivableText}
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
            <SurfaceCard className='p-4 reveal reveal-2 flex flex-col gap-3.5'>
              <SectionHeader
                title='费用明细'
                className='!px-0'
                right={
                  <PillTag
                    size='sm'
                    tone={shuttleCalcOpen ? 'brand' : 'muted'}
                    active={shuttleCalcOpen}
                    onClick={() => setShuttleCalcOpen((prev) => !prev)}
                  >
                    <Calculator
                      size={12}
                      color={shuttleCalcOpen ? COLORS.court.surface : COLORS.court.muted}
                      strokeWidth={2}
                    />
                    <Text className='leading-none whitespace-nowrap'>按颗算</Text>
                    {shuttleCalcOpen ? (
                      <ChevronUp size={12} color={COLORS.court.surface} strokeWidth={2.2} />
                    ) : (
                      <ChevronDown size={12} color={COLORS.court.muted} strokeWidth={2.2} />
                    )}
                  </PillTag>
                }
              />

              <View className='grid grid-cols-3 gap-1.5'>
                {[
                  { label: '场租', val: courtFee, set: setCourtFee },
                  { label: '用球', val: shuttleFee, set: setShuttleFee },
                  { label: '杂费', val: extraFee, set: setExtraFee }
                ].map((f) => {
                  const inputSizeCls = resolveFeeInputFontClass(f.val);
                  return (
                    <View key={f.label} className='min-w-0'>
                      <Text className='block text-[12px] font-semibold text-court-muted mb-1'>
                        {f.label}
                      </Text>
                      <View className='input-shell flex items-center h-[42px] px-2'>
                        <Text className='text-[11px] font-bold text-court-muted mr-0.5 flex-shrink-0'>
                          ¥
                        </Text>
                        <Input
                          type='digit'
                          maxlength={10}
                          cursorSpacing={96}
                          value={f.val}
                          placeholder='0.00'
                          placeholderStyle={PLACEHOLDER_STYLE}
                          onInput={(e) => {
                            userEditedRef.current = true;
                            f.set(e.detail.value);
                          }}
                          className={`flex-1 min-w-0 h-full ${inputSizeCls} font-extrabold text-court-ink tabular-nums`}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>

              {shuttleCalcOpen && (
                <View className='sheet-up p-3 rounded-control bg-brand-50/70 border border-brand-200/60 flex flex-col gap-2.5'>
                  <View className='flex items-center gap-2'>
                    <View className='input-shell bg-white flex items-center h-[36px] px-2.5 flex-1 min-w-0'>
                      <Input
                        type='digit'
                        value={shuttleCount}
                        placeholder='颗数'
                        placeholderStyle={PLACEHOLDER_STYLE}
                        onInput={(e) => setShuttleCount(e.detail.value)}
                        className='flex-1 min-w-0 h-full text-[13px] font-bold text-court-ink tabular-nums'
                      />
                      <Text className='text-[12px] font-medium text-court-muted flex-shrink-0 ml-1'>
                        颗
                      </Text>
                    </View>
                    <Text className='text-[12px] font-bold text-court-muted flex-shrink-0'>×</Text>
                    <View className='input-shell bg-white flex items-center h-[36px] px-2.5 flex-1 min-w-0'>
                      <Input
                        type='digit'
                        value={shuttleUnitPrice}
                        placeholder='单价'
                        placeholderStyle={PLACEHOLDER_STYLE}
                        onInput={(e) => setShuttleUnitPrice(e.detail.value)}
                        className='flex-1 min-w-0 h-full text-[13px] font-bold text-court-ink tabular-nums'
                      />
                      <Text className='text-[12px] font-medium text-court-muted flex-shrink-0 ml-1'>
                        ¥/颗
                      </Text>
                    </View>
                  </View>
                  <View className='flex items-center justify-between gap-2'>
                    <Text className='text-[12px] font-medium text-court-muted tabular-nums min-w-0 truncate'>
                      {computedShuttleYuan > 0
                        ? `折合 ¥${computedShuttleText}`
                        : '输入颗数与单价自动折算'}
                    </Text>
                    <PillTag
                      size='md'
                      tone='brand'
                      active
                      onClick={applyShuttleCalc}
                    >
                      {computedShuttleYuan > 0 ? `填入 ¥${computedShuttleText}` : '填入'}
                    </PillTag>
                  </View>
                </View>
              )}

              <View className='pt-1 flex flex-col gap-2.5'>
                <View className='flex items-center gap-2'>
                  <Text className='text-[11px] font-semibold text-court-muted flex-shrink-0 whitespace-nowrap'>
                    场租快填
                  </Text>
                  <View className='grid grid-cols-4 gap-1.5 flex-1 min-w-0'>
                    {COURT_PRESETS.map((v) => (
                      <PillTag
                        key={`c_${v}`}
                        size='sm'
                        tone='brand'
                        active={courtFee === v}
                        className='w-full !px-1 !text-[11px]'
                        onClick={() => {
                          userEditedRef.current = true;
                          setCourtFee(v);
                        }}
                      >
                        ¥{v}
                      </PillTag>
                    ))}
                  </View>
                </View>

                <View className='flex items-center gap-2'>
                  <Text className='text-[11px] font-semibold text-court-muted flex-shrink-0 whitespace-nowrap'>
                    用球快填
                  </Text>
                  <View className='grid grid-cols-3 gap-1.5 flex-1 min-w-0'>
                    {SHUTTLE_PRESETS.map((preset) => (
                      <PillTag
                        key={`s_${preset.value}`}
                        size='sm'
                        tone='brand'
                        active={shuttleFee === preset.value}
                        className='w-full !px-1 !text-[11px]'
                        onClick={() => {
                          userEditedRef.current = true;
                          setShuttleFee(preset.value);
                        }}
                      >
                        {preset.label}
                      </PillTag>
                    ))}
                  </View>
                </View>
              </View>
            </SurfaceCard>

            {/* 分摊对象 */}
            <SurfaceCard className='p-4 flex flex-col gap-3'>
              <View className='flex items-center justify-between gap-2'>
                <Text className='text-[15px] font-bold text-court-ink whitespace-nowrap'>
                  分摊对象
                </Text>
                <SegmentTabs
                  size='sm'
                  value={mode}
                  onChange={(nextMode) => {
                    userEditedRef.current = true;
                    setMode(nextMode);
                  }}
                  className='w-[168px]'
                  options={[
                    { key: 'count', label: '按人数' },
                    { key: 'roster', label: '按名单' }
                  ]}
                />
              </View>

              {mode === 'roster' && (
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[12px] text-court-muted tabular-nums'>
                    已载入 {participants.length} 人
                  </Text>
                  <PillTag size='sm' tone='brand' onClick={syncFromTournament}>
                    同步当前球局 ({(tournament.players || []).length}人)
                  </PillTag>
                </View>
              )}

              {mode === 'roster' && hasFemale && (
                <View className='flex items-center gap-1.5 flex-wrap'>
                  <PillTag
                    size='sm'
                    tone='rose'
                    active={isFemaleMinus5Active}
                    onClick={handleFemaleMinus5}
                  >
                    女生 -¥5
                  </PillTag>
                  <PillTag
                    size='sm'
                    tone='rose'
                    active={isFemaleHalfActive}
                    onClick={handleFemaleHalf}
                  >
                    女生半价
                  </PillTag>
                  {hasAnyAdjustment && (
                    <PillTag size='sm' tone='muted' onClick={handleResetEven}>
                      重置均摊
                    </PillTag>
                  )}
                </View>
              )}

              {mode === 'count' ? (
                <View className='flex items-center justify-between py-2'>
                  <Text className='text-[14px] font-bold text-court-ink'>参与人数</Text>
                  <View className='flex items-center gap-4'>
                    <View
                      onClick={() => {
                        userEditedRef.current = true;
                        setAnonymousCount((c) => Math.max(1, c - 1));
                      }}
                      className='w-[44px] h-[44px] rounded-full bg-court-soft flex items-center justify-center tap-pill'
                    >
                      <Text className='text-[18px] font-bold text-court-ink leading-none'>−</Text>
                    </View>
                    <Text className='text-[18px] font-black text-court-ink min-w-[54px] text-center tabular-nums'>
                      {anonymousCount} 人
                    </Text>
                    <View
                      onClick={() => {
                        userEditedRef.current = true;
                        setAnonymousCount((c) => Math.min(60, c + 1));
                      }}
                      className='w-[44px] h-[44px] rounded-full bg-court-soft flex items-center justify-center tap-pill'
                    >
                      <Text className='text-[18px] font-bold text-court-ink leading-none'>＋</Text>
                    </View>
                  </View>
                </View>
              ) : (
                <View className='flex flex-col gap-3'>
                  <View className='flex items-center gap-2'>
                    <View className='input-shell flex-1 h-[40px] px-3 flex items-center'>
                      <Input
                        value={newName}
                        maxlength={16}
                        cursorSpacing={96}
                        placeholder='输入球友昵称添加'
                        placeholderStyle={PLACEHOLDER_STYLE}
                        onInput={(e) => setNewName(e.detail.value)}
                        onConfirm={addMember}
                        className='w-full h-full text-[14px] text-court-ink'
                      />
                    </View>
                    <AppButton size='sm' className='w-[72px]' onClick={addMember}>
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
                    <View className='flex flex-col'>
                      {participants.map((p, idx) => {
                        const id = String(p?.id || `p_${idx + 1}`);
                        const name = String(p?.name || `球友${idx + 1}`);
                        const weight =
                          typeof p?.weight === 'number' &&
                          Number.isFinite(p.weight) &&
                          p.weight >= 0
                            ? p.weight
                            : 1;
                        const adjustCents =
                          typeof p?.adjustCents === 'number' && Number.isFinite(p.adjustCents)
                            ? Math.round(p.adjustCents)
                            : 0;
                        const computed = resultItemById.get(id);
                        const isPayer = computed ? computed.isPayer : payerId === id;
                        const metaParts: string[] = [];
                        if (isPayer) {
                          metaParts.push(
                            computed ? `垫付 · 本人份 ¥${computed.shareText}` : '垫付'
                          );
                        }
                        if (weight === 0) {
                          metaParts.push('免分摊');
                        } else if (weight !== 1) {
                          metaParts.push(`×${weight}`);
                        }
                        if (adjustCents !== 0) {
                          metaParts.push(
                            `${adjustCents > 0 ? '+' : '-'}¥${formatCents(Math.abs(adjustCents))}`
                          );
                        }

                        return (
                          <View
                            key={id}
                            className={`py-3 flex flex-col gap-2 ${
                              idx > 0 ? 'border-t border-court-line/60' : ''
                            }`}
                          >
                            {/* 上行：昵称 + 精确应摊/净额 + 44×44 删除热区 */}
                            <View className='flex items-center justify-between gap-2'>
                              <View className='flex items-center gap-1.5 min-w-0 flex-1'>
                                {p.gender && (
                                  <View
                                    className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                      p.gender === 'F' ? 'bg-accent-rose' : 'bg-accent-blue'
                                    }`}
                                  />
                                )}
                                <Text className='text-[14px] font-semibold text-court-ink truncate'>
                                  {name}
                                </Text>
                              </View>
                              <View className='flex items-center gap-1.5 flex-shrink-0'>
                                <Text
                                  className={`text-[15px] font-bold tabular-nums whitespace-nowrap ${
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
                                    ? `+¥${computed.netText}`
                                    : weight === 0
                                    ? '¥0.00'
                                    : `¥${computed.shareText}`}
                                </Text>
                                <View
                                  onClick={() => removeMember(id)}
                                  className='w-11 h-11 -mr-2 -my-1.5 flex items-center justify-center flex-shrink-0 tap-pill'
                                >
                                  <View className='w-7 h-7 rounded-full bg-court-soft flex items-center justify-center'>
                                    <X size={13} color={COLORS.court.placeholder} strokeWidth={2} />
                                  </View>
                                </View>
                              </View>
                            </View>

                            {/* 下行：分摊明细注释 + 轻量权重/垫付操作胶囊 */}
                            <View className='flex items-center justify-between gap-2'>
                              <Text className='text-[12px] font-medium text-court-muted tabular-nums min-w-0 flex-1 truncate'>
                                {metaParts.length > 0 ? metaParts.join(' · ') : '标准均摊'}
                              </Text>
                              <View className='flex items-center gap-1.5 flex-shrink-0'>
                                <PillTag
                                  size='sm'
                                  tone={weight !== 1 ? 'brand' : 'muted'}
                                  onClick={() => cycleWeight(id)}
                                >
                                  {weight === 1 ? '权重' : weight === 0 ? '免摊' : `×${weight}`}
                                </PillTag>
                                <PillTag
                                  size='sm'
                                  tone={isPayer ? 'blue' : 'muted'}
                                  active={isPayer}
                                  onClick={() => togglePayer(id, isPayer, name)}
                                >
                                  {isPayer ? '已垫付' : '设为垫付'}
                                </PillTag>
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
          </>
        )}
      </View>

      {!historyLoading && (
        <StickyActionBar>
          <AppButton block size='md' primaryCta onClick={copyBill}>
            复制文字账单发群
          </AppButton>
        </StickyActionBar>
      )}
    </View>
  );
}
