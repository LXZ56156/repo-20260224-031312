import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input, ScrollView, CustomWrapper } from '@tarojs/components';
import Taro, {
  useDidHide,
  useDidShow,
  useRouter,
  useShareAppMessage,
  useShareTimeline,
  useUnload
} from '@tarojs/taro';
import {
  CircleCheck,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Users
} from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { SyncStatusBadge } from '@/components/SyncStatusBadge';
import { TopToastHost } from '@/components/TopToastHost';
import { MiniCourtIndicator } from '@/components/match/MiniCourtIndicator';
import {
  AppButton,
  MetricTile,
  PillTag,
  RollingDigits,
  SegmentTabs,
  SkeletonCard,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import { computeMatchMomentum } from '@/core/matchMomentum';
import {
  computeSquadTotals,
  computeStandings,
  getDynamicScoreCap,
  getRoundBenchPlayers,
  getScoreCapForPointsPerGame,
  type DoublesMatch,
  type RosterPlayer
} from '@/core/rotation';
import { extractShareTournamentId } from '@/core/routeFallback';
import { buildTournamentSharePayload } from '@/core/shareDefaults';
import {
  getBenchPlayersForMatch,
  isPlaceholderPlayer,
  type SubstitutionScope
} from '@/core/substitution';
import { analyzeScheduleFairness } from '@/core/scheduleFairness';
import { copyTextWithToast } from '@/platform/clipboard';
import {
  cloudFinishTournament,
  cloudSubmitScore,
  fetchTournamentDetail,
  isH5Preview
} from '@/platform/cloud';
import { getSafeWindowMetrics } from '@/platform/windowMetrics';
import {
  buildShareReportText,
  tournamentStore,
  useActiveTournament,
  type MatchMode
} from '@/store/tournamentStore';
import { toastStore } from '@/store/toastStore';
import { COLORS, PLACEHOLDER_STYLE } from '../../theme/tokens';

function formatPointDiff(diff: number): string {
  return diff > 0 ? `+${diff}` : `${diff}`;
}

function getQuickScorePresets(pointsPerGame: 11 | 15 | 21): Array<[number, number]> {
  if (pointsPerGame === 11) {
    return [
      [11, 9],
      [11, 8],
      [11, 7],
      [11, 5]
    ];
  }
  if (pointsPerGame === 15) {
    return [
      [15, 13],
      [15, 12],
      [15, 11],
      [15, 9]
    ];
  }
  return [
    [21, 19],
    [21, 18],
    [21, 17],
    [21, 15]
  ];
}

function clampScoreInput(raw: string, pointsPerGame: 11 | 15 | 21): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const maxPts = getScoreCapForPointsPerGame(pointsPerGame);
  return Math.max(0, Math.min(maxPts, parseInt(digits, 10) || 0));
}

function triggerLightHaptic() {
  if (isH5Preview()) return;
  try {
    if (typeof Taro.vibrateShort === 'function') {
      void Taro.vibrateShort({ type: 'light' });
    }
  } catch {
    // ignore unsupported platform
  }
}

function confirmModal(options: {
  title: string;
  content: string;
  confirmText?: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    Taro.showModal({
      title: options.title,
      content: options.content,
      confirmText: options.confirmText || '确认',
      success: (res) => resolve(Boolean(res.confirm)),
      fail: () => resolve(false)
    });
  });
}

function PlayerChip({
  player,
  align = 'left',
  dark = false
}: {
  player?: RosterPlayer;
  align?: 'left' | 'right';
  dark?: boolean;
}) {
  if (!player || !player.name) return null;
  const dotCls =
    player.gender === 'female'
      ? 'bg-accent-rose'
      : player.gender === 'male'
      ? 'bg-accent-blue'
      : 'bg-accent-amber';

  return (
    <View className={`flex items-center gap-1.5 min-w-0 ${align === 'right' ? 'justify-end' : ''}`}>
      {align === 'left' && <View className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotCls}`} />}
      <Text className={`text-[14px] font-extrabold truncate ${dark ? 'text-white' : 'text-court-ink'}`}>
        {player.name}
      </Text>
      {align === 'right' && <View className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotCls}`} />}
    </View>
  );
}

interface MatchCardProps {
  tournamentId: string;
  match: DoublesMatch;
  mode: MatchMode;
  allPlayers: RosterPlayer[];
  pointsPerGame: 11 | 15 | 21;
  isCloudTournament: boolean;
  justSwapped: boolean;
  onUpdateScore: (id: string, deltaA: number, deltaB: number) => void;
  onSetExactScore: (id: string, scoreA: number, scoreB: number, finish: boolean) => void;
  onQuickFinish: (id: string, winner: 'A' | 'B') => void;
  onFinishMatch: (id: string) => void;
  onSetServer: (id: string, side: 'A' | 'B') => void;
  onConfirmSwapPartners: (id: string) => void;
  onUndoSwapPartners: (id: string) => void;
  onSubstitute: (
    oldPlayerId: string,
    newPlayerId: string,
    scope: SubstitutionScope,
    matchId: string
  ) => void;
}

/**
 * 使用 Taro <CustomWrapper> + React.memo 隔离单场记分卡：
 * 在微信小程序端点击 +1 / -1 时，仅局部 setData 当前卡片，避免整页重绘卡顿。
 */
const MatchScoreCard = memo(function MatchScoreCard({
  tournamentId,
  match,
  mode,
  allPlayers,
  pointsPerGame,
  isCloudTournament,
  justSwapped,
  onUpdateScore,
  onSetExactScore,
  onQuickFinish,
  onFinishMatch,
  onSetServer,
  onConfirmSwapPartners,
  onUndoSwapPartners,
  onSubstitute
}: MatchCardProps) {
  const [subOpen, setSubOpen] = useState(false);
  const [quickEditOpen, setQuickEditOpen] = useState(false);
  const [quickFinishOpen, setQuickFinishOpen] = useState(false);
  const [swapConfirmOpen, setSwapConfirmOpen] = useState(false);
  const [draftA, setDraftA] = useState(String(match.scoreA));
  const [draftB, setDraftB] = useState(String(match.scoreB));
  const [selectedOutId, setSelectedOutId] = useState<string>('');
  const [subScope, setSubScope] = useState<SubstitutionScope>('single_match');

  // 跨局或场次复用时彻底清空卡片局部交互态，杜绝残留
  useEffect(() => {
    setSubOpen(false);
    setQuickEditOpen(false);
    setQuickFinishOpen(false);
    setSwapConfirmOpen(false);
    setSelectedOutId('');
    setDraftA(String(match.scoreA));
    setDraftB(String(match.scoreB));
  }, [tournamentId, match.id]);

  const isFinished = match.status === 'finished';
  const isTied = match.scoreA === match.scoreB;
  const scoreCap = getScoreCapForPointsPerGame(pointsPerGame);
  const capA = getDynamicScoreCap(pointsPerGame, match.scoreB);
  const capB = getDynamicScoreCap(pointsPerGame, match.scoreA);
  const aAtCap = match.scoreA >= capA;
  const bAtCap = match.scoreB >= capB;
  const isDraftTied =
    clampScoreInput(draftA, pointsPerGame) === clampScoreInput(draftB, pointsPerGame);
  const aWinning = match.scoreA > match.scoreB;
  const bWinning = match.scoreB > match.scoreA;
  const losePts = pointsPerGame === 11 ? 7 : pointsPerGame === 15 ? 11 : 15;
  const scorePresets = useMemo(() => getQuickScorePresets(pointsPerGame), [pointsPerGame]);
  const isDoublesMatch =
    !isPlaceholderPlayer(match.teamA[1]) && !isPlaceholderPlayer(match.teamB[1]);
  const momentum = useMemo(
    () => computeMatchMomentum(match, pointsPerGame),
    [match, pointsPerGame]
  );
  const showCourtWireframe = !isFinished && isDoublesMatch;
  const canSwapPartners =
    !isCloudTournament &&
    mode === 'multi_rotate' &&
    isDoublesMatch;

  const onCourtPlayers = useMemo(
    () =>
      [match.teamA[0], match.teamA[1], match.teamB[0], match.teamB[1]].filter(
        (p) => Boolean(p && String(p.name || '').trim() && !p.id.endsWith('__single_pad'))
      ),
    [match.teamA, match.teamB]
  );

  const activeOutId = onCourtPlayers.some((p) => p.id === selectedOutId)
    ? selectedOutId
    : (onCourtPlayers[0]?.id || '');

  const hasPotentialBench = !isCloudTournament && allPlayers.length > onCourtPlayers.length;

  const benchPlayers = useMemo(
    () => (subOpen ? getBenchPlayersForMatch(allPlayers, match, mode, activeOutId) : []),
    [subOpen, allPlayers, match, mode, activeOutId]
  );

  const openQuickEdit = () => {
    setDraftA(String(match.scoreA));
    setDraftB(String(match.scoreB));
    setSubOpen(false);
    setQuickFinishOpen(false);
    setSwapConfirmOpen(false);
    setQuickEditOpen(true);
  };

  const handleToggleQuickEdit = () => {
    if (!quickEditOpen) {
      openQuickEdit();
      return;
    }
    setQuickEditOpen(false);
  };

  const handleApplyQuickScore = (finish: boolean) => {
    const numA = clampScoreInput(draftA, pointsPerGame);
    const numB = clampScoreInput(draftB, pointsPerGame);
    if (finish && numA === numB) {
      Taro.showToast({ title: '羽毛球不能平局完赛，请先分出胜负', icon: 'none' });
      return;
    }
    triggerLightHaptic();
    onSetExactScore(match.id, numA, numB, finish);
    setQuickEditOpen(false);
  };

  const handleFinishClick = () => {
    triggerLightHaptic();
    if (isTied) {
      openQuickEdit();
      return;
    }
    onFinishMatch(match.id);
  };

  const isLive = match.status === 'playing' && !isFinished;

  return (
    <CustomWrapper>
      <SurfaceCard
        variant={isLive ? 'hero-dark' : 'default'}
        className='px-4 py-3.5'
      >
        {/* 顶栏：场地 + 轮次 + 轻态状态 */}
        <View className='flex items-center justify-between mb-3'>
          <View className='flex items-center gap-2'>
            <View className='h-[22px] px-2.5 rounded-full bg-court-soft flex items-center justify-center'>
              <Text className='text-[11px] font-bold text-court-ink tabular-nums leading-none'>
                {match.court}号场
              </Text>
            </View>
            <Text className='text-[12px] font-medium text-court-muted tabular-nums'>
              第{match.round}轮
            </Text>
          </View>
          <View className='flex items-center gap-1.5 flex-shrink-0'>
            {isFinished && (
              <PillTag
                size='sm'
                tone={quickEditOpen ? 'brand' : 'muted'}
                active={quickEditOpen}
                onClick={() => {
                  triggerLightHaptic();
                  handleToggleQuickEdit();
                }}
              >
                {quickEditOpen ? '取消改分' : '改分'}
              </PillTag>
            )}
            <View
              className={`h-[24px] px-2.5 rounded-full inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                isFinished
                  ? 'bg-court-soft text-court-muted'
                  : isLive
                  ? 'bg-brand-50 text-brand-600 border border-brand-200/70'
                  : 'bg-amber-50 text-accent-gold'
              }`}
            >
              {isLive && (
                <View className='w-1.5 h-1.5 rounded-full bg-brand-500 live-dot' />
              )}
              <Text className='text-[11px] font-semibold leading-none'>
                {isFinished ? '已完赛' : momentum.isMatchPoint ? '赛点' : isLive ? '激战中' : '待上场'}
              </Text>
            </View>
          </View>
        </View>

        {/* 中央超大比分（A3 机械滚轮 + 可点快速改分） */}
        {showCourtWireframe ? (
          <>
            <View className='flex items-center justify-center py-0.5'>
              <View
                onClick={handleToggleQuickEdit}
                className={`relative flex items-center justify-center gap-2 rounded-[16px] px-5 py-1.5 transition-transform active:scale-95 ${
                  quickEditOpen
                    ? 'bg-brand-50 border border-brand-200/80'
                    : 'bg-court-soft/65'
                }`}
              >
                <RollingDigits
                  value={match.scoreA}
                  className={`text-[36px] font-black tracking-tight leading-none ${
                    aWinning ? 'text-brand-600' : 'text-court-ink'
                  }`}
                />
                <Text className='text-[18px] font-bold text-court-muted/40 select-none leading-none'>:</Text>
                <RollingDigits
                  value={match.scoreB}
                  className={`text-[36px] font-black tracking-tight leading-none ${
                    bWinning ? 'text-brand-600' : 'text-court-ink'
                  }`}
                />
                <View className='ml-0.5 opacity-55 flex items-center justify-center'>
                  <Pencil size={11} color={quickEditOpen ? COLORS.brand[600] : COLORS.court.muted} strokeWidth={2.2} />
                </View>
              </View>
            </View>

            {/* F1 极简双打半场线框 */}
            <MiniCourtIndicator
              teamA={match.teamA}
              teamB={match.teamB}
              serverSide={momentum.serverSide}
              isEvenServe={momentum.isEvenServe}
              serverScore={momentum.serverScore}
              onSelectServer={(side) => {
                triggerLightHaptic();
                onSetServer(match.id, side);
              }}
            />
          </>
        ) : (
          <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-1'>
            <View className='flex flex-col gap-1.5 min-w-0'>
              <PlayerChip player={match.teamA[0]} align='left' />
              <PlayerChip player={match.teamA[1]} align='left' />
            </View>

            <View
              onClick={handleToggleQuickEdit}
              className={`relative flex items-center justify-center gap-1 rounded-[13px] px-2.5 py-1.5 transition-transform active:scale-95 ${
                quickEditOpen
                  ? 'bg-brand-50 border border-brand-200/80'
                  : 'bg-court-soft/70'
              }`}
            >
              <RollingDigits
                value={match.scoreA}
                className={`text-[28px] font-black tracking-tight leading-none ${
                  aWinning
                    ? 'text-brand-600'
                    : bWinning && isFinished
                    ? 'text-court-muted/60'
                    : 'text-court-ink'
                }`}
              />
              <Text className='text-[15px] font-bold text-court-muted/40 select-none leading-none'>:</Text>
              <RollingDigits
                value={match.scoreB}
                className={`text-[28px] font-black tracking-tight leading-none ${
                  bWinning
                    ? 'text-brand-600'
                    : aWinning && isFinished
                    ? 'text-court-muted/60'
                    : 'text-court-ink'
                }`}
              />
              <View className='ml-0.5 opacity-55 flex items-center justify-center'>
                <Pencil size={10} color={quickEditOpen ? COLORS.brand[600] : COLORS.court.muted} strokeWidth={2.2} />
              </View>
            </View>

            <View className='flex flex-col gap-1.5 min-w-0'>
              <PlayerChip player={match.teamB[0]} align='right' />
              <PlayerChip player={match.teamB[1]} align='right' />
            </View>
          </View>
        )}

        {/* B2 双色势头波峰条（仅在进行中且产生得分轨迹后轻量显示） */}
        {!isFinished && momentum.bars.length > 0 && (
          <View className='mt-2.5 pt-2 flex flex-col gap-1.5'>
            <View className='flex items-center justify-between gap-2'>
              <Text className='text-[11px] font-semibold text-brand-600 tabular-nums'>
                {momentum.streakSide === 'A' && momentum.streakCount >= 2
                  ? `连得 ${momentum.streakCount} 分`
                  : '左队势头'}
              </Text>
              <Text className='text-[11px] font-medium text-court-placeholder tabular-nums'>
                近 {momentum.bars.length} 球
              </Text>
              <Text className='text-[11px] font-semibold text-accent-blue tabular-nums'>
                {momentum.streakSide === 'B' && momentum.streakCount >= 2
                  ? `连得 ${momentum.streakCount} 分`
                  : '右队势头'}
              </Text>
            </View>
            <View className='relative h-[34px] rounded-[10px] bg-court-soft/65 px-2.5 flex items-center gap-1.5'>
              <View className='absolute left-2.5 right-2.5 top-1/2 h-[0.5px] bg-court-line pointer-events-none' />
              {momentum.bars.map((bar, idx) => {
                const barH = Math.max(6, Math.round((bar.heightPct / 100) * 14));
                return bar.side === 'A' ? (
                  <View key={idx} className='flex-1 h-full flex flex-col justify-end items-center'>
                    <View
                      className='w-[8px] rounded-t-sm bg-brand-500'
                      style={{ height: `${barH}px`, marginBottom: '17px' }}
                    />
                  </View>
                ) : (
                  <View key={idx} className='flex-1 h-full flex flex-col justify-start items-center'>
                    <View
                      className='w-[8px] rounded-b-sm bg-accent-blue'
                      style={{ height: `${barH}px`, marginTop: '17px' }}
                    />
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* 极速录分 / 安全改分草稿面板（已完赛卡片点击改分无损保留状态，仅提交时原子更新） */}
        {quickEditOpen && (
          <View className='sheet-up mt-3 p-3 rounded-control bg-court-soft flex flex-col gap-2.5'>
            <View className='flex items-center justify-between gap-2'>
              <Text className='text-[12px] font-bold text-court-ink tabular-nums'>
                {isFinished ? '修改比分' : '极速录分'} · 上限 {scoreCap} 分
              </Text>
              <View className='flex items-center gap-1.5'>
                <PillTag
                  size='sm'
                  tone='default'
                  onClick={() => {
                    setDraftA('0');
                    setDraftB('0');
                  }}
                >
                  清零
                </PillTag>
                <PillTag
                  size='sm'
                  tone='default'
                  onClick={() => {
                    setDraftA(draftB);
                    setDraftB(draftA);
                  }}
                >
                  互换左右
                </PillTag>
              </View>
            </View>

            <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2'>
              <View className='h-[44px] rounded-control bg-white border border-black/[0.06] px-2 flex items-center'>
                <Input
                  type='number'
                  confirmType='done'
                  value={draftA}
                  maxlength={2}
                  cursorSpacing={96}
                  placeholderStyle={PLACEHOLDER_STYLE}
                  onInput={(e) => {
                    const clean = e.detail.value.replace(/[^\d]/g, '');
                    if (!clean) {
                      setDraftA('');
                      return '';
                    }
                    const parsed = parseInt(clean, 10) || 0;
                    if (parsed > scoreCap) {
                      const capped = String(scoreCap);
                      setDraftA(capped);
                      toastStore.show({
                        message: `${pointsPerGame}分制单局上限 ${scoreCap} 分`,
                        tone: 'info',
                        durationMs: 1600
                      });
                      return capped;
                    }
                    setDraftA(clean);
                    return clean;
                  }}
                  className='w-full h-full text-center text-[22px] font-black text-court-ink tabular-nums'
                />
              </View>
              <Text className='text-[16px] font-bold text-court-muted'>:</Text>
              <View className='h-[44px] rounded-control bg-white border border-black/[0.06] px-2 flex items-center'>
                <Input
                  type='number'
                  confirmType='done'
                  value={draftB}
                  maxlength={2}
                  cursorSpacing={96}
                  placeholderStyle={PLACEHOLDER_STYLE}
                  onInput={(e) => {
                    const clean = e.detail.value.replace(/[^\d]/g, '');
                    if (!clean) {
                      setDraftB('');
                      return '';
                    }
                    const parsed = parseInt(clean, 10) || 0;
                    if (parsed > scoreCap) {
                      const capped = String(scoreCap);
                      setDraftB(capped);
                      toastStore.show({
                        message: `${pointsPerGame}分制单局上限 ${scoreCap} 分`,
                        tone: 'info',
                        durationMs: 1600
                      });
                      return capped;
                    }
                    setDraftB(clean);
                    return clean;
                  }}
                  className='w-full h-full text-center text-[22px] font-black text-court-ink tabular-nums'
                />
              </View>
            </View>

            <View className='grid grid-cols-4 gap-1.5'>
              {scorePresets.map(([a, b]) => (
                <View
                  key={`${a}-${b}`}
                  onClick={() => {
                    setDraftA(String(a));
                    setDraftB(String(b));
                  }}
                  className='h-[30px] rounded-full bg-white flex items-center justify-center active:scale-95 transition-transform'
                >
                  <Text className='text-[12px] font-bold text-court-ink tabular-nums whitespace-nowrap leading-none'>
                    {a}:{b}
                  </Text>
                </View>
              ))}
            </View>

            <View className='grid grid-cols-2 gap-2 pt-0.5'>
              {isFinished ? (
                <View
                  onClick={() => setQuickEditOpen(false)}
                  className='h-[38px] flex items-center justify-center rounded-full bg-white text-court-ink text-[13px] font-semibold active:opacity-75 whitespace-nowrap'
                >
                  <Text className='leading-none'>取消</Text>
                </View>
              ) : (
                <View
                  onClick={() => handleApplyQuickScore(false)}
                  className='h-[38px] flex items-center justify-center rounded-full bg-white text-court-ink text-[13px] font-semibold active:opacity-75 whitespace-nowrap'
                >
                  <Text className='leading-none'>仅更新比分</Text>
                </View>
              )}
              <View
                onClick={() => handleApplyQuickScore(true)}
                className={`h-[38px] flex items-center justify-center rounded-full text-[13px] font-semibold active:scale-95 transition-transform whitespace-nowrap ${
                  isDraftTied
                    ? 'bg-black/[0.06] text-court-muted'
                    : 'app-btn-primary'
                }`}
              >
                <Text className='leading-none'>确认并完赛</Text>
              </View>
            </View>
          </View>
        )}

        {/* 两段单手防误触录分操作区 */}
        {!isFinished && (
          <View className='mt-3.5 pt-0.5 flex flex-col gap-2.5'>
            {/* 第 1 行：最高频加减分（左队 -1/+1 与 右队 +1/-1） */}
            <View className='flex items-center gap-2.5'>
              <View className='flex-1 flex items-center gap-1.5 min-w-0'>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    onUpdateScore(match.id, -1, 0);
                  }}
                  className='w-[44px] h-[48px] flex-shrink-0 flex items-center justify-center rounded-[14px] bg-court-soft text-court-muted text-[16px] font-bold active:scale-95 transition-transform'
                >
                  <Text className='leading-none'>-1</Text>
                </View>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    if (aAtCap) {
                      toastStore.show({
                        message: `${pointsPerGame}分制当前上限 ${capA} 分`,
                        tone: 'info',
                        durationMs: 1600
                      });
                      return;
                    }
                    onUpdateScore(match.id, 1, 0);
                  }}
                  className={`flex-[2] h-[48px] flex items-center justify-center rounded-[14px] bg-brand-50/90 border border-brand-200 text-brand-700 text-[16px] font-black active:scale-95 transition-transform ${
                    aAtCap ? 'opacity-40' : ''
                  }`}
                >
                  <Text className='leading-none'>+1</Text>
                </View>
              </View>

              <View className='flex-1 flex items-center gap-1.5 min-w-0'>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    if (bAtCap) {
                      toastStore.show({
                        message: `${pointsPerGame}分制当前上限 ${capB} 分`,
                        tone: 'info',
                        durationMs: 1600
                      });
                      return;
                    }
                    onUpdateScore(match.id, 0, 1);
                  }}
                  className={`flex-[2] h-[48px] flex items-center justify-center rounded-[14px] bg-brand-50/90 border border-brand-200 text-brand-700 text-[16px] font-black active:scale-95 transition-transform ${
                    bAtCap ? 'opacity-40' : ''
                  }`}
                >
                  <Text className='leading-none'>+1</Text>
                </View>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    onUpdateScore(match.id, 0, -1);
                  }}
                  className='w-[44px] h-[48px] flex-shrink-0 flex items-center justify-center rounded-[14px] bg-court-soft text-court-muted text-[16px] font-bold active:scale-95 transition-transform'
                >
                  <Text className='leading-none'>-1</Text>
                </View>
              </View>
            </View>

            {/* 第 2 行：绝对单行零折行操作栏（左：换搭档 / 替补 / 速结，右：结束本场） */}
            <View className='flex items-center justify-between gap-2'>
              <View className='flex items-center gap-1.5 flex-nowrap min-w-0'>
                {canSwapPartners && (
                  <PillTag
                    size='sm'
                    tone='blue'
                    active={swapConfirmOpen}
                    className='px-2.5'
                    onClick={() => {
                      triggerLightHaptic();
                      setSubOpen(false);
                      setQuickEditOpen(false);
                      setQuickFinishOpen(false);
                      setSwapConfirmOpen((v) => !v);
                    }}
                  >
                    换搭档
                  </PillTag>
                )}
                {hasPotentialBench && (
                  <PillTag
                    size='sm'
                    tone={subOpen ? 'brand' : 'amber'}
                    active={subOpen}
                    className='px-2.5'
                    onClick={() => {
                      setQuickEditOpen(false);
                      setQuickFinishOpen(false);
                      setSwapConfirmOpen(false);
                      setSubOpen((v) => !v);
                    }}
                  >
                    替补
                  </PillTag>
                )}
                <PillTag
                  size='sm'
                  tone={quickFinishOpen ? 'brand' : 'muted'}
                  active={quickFinishOpen}
                  className='px-2.5'
                  onClick={() => {
                    triggerLightHaptic();
                    setSubOpen(false);
                    setQuickEditOpen(false);
                    setSwapConfirmOpen(false);
                    setQuickFinishOpen((v) => !v);
                  }}
                >
                  速结
                </PillTag>
              </View>

              <View
                onClick={handleFinishClick}
                className={`h-[38px] px-3.5 rounded-full flex items-center justify-center flex-shrink-0 whitespace-nowrap active:scale-95 transition-transform ${
                  isTied
                    ? 'bg-court-soft text-court-muted'
                    : 'bg-brand-50 border border-brand-400 text-brand-700'
                }`}
              >
                <Text className='text-[12px] font-bold leading-none whitespace-nowrap'>结束本场</Text>
              </View>
            </View>

            {swapConfirmOpen && canSwapPartners && (
              <View className='sheet-up mt-0.5 p-3 rounded-control bg-court-soft flex flex-col gap-2.5'>
                <View className='flex flex-col gap-1'>
                  <Text className='block text-[12px] font-bold text-court-ink'>
                    互换本场搭档？
                  </Text>
                  <Text className='block text-[12px] font-semibold text-court-body truncate'>
                    {`${match.teamA[0].name} / ${match.teamB[1].name}  vs  ${match.teamB[0].name} / ${match.teamA[1].name}`}
                  </Text>
                </View>
                <View className='grid grid-cols-2 gap-2'>
                  <View
                    onClick={() => setSwapConfirmOpen(false)}
                    className='h-[36px] rounded-full bg-white flex items-center justify-center active:opacity-75'
                  >
                    <Text className='text-[12px] font-semibold text-court-ink leading-none'>
                      取消
                    </Text>
                  </View>
                  <View
                    onClick={() => {
                      triggerLightHaptic();
                      setSwapConfirmOpen(false);
                      onConfirmSwapPartners(match.id);
                    }}
                    className='h-[36px] rounded-full bg-accent-blue flex items-center justify-center active:scale-95 transition-transform'
                  >
                    <Text className='text-[12px] font-semibold text-white leading-none'>
                      确认互换
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {justSwapped && !swapConfirmOpen && (
              <View className='sheet-up px-3 py-2 rounded-control bg-accent-blueSoft/80 border border-blue-200/70 flex items-center justify-between gap-2'>
                <Text className='text-[12px] font-semibold text-accent-blue truncate min-w-0'>
                  已互换本场搭档
                </Text>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    onUndoSwapPartners(match.id);
                  }}
                  className='h-[28px] px-2.5 rounded-full bg-white border border-blue-200/80 flex items-center justify-center gap-1 flex-shrink-0 tap-pill'
                >
                  <View className='flex-shrink-0 flex items-center justify-center'>
                    <RotateCcw size={11} color={COLORS.accent.blue} strokeWidth={2.2} />
                  </View>
                  <Text className='text-[12px] font-bold text-accent-blue leading-none whitespace-nowrap'>
                    撤销
                  </Text>
                </View>
              </View>
            )}

            {quickFinishOpen && (
              <View className='sheet-up mt-1 px-2.5 py-2 rounded-control bg-court-soft flex items-center justify-between gap-2'>
                <View className='flex items-center gap-1.5 flex-nowrap min-w-0'>
                  <View
                    onClick={() => {
                      triggerLightHaptic();
                      setQuickFinishOpen(false);
                      onQuickFinish(match.id, 'A');
                    }}
                    className='h-[28px] px-2.5 rounded-full bg-white border border-black/[0.06] flex items-center justify-center tap-pill'
                  >
                    <Text className='text-[11px] font-bold text-court-ink tabular-nums whitespace-nowrap leading-none'>
                      左 {pointsPerGame}:{losePts}
                    </Text>
                  </View>
                  <View
                    onClick={() => {
                      triggerLightHaptic();
                      setQuickFinishOpen(false);
                      onQuickFinish(match.id, 'B');
                    }}
                    className='h-[28px] px-2.5 rounded-full bg-white border border-black/[0.06] flex items-center justify-center tap-pill'
                  >
                    <Text className='text-[11px] font-bold text-court-ink tabular-nums whitespace-nowrap leading-none'>
                      右 {losePts}:{pointsPerGame}
                    </Text>
                  </View>
                </View>
                <PillTag
                  size='sm'
                  tone='brand'
                  onClick={() => {
                    triggerLightHaptic();
                    openQuickEdit();
                  }}
                >
                  极速录分
                </PillTag>
              </View>
            )}

            {subOpen && (
              <View className='sheet-up mt-1 p-3 rounded-control bg-court-soft flex flex-col gap-2.5'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[12px] font-extrabold text-court-ink'>现场替补换人</Text>
                  <View className='flex items-center gap-1'>
                    {(['single_match', 'all_unfinished'] as SubstitutionScope[]).map((sc) => (
                      <PillTag
                        key={sc}
                        size='sm'
                        tone={subScope === sc ? 'brand' : 'default'}
                        active={subScope === sc}
                        onClick={() => setSubScope(sc)}
                      >
                        {sc === 'single_match' ? '仅本场' : '全部未完赛'}
                      </PillTag>
                    ))}
                  </View>
                </View>

                <View className='flex flex-col gap-1'>
                  <Text className='block text-[12px] text-court-muted'>离场</Text>
                  <View className='flex flex-wrap gap-1.5'>
                    {onCourtPlayers.map((p) => (
                      <PillTag
                        key={p.id}
                        size='sm'
                        tone={activeOutId === p.id ? 'rose' : 'default'}
                        active={activeOutId === p.id}
                        onClick={() => setSelectedOutId(p.id)}
                      >
                        {p.name}
                      </PillTag>
                    ))}
                  </View>
                </View>

                <View className='flex flex-col gap-1'>
                  <Text className='block text-[12px] text-court-muted'>替补上场</Text>
                  {benchPlayers.length > 0 ? (
                    <View className='flex flex-wrap gap-1.5'>
                      {benchPlayers.map((bp) => (
                        <PillTag
                          key={bp.id}
                          size='sm'
                          tone='brand'
                          onClick={() => {
                            if (!activeOutId) return;
                            onSubstitute(activeOutId, bp.id, subScope, match.id);
                            setSubOpen(false);
                            setSelectedOutId('');
                          }}
                        >
                          + {bp.name}
                        </PillTag>
                      ))}
                    </View>
                  ) : (
                    <Text className='text-[12px] text-court-muted'>当前阵营暂无可用替补</Text>
                  )}
                </View>
              </View>
            )}
          </View>
        )}
      </SurfaceCard>
    </CustomWrapper>
  );
});

interface MatchScoreSnapshot {
  status: DoublesMatch['status'];
  scoreA: number;
  scoreB: number;
  rallyHistory?: Array<'A' | 'B'>;
  lastServer?: 'A' | 'B';
}

export default function MatchPage() {
  const router = useRouter();
  const tournament = useActiveTournament();
  const initialTab = router.params?.tab === 'standings' ? 'standings' : 'schedule';
  const [tab, setTab] = useState<'schedule' | 'standings'>(initialTab);
  const [roundFilter, setRoundFilter] = useState<'all' | 'pending' | number>('all');
  const [courtFilter, setCourtFilter] = useState<'all' | number>('all');
  const [finishing, setFinishing] = useState(false);
  const [lastSwappedMatchId, setLastSwappedMatchId] = useState<string | null>(null);
  const [routeLoadState, setRouteLoadState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [routeLoadError, setRouteLoadError] = useState('');

  const submittingMatchIdsRef = useRef<Set<string>>(new Set());
  const failedSyncMatchIdsRef = useRef<Set<string>>(new Set());
  const unsyncedScoreMatchIdsRef = useRef<Set<string>>(new Set());
  const hasUnsyncedScoreChangesRef = useRef(false);
  const finishingRef = useRef(false);
  const initialLoadedRef = useRef(false);
  const routeFetchSeqRef = useRef(0);

  const h5 = isH5Preview();
  const isCloudTournament = Boolean(tournament.cloudId);
  const navTop = useMemo(() => getSafeWindowMetrics().totalTopHeight, []);
  const routeTargetId = useMemo(
    () => extractShareTournamentId(router.params as Record<string, unknown>),
    [router.params]
  );

  const needsRouteHydration =
    !h5 &&
    Boolean(routeTargetId) &&
    tournament.id !== routeTargetId &&
    tournament.cloudId !== routeTargetId;

  useEffect(() => {
    if (router.params?.tab === 'standings') {
      setTab('standings');
    }
  }, [router.params?.tab]);

  const loadRouteTournament = useCallback(async (targetId: string) => {
    const cleanId = String(targetId || '').trim();
    if (!cleanId) return;
    const seq = ++routeFetchSeqRef.current;
    setRouteLoadState('loading');
    setRouteLoadError('');
    try {
      const detail = await fetchTournamentDetail(cleanId);
      if (seq !== routeFetchSeqRef.current) return;
      if (detail) {
        tournamentStore.hydrateFromCloudDoc(detail);
        unsyncedScoreMatchIdsRef.current.clear();
        hasUnsyncedScoreChangesRef.current = false;
        setRouteLoadState('idle');
      } else {
        setRouteLoadState('error');
        setRouteLoadError('未能加载该球局，请检查网络或稍后重试');
      }
    } catch {
      if (seq !== routeFetchSeqRef.current) return;
      setRouteLoadState('error');
      setRouteLoadError('网络连接异常，请稍后重试');
    }
  }, []);

  useEffect(() => {
    if (needsRouteHydration && routeTargetId) {
      void loadRouteTournament(routeTargetId);
      return;
    }
    setRouteLoadState('idle');
    setRouteLoadError('');
  }, [needsRouteHydration, routeTargetId, loadRouteTournament]);

  useDidShow(() => {
    if (!initialLoadedRef.current) {
      initialLoadedRef.current = true;
      return;
    }
    if (
      h5 ||
      finishingRef.current ||
      submittingMatchIdsRef.current.size > 0 ||
      failedSyncMatchIdsRef.current.size > 0 ||
      hasUnsyncedScoreChangesRef.current
    ) {
      return;
    }
    const snap = tournamentStore.getState();
    const expectedTournamentId = snap.id;
    const cloudId = snap.cloudId || routeTargetId;
    if (!cloudId) return;
    void fetchTournamentDetail(cloudId).then((detail) => {
      if (
        !detail ||
        finishingRef.current ||
        submittingMatchIdsRef.current.size > 0 ||
        failedSyncMatchIdsRef.current.size > 0 ||
        hasUnsyncedScoreChangesRef.current
      ) {
        return;
      }
      if (expectedTournamentId && tournamentStore.getState().id !== expectedTournamentId) {
        return;
      }
      tournamentStore.hydrateFromCloudDoc(detail);
    });
  });

  useDidHide(() => {
    tournamentStore.flushPersist();
  });

  useUnload(() => {
    tournamentStore.flushPersist();
  });

  useEffect(() => {
    return () => {
      tournamentStore.flushPersist();
    };
  }, []);

  useEffect(() => {
    setRoundFilter('all');
    setCourtFilter('all');
    setLastSwappedMatchId(null);
    failedSyncMatchIdsRef.current.clear();
    unsyncedScoreMatchIdsRef.current.clear();
    hasUnsyncedScoreChangesRef.current = false;
  }, [tournament.id]);

  const roundNumbers = useMemo(() => {
    const set = new Set<number>();
    tournament.matches.forEach((m) => set.add(m.round));
    return Array.from(set).sort((a, b) => a - b);
  }, [tournament.matches]);

  const courtNumbers = useMemo(() => {
    const set = new Set<number>();
    tournament.matches.forEach((m) => set.add(m.court));
    return Array.from(set).sort((a, b) => a - b);
  }, [tournament.matches]);

  const showCourtFilter = tournament.courtCount > 1 && courtNumbers.length > 1;

  const visibleMatches = useMemo(() => {
    return tournament.matches.filter((m) => {
      if (roundFilter === 'pending' && m.status === 'finished') return false;
      if (typeof roundFilter === 'number' && m.round !== roundFilter) return false;
      if (typeof courtFilter === 'number' && m.court !== courtFilter) return false;
      return true;
    });
  }, [tournament.matches, roundFilter, courtFilter]);

  const activeBenchRound = useMemo(() => {
    if (typeof roundFilter === 'number') return roundFilter;
    const firstActive = tournament.matches.find((m) => m.status !== 'finished');
    return firstActive ? firstActive.round : null;
  }, [roundFilter, tournament.matches]);

  const roundBenchPlayers = useMemo(() => {
    if (activeBenchRound === null) return [];
    return getRoundBenchPlayers(tournament.players, tournament.matches, activeBenchRound);
  }, [activeBenchRound, tournament.players, tournament.matches]);

  const finishedCount = useMemo(
    () => tournament.matches.filter((m) => m.status === 'finished').length,
    [tournament.matches]
  );

  const standings = useMemo(
    () => (tab === 'standings' ? computeStandings(tournament.players, tournament.matches) : []),
    [tab, tournament.players, tournament.matches]
  );

  const fairness = useMemo(
    () => (tab === 'standings' ? analyzeScheduleFairness(tournament.players, tournament.matches) : null),
    [tab, tournament.players, tournament.matches]
  );

  const squadTotals = useMemo(
    () => (tournament.mode === 'squad_doubles' ? computeSquadTotals(tournament.matches) : null),
    [tournament.mode, tournament.matches]
  );

  const hasStandingsRecord =
    tab === 'standings' &&
    finishedCount > 0 &&
    standings.some((row) => row.wins > 0 || row.losses > 0);

  const podiumRows = useMemo(() => {
    if (tab !== 'standings' || !hasStandingsRecord || standings.length === 0) return [];
    if (standings.length >= 3) {
      return [
        { row: standings[1], rank: 2 as const },
        { row: standings[0], rank: 1 as const },
        { row: standings[2], rank: 3 as const }
      ];
    }
    return standings.map((row, idx) => ({ row, rank: (idx + 1) as 1 | 2 | 3 }));
  }, [tab, hasStandingsRecord, standings]);

  const rollbackMatchScoreIfNeeded = useCallback(
    (
      expectedTournamentId: string,
      matchId: string,
      prevSnapshot: MatchScoreSnapshot,
      prevTournamentStatus: 'draft' | 'running' | 'finished',
      errorMessage?: string
    ) => {
      if (tournamentStore.getState().id !== expectedTournamentId) return;
      const latestSnap = tournamentStore.getState();
      const restoredMatches = latestSnap.matches.map((m) =>
        m.id === matchId
          ? {
              ...m,
              scoreA: prevSnapshot.scoreA,
              scoreB: prevSnapshot.scoreB,
              status: prevSnapshot.status,
              rallyHistory: prevSnapshot.rallyHistory,
              lastServer: prevSnapshot.lastServer
            }
          : m
      );
      const allDone =
        restoredMatches.length > 0 &&
        restoredMatches.every((m) => m.status === 'finished');
      const restoredStatus =
        prevTournamentStatus === 'finished'
          ? 'finished'
          : allDone
          ? 'finished'
          : 'running';

      tournamentStore.hydrateFromCloudDoc({
        ...latestSnap,
        status: restoredStatus,
        matches: restoredMatches,
        updatedAt: Date.now()
      });

      failedSyncMatchIdsRef.current.delete(matchId);
      unsyncedScoreMatchIdsRef.current.delete(matchId);
      hasUnsyncedScoreChangesRef.current = unsyncedScoreMatchIdsRef.current.size > 0;
      if (failedSyncMatchIdsRef.current.size === 0) {
        tournamentStore.setSyncState('synced', '已同步云端');
      } else {
        tournamentStore.setSyncState('error', '仍有比分待重试');
      }
      Taro.showToast({
        title: errorMessage || '云端提交失败，已还原本地比分',
        icon: 'none'
      });
    },
    []
  );

  const syncMatchScoreToCloud = useCallback(
    async (matchId: string, options?: { silentErrorToast?: boolean }) => {
      const snap = tournamentStore.getState();
      const expectedTournamentId = snap.id;
      const submitKey = `${expectedTournamentId}::${matchId}`;
      if (submittingMatchIdsRef.current.has(submitKey)) return null;

      const target = snap.matches.find((m) => m.id === matchId);
      if (!snap.cloudId || !target) return null;
      if (target.status !== 'finished' || target.scoreA === target.scoreB) return null;

      const roundIndex =
        typeof target.cloudRoundIndex === 'number'
          ? target.cloudRoundIndex
          : Math.max(0, target.round - 1);
      const matchIndex =
        typeof target.cloudMatchIndex === 'number'
          ? target.cloudMatchIndex
          : Math.max(0, target.court - 1);

      submittingMatchIdsRef.current.add(submitKey);
      tournamentStore.setSyncState('syncing', '同步比分...');
      try {
        const res = await cloudSubmitScore({
          tournamentId: snap.cloudId,
          roundIndex,
          matchIndex,
          scoreA: target.scoreA,
          scoreB: target.scoreB
        });
        // 切局后直接丢弃过期异步回调，绝不污染新局状态
        if (tournamentStore.getState().id !== expectedTournamentId) {
          return null;
        }
        if (res.offlineFallback) {
          failedSyncMatchIdsRef.current.delete(matchId);
          unsyncedScoreMatchIdsRef.current.delete(matchId);
          hasUnsyncedScoreChangesRef.current = unsyncedScoreMatchIdsRef.current.size > 0;
          tournamentStore.setSyncState('local', 'H5 本地预览');
        } else if (res.ok) {
          failedSyncMatchIdsRef.current.delete(matchId);
          unsyncedScoreMatchIdsRef.current.delete(matchId);
          hasUnsyncedScoreChangesRef.current = unsyncedScoreMatchIdsRef.current.size > 0;
          tournamentStore.setSyncState(
            failedSyncMatchIdsRef.current.size > 0 ? 'error' : 'synced',
            failedSyncMatchIdsRef.current.size > 0 ? '仍有比分待重试' : '比分已同步'
          );
        } else {
          failedSyncMatchIdsRef.current.add(matchId);
          const errMsg = res.error || '比分同步失败，请稍后重试';
          tournamentStore.setSyncState('error', '同步异常·点此重试');
          if (!options?.silentErrorToast) {
            Taro.showToast({ title: errMsg, icon: 'none' });
          }
        }
        return res;
      } finally {
        submittingMatchIdsRef.current.delete(submitKey);
      }
    },
    []
  );

  const handleRetrySync = useCallback(async () => {
    const snap = tournamentStore.getState();
    const expectedTournamentId = snap.id;
    if (h5 || !snap.cloudId) return;
    const failedIds = Array.from(failedSyncMatchIdsRef.current);
    if (failedIds.length > 0) {
      for (const id of failedIds) {
        if (tournamentStore.getState().id !== expectedTournamentId) return;
        await syncMatchScoreToCloud(id);
      }
      return;
    }
    tournamentStore.setSyncState('syncing', '拉取最新赛况...');
    const detail = await fetchTournamentDetail(snap.cloudId);
    if (tournamentStore.getState().id !== expectedTournamentId) return;
    if (detail) {
      tournamentStore.hydrateFromCloudDoc(detail);
      unsyncedScoreMatchIdsRef.current.clear();
      hasUnsyncedScoreChangesRef.current = false;
      tournamentStore.setSyncState('synced', '已同步云端');
      Taro.showToast({ title: '已刷新最新比分', icon: 'none' });
    } else {
      tournamentStore.setSyncState('error', '刷新失败·点此重试');
      Taro.showToast({ title: '网络异常，请稍后重试', icon: 'none' });
    }
  }, [h5, syncMatchScoreToCloud]);

  const handleUpdateScore = useCallback((id: string, dA: number, dB: number) => {
    unsyncedScoreMatchIdsRef.current.add(id);
    hasUnsyncedScoreChangesRef.current = true;
    setLastSwappedMatchId((prev) => (prev && prev !== id ? null : prev));
    tournamentStore.updateMatchScore(id, dA, dB);
  }, []);

  const handleSetServer = useCallback((id: string, side: 'A' | 'B') => {
    tournamentStore.setMatchServer(id, side);
  }, []);

  const handleSetExactScore = useCallback(
    (id: string, targetA: number, targetB: number, finish: boolean) => {
      const snap = tournamentStore.getState();
      const expectedTournamentId = snap.id;
      const submitKey = `${expectedTournamentId}::${id}`;
      if (finish && submittingMatchIdsRef.current.has(submitKey)) return;
      const current = snap.matches.find((item) => item.id === id);
      if (!current) return;

      const prevTournamentStatus = snap.status;
      const prevSnapshot: MatchScoreSnapshot = {
        scoreA: current.scoreA,
        scoreB: current.scoreB,
        status: current.status,
        rallyHistory: current.rallyHistory ? [...current.rallyHistory] : undefined,
        lastServer: current.lastServer
      };

      const deltaA = targetA - current.scoreA;
      const deltaB = targetB - current.scoreB;
      if (deltaA !== 0 || deltaB !== 0) {
        unsyncedScoreMatchIdsRef.current.add(id);
        hasUnsyncedScoreChangesRef.current = true;
        tournamentStore.updateMatchScore(id, deltaA, deltaB);
      }
      if (finish) {
        setLastSwappedMatchId((prev) => (prev === id ? null : prev));
        const updated = tournamentStore.getState().matches.find((item) => item.id === id);
        if (updated && updated.status !== 'finished') {
          tournamentStore.toggleMatchFinished(id);
        }
        void syncMatchScoreToCloud(id, { silentErrorToast: true }).then((res) => {
          if (res && !res.ok && !res.offlineFallback) {
            rollbackMatchScoreIfNeeded(
              expectedTournamentId,
              id,
              prevSnapshot,
              prevTournamentStatus,
              res.error
            );
          }
        });
      } else {
        setLastSwappedMatchId((prev) => (prev && prev !== id ? null : prev));
      }
    },
    [syncMatchScoreToCloud, rollbackMatchScoreIfNeeded]
  );

  const handleQuickFinish = useCallback(
    (id: string, winner: 'A' | 'B') => {
      const snap = tournamentStore.getState();
      const expectedTournamentId = snap.id;
      const submitKey = `${expectedTournamentId}::${id}`;
      if (submittingMatchIdsRef.current.has(submitKey)) return;
      const current = snap.matches.find((item) => item.id === id);
      if (!current || current.status === 'finished') return;

      const prevTournamentStatus = snap.status;
      const prevSnapshot: MatchScoreSnapshot = {
        scoreA: current.scoreA,
        scoreB: current.scoreB,
        status: current.status,
        rallyHistory: current.rallyHistory ? [...current.rallyHistory] : undefined,
        lastServer: current.lastServer
      };

      setLastSwappedMatchId((prev) => (prev === id ? null : prev));
      tournamentStore.quickFinishMatch(id, winner);
      if (!snap.cloudId) {
        toastStore.show({
          message: `已速结（${winner === 'A' ? '左队胜' : '右队胜'}）`,
          tone: 'success',
          undoLabel: '撤回',
          onUndo: () => {
            if (tournamentStore.getState().id === expectedTournamentId) {
              tournamentStore.restoreMatchSnapshot(id, prevSnapshot);
              toastStore.show({ message: '已还原该局', tone: 'info', durationMs: 1800 });
            }
          }
        });
      }
      void syncMatchScoreToCloud(id, { silentErrorToast: true }).then((res) => {
        if (res && !res.ok && !res.offlineFallback) {
          rollbackMatchScoreIfNeeded(
            expectedTournamentId,
            id,
            prevSnapshot,
            prevTournamentStatus,
            res.error
          );
        }
      });
    },
    [syncMatchScoreToCloud, rollbackMatchScoreIfNeeded]
  );

  const handleFinishMatch = useCallback(
    (id: string) => {
      const snap = tournamentStore.getState();
      const expectedTournamentId = snap.id;
      const submitKey = `${expectedTournamentId}::${id}`;
      if (submittingMatchIdsRef.current.has(submitKey)) return;
      const current = snap.matches.find((item) => item.id === id);
      if (!current || current.status === 'finished') return;
      if (current.scoreA === current.scoreB) {
        Taro.showToast({ title: '羽毛球不能平局完赛，请先分出胜负', icon: 'none' });
        return;
      }

      const prevTournamentStatus = snap.status;
      const prevSnapshot: MatchScoreSnapshot = {
        scoreA: current.scoreA,
        scoreB: current.scoreB,
        status: current.status,
        rallyHistory: current.rallyHistory ? [...current.rallyHistory] : undefined,
        lastServer: current.lastServer
      };

      setLastSwappedMatchId((prev) => (prev === id ? null : prev));
      tournamentStore.toggleMatchFinished(id);
      if (!snap.cloudId) {
        toastStore.show({
          message: '已结束本场',
          tone: 'success',
          undoLabel: '撤回',
          onUndo: () => {
            if (tournamentStore.getState().id === expectedTournamentId) {
              tournamentStore.restoreMatchSnapshot(id, prevSnapshot);
            }
          }
        });
      }
      void syncMatchScoreToCloud(id, { silentErrorToast: true }).then((res) => {
        if (res && !res.ok && !res.offlineFallback) {
          rollbackMatchScoreIfNeeded(
            expectedTournamentId,
            id,
            prevSnapshot,
            prevTournamentStatus,
            res.error
          );
        }
      });
    },
    [syncMatchScoreToCloud, rollbackMatchScoreIfNeeded]
  );

  const handleConfirmSwapPartners = useCallback((id: string) => {
    if (tournamentStore.getState().cloudId) {
      Taro.showToast({ title: '云端赛事暂不支持赛中改阵，仅本地草稿可用', icon: 'none' });
      return;
    }
    if (tournamentStore.swapMatchPartners(id)) {
      setLastSwappedMatchId(id);
      toastStore.show({
        message: '已互换本场搭档',
        tone: 'info',
        undoLabel: '撤回',
        onUndo: () => {
          if (tournamentStore.swapMatchPartners(id)) {
            setLastSwappedMatchId(null);
            toastStore.show({ message: '已还原原搭档', tone: 'info', durationMs: 1800 });
          }
        }
      });
    }
  }, []);

  const handleUndoSwapPartners = useCallback((id: string) => {
    if (tournamentStore.getState().cloudId) return;
    if (tournamentStore.swapMatchPartners(id)) {
      setLastSwappedMatchId(null);
      toastStore.show({ message: '已还原原搭档', tone: 'info', durationMs: 1800 });
    }
  }, []);

  const handleSubstitute = useCallback(
    (oldId: string, newId: string, scope: SubstitutionScope, matchId: string) => {
      if (tournamentStore.getState().cloudId) {
        Taro.showToast({ title: '云端赛事暂不支持赛中改阵，仅本地草稿可用', icon: 'none' });
        return;
      }
      setLastSwappedMatchId(null);
      const res = tournamentStore.substitutePlayer(oldId, newId, scope, matchId);
      if (res.updatedCount > 0) {
        const skipTip =
          res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 局同场冲突）` : '';
        Taro.showToast({
          title: `已替补更新 ${res.updatedCount} 局${skipTip}`,
          icon: 'none'
        });
      } else if (res.skippedCount > 0) {
        Taro.showToast({
          title: '无法替补：所选球友在目标场次已上场或阵营不符',
          icon: 'none'
        });
      }
    },
    []
  );

  const handleAddExtraRound = useCallback(() => {
    const snap = tournamentStore.getState();
    if (snap.status === 'finished') return;
    if (Boolean(snap.cloudId)) {
      Taro.showToast({
        title: '云端赛事暂不支持赛中改阵，仅本地草稿可用',
        icon: 'none'
      });
      return;
    }
    const res = tournamentStore.addExtraRound();
    if (res.ok) {
      setRoundFilter('all');
      setCourtFilter('all');
      setLastSwappedMatchId(null);
      toastStore.show({ message: `已追加 ${res.added} 局新对局`, tone: 'success' });
    } else {
      toastStore.show({ message: res.error || '无法加赛', tone: 'error' });
    }
  }, []);

  const handleCopyReport = () => {
    const text = buildShareReportText(
      tournament,
      standings.length > 0 ? standings : undefined
    );
    copyTextWithToast(text, '战报已复制，可直接发群', 'success');
  };

  const handleFinishTournament = async () => {
    if (finishingRef.current || finishing) return;
    // 在弹窗前立即置位并发锁，彻底杜绝连点叠弹确认框与并发归档
    finishingRef.current = true;
    let loadingShown = false;
    try {
      const snap = tournamentStore.getState();
      const expectedTournamentId = snap.id;
      const total = snap.matches.length;
      const done = snap.matches.filter((m) => m.status === 'finished').length;
      const allFinished = total > 0 && done === total;

      // 云端局全部场次已完赛且无待重试失败场次时，最后一场 submitScore 已自动在云端完赛
      if (
        allFinished &&
        Boolean(snap.cloudId) &&
        failedSyncMatchIdsRef.current.size === 0 &&
        snap.syncStatus !== 'error'
      ) {
        tournamentStore.finishTournamentNow();
        tournamentStore.setSyncState('synced', '云端已归档');
        Taro.showToast({ title: '已归档至历史战绩', icon: 'success' });
        setTab('standings');
        Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
        return;
      }

      if (!allFinished) {
        const pending = Math.max(0, total - done);
        const confirmed = await confirmModal({
          title: '确认提前归档',
          content: `还有 ${pending} 局未完赛，确认提前结束并归档本场赛事？`,
          confirmText: '确认归档'
        });
        if (!confirmed) return;
      }

      if (tournamentStore.getState().id !== expectedTournamentId) return;

      if (!h5 && snap.cloudId) {
        setFinishing(true);
        tournamentStore.setSyncState('syncing', '同步归档中...');
        Taro.showLoading({ title: '归档中...', mask: true });
        loadingShown = true;
        const res = await cloudFinishTournament({ tournamentId: snap.cloudId });
        if (tournamentStore.getState().id !== expectedTournamentId) return;
        if (res.ok) {
          tournamentStore.finishTournamentNow();
          tournamentStore.setSyncState('synced', '云端已归档');
          Taro.showToast({ title: '已归档至历史战绩', icon: 'success' });
          setTab('standings');
          Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
        } else {
          tournamentStore.setSyncState('error', '归档失败·点此重试');
          Taro.showToast({ title: res.error || '云端归档失败，请稍后重试', icon: 'none' });
        }
        return;
      }

      tournamentStore.finishTournamentNow();
      Taro.showToast({ title: '已归档至历史战绩', icon: 'success' });
      setTab('standings');
      Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
    } finally {
      if (loadingShown) {
        Taro.hideLoading();
      }
      finishingRef.current = false;
      setFinishing(false);
    }
  };

  useShareAppMessage(() => {
    const payload = buildTournamentSharePayload({
      cloudId: tournament.cloudId,
      title: tournament.name,
      status: tournament.status,
      playerCount: tournament.players.length
    });
    return {
      title: payload.title,
      path: payload.path
    };
  });

  useShareTimeline(() => {
    const payload = buildTournamentSharePayload({
      cloudId: tournament.cloudId,
      title: tournament.name,
      status: tournament.status,
      playerCount: tournament.players.length
    });
    return {
      title: payload.title,
      query: payload.timelineQuery
    };
  });

  const isFiltered = roundFilter !== 'all' || courtFilter !== 'all';

  if (needsRouteHydration) {
    return (
      <View className='min-h-screen bg-court-bg pb-[96px]'>
        <SafeNavBar title='赛程与录分' showBack />
        <View className='px-5 pt-4 flex flex-col gap-3.5'>
          {routeLoadState === 'error' ? (
            <SurfaceCard variant='hero' className='px-5 py-8 flex flex-col items-center gap-4 text-center'>
              <View className='w-12 h-12 rounded-full bg-rose-50 flex items-center justify-center'>
                <SlidersHorizontal size={20} color={COLORS.accent.rose} strokeWidth={2} />
              </View>
              <View className='flex flex-col gap-1'>
                <Text className='block text-[16px] font-bold text-court-ink'>加载球局失败</Text>
                <Text className='block text-[13px] text-court-muted'>
                  {routeLoadError || '请检查网络连接后重试'}
                </Text>
              </View>
              <View className='w-full flex items-center gap-2.5 pt-1'>
                <AppButton
                  variant='ghost'
                  size='md'
                  className='flex-1'
                  onClick={() => Taro.reLaunch({ url: '/pages/home/index' })}
                >
                  回首页
                </AppButton>
                <AppButton
                  variant='primary'
                  size='md'
                  primaryCta
                  className='flex-1'
                  onClick={() => {
                    if (routeTargetId) {
                      void loadRouteTournament(routeTargetId);
                    }
                  }}
                >
                  重新加载
                </AppButton>
              </View>
            </SurfaceCard>
          ) : (
            <>
              <SkeletonCard variant='hero' />
              <SkeletonCard variant='list' />
              <SkeletonCard variant='list' />
            </>
          )}
        </View>
      </View>
    );
  }

  return (
    <View className='min-h-screen bg-court-bg pb-[124px]'>
      <SafeNavBar title='赛程与录分' showBack />

      <View
        style={{ top: `${navTop}px` }}
        className='sticky z-30 ios-glass-subbar px-5 pt-2 pb-2.5 flex flex-col gap-2.5'
      >
        <View className='flex items-center justify-between px-0.5 gap-2'>
          <Text className='text-[12px] font-semibold text-court-muted truncate tabular-nums'>
            {tournament.modeLabel} · {tournament.courtCount}片场地 · {finishedCount}/{tournament.matches.length}局 · {tournament.pointsPerGame}分制
          </Text>
          <View
            onClick={tournament.syncStatus === 'error' ? handleRetrySync : undefined}
            className={tournament.syncStatus === 'error' ? 'active:opacity-75' : ''}
          >
            <SyncStatusBadge status={tournament.syncStatus} message={tournament.syncMessage} />
          </View>
        </View>

        <SegmentTabs
          value={tab}
          onChange={(nextTab) => {
            setTab(nextTab);
            Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
          }}
          options={[
            { key: 'schedule', label: `现场赛程 (${tournament.matches.length})` },
            { key: 'standings', label: '实时战绩榜' }
          ]}
        />
      </View>

      <View className='px-5 pt-3.5 flex flex-col gap-3.5'>
        {squadTotals && (
          <SurfaceCard className='p-3.5 flex items-center justify-between'>
            <View className='text-left'>
              <Text className='block text-[12px] font-bold text-accent-rose'>红队</Text>
              <Text className='block text-[22px] font-black text-court-ink tabular-nums'>
                {squadTotals.winsA} 胜
              </Text>
              <Text className='block text-[12px] text-court-muted tabular-nums'>
                总得分 {squadTotals.pointsA}
              </Text>
            </View>
            <PillTag size='sm' tone='muted'>红蓝对抗</PillTag>
            <View className='text-right'>
              <Text className='block text-[12px] font-bold text-accent-blue'>蓝队</Text>
              <Text className='block text-[22px] font-black text-court-ink tabular-nums'>
                {squadTotals.winsB} 胜
              </Text>
              <Text className='block text-[12px] text-court-muted tabular-nums'>
                总得分 {squadTotals.pointsB}
              </Text>
            </View>
          </SurfaceCard>
        )}

        {tab === 'schedule' ? (
          <View className='flex flex-col gap-3.5'>
            {tournament.status !== 'finished' &&
              tournament.matches.length > 0 &&
              finishedCount === tournament.matches.length && (
                <SurfaceCard variant='hero' className='p-3.5 flex items-center justify-between gap-2.5 sheet-up'>
                  <View className='min-w-0 flex-1'>
                    <Text className='block text-[13px] font-extrabold text-brand-700 tabular-nums'>
                      全部 {tournament.matches.length} 局已完赛
                    </Text>
                  </View>
                  <PillTag active tone='brand' size='md' onClick={handleFinishTournament}>
                    归档看榜
                  </PillTag>
                </SurfaceCard>
              )}

            {tournament.status === 'finished' && (
              <SurfaceCard variant='hero' className='p-3.5 flex items-center justify-between gap-2 reveal reveal-1'>
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[13px] font-extrabold text-brand-700'>
                    本场已归档至历史战绩
                  </Text>
                </View>
                <PillTag
                  size='md'
                  tone='brand'
                  onClick={() =>
                    Taro.navigateTo({
                      url: `/pages/history-detail/index?id=${encodeURIComponent(tournament.id)}`
                    })
                  }
                >
                  看档案
                </PillTag>
              </SurfaceCard>
            )}

            {tournament.matches.length > 0 && (
              <View className='flex flex-col gap-2'>
                <ScrollView
                  scrollX
                  enableFlex
                  enhanced
                  showScrollbar={false}
                  className='w-full whitespace-nowrap no-scrollbar scroll-fade-right'
                >
                  <View className='inline-flex items-center gap-1.5 pr-8 pb-0.5 flex-shrink-0 w-max'>
                    <PillTag
                      size='sm'
                      active={roundFilter === 'all'}
                      onClick={() => {
                        setRoundFilter('all');
                        setLastSwappedMatchId(null);
                      }}
                    >
                      全部 ({tournament.matches.length})
                    </PillTag>
                    <PillTag
                      size='sm'
                      active={roundFilter === 'pending'}
                      onClick={() => {
                        setRoundFilter('pending');
                        setLastSwappedMatchId(null);
                      }}
                    >
                      待录分 ({tournament.matches.length - finishedCount})
                    </PillTag>
                    {roundNumbers.map((r) => (
                      <PillTag
                        key={r}
                        size='sm'
                        active={roundFilter === r}
                        onClick={() => {
                          setRoundFilter(r);
                          setLastSwappedMatchId(null);
                        }}
                      >
                        第{r}轮
                      </PillTag>
                    ))}
                  </View>
                </ScrollView>

                {showCourtFilter && (
                  <ScrollView
                    scrollX
                    enableFlex
                    enhanced
                    showScrollbar={false}
                    className='w-full whitespace-nowrap no-scrollbar scroll-fade-right'
                  >
                    <View className='inline-flex items-center gap-1.5 pr-8 pb-0.5 flex-shrink-0 w-max'>
                      <PillTag
                        size='sm'
                        tone='brand'
                        active={courtFilter === 'all'}
                        onClick={() => {
                          setCourtFilter('all');
                          setLastSwappedMatchId(null);
                        }}
                      >
                        全部场地
                      </PillTag>
                      {courtNumbers.map((c) => (
                        <PillTag
                          key={c}
                          size='sm'
                          tone='brand'
                          active={courtFilter === c}
                          onClick={() => {
                            setCourtFilter(courtFilter === c ? 'all' : c);
                            setLastSwappedMatchId(null);
                          }}
                        >
                          {c}号场
                        </PillTag>
                      ))}
                    </View>
                  </ScrollView>
                )}
              </View>
            )}

            {/* 本轮轮空提示条 */}
            {roundBenchPlayers.length > 0 && activeBenchRound !== null && (
              <View className='px-3.5 py-2 rounded-full bg-white/85 border border-court-line/70 flex items-center gap-2'>
                <View className='flex-shrink-0 flex items-center'>
                  <Users size={13} color={COLORS.court.muted} strokeWidth={2} />
                </View>
                <Text className='text-[12px] font-semibold text-court-body truncate min-w-0 flex-1'>
                  {typeof roundFilter === 'number' ? `第${activeBenchRound}轮轮空` : '本轮轮空'}：
                  {roundBenchPlayers.map((p) => p.name).join('、')}
                </Text>
              </View>
            )}

            {visibleMatches.length === 0 ? (
              <SurfaceCard className='px-5 py-8 flex flex-col items-center justify-center gap-3 text-center'>
                <View className='w-11 h-11 rounded-full bg-court-soft flex items-center justify-center'>
                  {roundFilter === 'pending' && courtFilter === 'all' ? (
                    <CircleCheck size={20} color={COLORS.brand[500]} strokeWidth={2} />
                  ) : (
                    <SlidersHorizontal size={18} color={COLORS.court.muted} strokeWidth={2} />
                  )}
                </View>
                <Text className='block text-[14px] font-bold text-court-ink'>
                  {!isFiltered
                    ? '暂无赛程对局'
                    : roundFilter === 'pending' && courtFilter === 'all'
                    ? '当前全部对局均已完赛'
                    : '当前筛选下暂无对局'}
                </Text>
                {isFiltered && (
                  <PillTag
                    active
                    tone='brand'
                    size='md'
                    onClick={() => {
                      setRoundFilter('all');
                      setCourtFilter('all');
                    }}
                  >
                    显示全部对局
                  </PillTag>
                )}
              </SurfaceCard>
            ) : (
              visibleMatches.map((m) => (
                <MatchScoreCard
                  key={`${tournament.id}_${m.id}`}
                  tournamentId={tournament.id}
                  match={m}
                  mode={tournament.mode}
                  allPlayers={tournament.players}
                  pointsPerGame={tournament.pointsPerGame}
                  isCloudTournament={isCloudTournament}
                  justSwapped={lastSwappedMatchId === m.id}
                  onUpdateScore={handleUpdateScore}
                  onSetExactScore={handleSetExactScore}
                  onQuickFinish={handleQuickFinish}
                  onFinishMatch={handleFinishMatch}
                  onSetServer={handleSetServer}
                  onConfirmSwapPartners={handleConfirmSwapPartners}
                  onUndoSwapPartners={handleUndoSwapPartners}
                  onSubstitute={handleSubstitute}
                />
              ))
            )}

            <View className='flex items-center gap-2.5 pt-1'>
              {tournament.status === 'finished' ? (
                <>
                  <AppButton
                    variant='secondary'
                    size='md'
                    className='flex-1'
                    onClick={() =>
                      Taro.navigateTo({
                        url: `/pages/history-detail/index?id=${encodeURIComponent(tournament.id)}`
                      })
                    }
                  >
                    查看完整复盘
                  </AppButton>
                  <AppButton
                    variant='ghost'
                    size='md'
                    className='w-[116px]'
                    onClick={() => {
                      setTab('standings');
                      Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
                    }}
                  >
                    看战绩榜
                  </AppButton>
                </>
              ) : (
                <>
                  <AppButton
                    variant='secondary'
                    size='md'
                    className='flex-1'
                    onClick={handleAddExtraRound}
                  >
                    + 加赛一轮
                  </AppButton>
                  <AppButton
                    variant='secondary'
                    size='md'
                    loading={finishing}
                    className='w-[116px]'
                    onClick={handleFinishTournament}
                  >
                    归档本场
                  </AppButton>
                </>
              )}
            </View>
          </View>
        ) : (
          <View className='flex flex-col gap-4 reveal reveal-1'>
            {/* 2-1-3 阶梯式实时领奖台 */}
            <SurfaceCard variant='hero' className='p-4 flex flex-col gap-3'>
              <View className='flex flex-col gap-1 min-w-0'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[14px] font-bold text-court-ink'>实时领奖台</Text>
                  <PillTag size='sm' tone='brand' onClick={handleCopyReport}>
                    复制战报发群
                  </PillTag>
                </View>
                <Text
                  className={`block text-[16px] font-extrabold text-court-ink truncate ${
                    /^[【（]/.test(tournament.name) ? '-indent-[0.35em]' : ''
                  }`}
                >
                  {tournament.name}
                </Text>
              </View>

              {podiumRows.length > 0 ? (
                <View className='grid grid-cols-3 gap-2 items-end pt-1'>
                  {podiumRows.map(({ row, rank }) => {
                    const diff = formatPointDiff(row.pointDiff);
                    return (
                      <View
                        key={row.player.id}
                        className={`rounded-control text-center ${
                          rank === 1
                            ? 'bg-white/90 border border-white shadow-card px-2.5 py-3.5 podium-rise-1'
                            : rank === 2
                            ? 'bg-white/60 border border-white/70 px-2 py-2.5 podium-rise-2'
                            : 'bg-white/60 border border-white/70 px-2 py-2.5 podium-rise-3'
                        }`}
                      >
                        <View
                          className={`w-6 h-6 mx-auto rounded-full flex items-center justify-center text-[11px] font-extrabold tabular-nums ${
                            rank === 1
                              ? 'rank-badge-1'
                              : rank === 2
                              ? 'rank-badge-2'
                              : 'rank-badge-3'
                          }`}
                        >
                          <Text className='tabular-nums leading-none'>{rank}</Text>
                        </View>
                        <Text className='block mt-1.5 text-[13px] font-extrabold text-court-ink truncate'>
                          {row.player.name}
                        </Text>
                        <Text className='block mt-0.5 text-[11px] font-semibold text-court-body tabular-nums whitespace-nowrap'>
                          {row.wins}胜{row.losses}负
                        </Text>
                        <Text
                          className={`block text-[11px] font-extrabold tabular-nums whitespace-nowrap ${
                            row.pointDiff > 0
                              ? 'text-brand-600'
                              : row.pointDiff < 0
                              ? 'text-court-secondary'
                              : 'text-court-muted'
                          }`}
                        >
                          {diff} 净胜
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View className='py-5 px-3 rounded-control bg-court-soft/70 text-center'>
                  <Text className='text-[13px] font-medium text-court-muted'>
                    完成首局录分后自动揭晓领奖台
                  </Text>
                </View>
              )}
            </SurfaceCard>

            {/* 完整战绩表 */}
            <SurfaceCard className='overflow-hidden'>
              <View className='grid grid-cols-[44px_1fr_76px_60px] px-4 py-2.5 bg-court-soft text-[12px] font-bold text-court-muted'>
                <Text>排名</Text>
                <Text>球友</Text>
                <Text className='text-right'>胜负</Text>
                <Text className='text-right'>净胜分</Text>
              </View>
              {standings.map((row, idx) => (
                <View
                  key={row.player.id}
                  className='grid grid-cols-[44px_1fr_76px_60px] items-center px-4 py-3 border-b border-court-line/60 last:border-b-0'
                >
                  <Text
                    className={`text-[14px] font-black tabular-nums ${
                      idx === 0
                        ? 'text-accent-gold'
                        : idx === 1
                        ? 'text-slate-500'
                        : idx === 2
                        ? 'text-amber-700'
                        : 'text-court-muted'
                    }`}
                  >
                    #{idx + 1}
                  </Text>
                  <PlayerChip player={row.player} />
                  <Text className='text-right text-[13px] font-bold text-court-ink tabular-nums whitespace-nowrap'>
                    {row.wins}胜{row.losses}负
                  </Text>
                  <Text
                    className={`text-right text-[13px] font-extrabold tabular-nums whitespace-nowrap ${
                      row.pointDiff > 0
                        ? 'text-brand-600'
                        : row.pointDiff < 0
                        ? 'text-court-secondary'
                        : 'text-court-muted'
                    }`}
                  >
                    {formatPointDiff(row.pointDiff)}
                  </Text>
                </View>
              ))}
            </SurfaceCard>

            {/* 排阵公平度体检 */}
            {fairness && (
              <SurfaceCard className='p-4 flex flex-col gap-3'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[14px] font-extrabold text-court-ink'>排阵公平度体检</Text>
                  <PillTag
                    size='sm'
                    tone={
                      fairness.fairnessGrade === '极佳'
                        ? 'brand'
                        : fairness.fairnessGrade === '良好'
                        ? 'blue'
                        : 'amber'
                    }
                  >
                    均衡度：{fairness.fairnessGrade}
                  </PillTag>
                </View>
                <View className='grid grid-cols-3 gap-2 text-center'>
                  <MetricTile label='出场极差' value={`±${fairness.loadGap}局`} />
                  <MetricTile label='最高连打' value={`${fairness.maxConsecutiveRounds}轮`} />
                  <MetricTile label='重复搭档' value={`${fairness.repeatedPartnerCount}次`} />
                </View>
                <View className='flex flex-wrap gap-1.5'>
                  {fairness.playerLoads.map((item) => (
                    <View
                      key={item.player.id}
                      className='h-[24px] px-2.5 rounded-full bg-court-soft inline-flex items-center max-w-full'
                    >
                      <Text className='text-[11px] text-court-body tabular-nums truncate leading-none'>
                        {item.player.name} · {item.scheduled}局
                      </Text>
                    </View>
                  ))}
                </View>
              </SurfaceCard>
            )}
          </View>
        )}
      </View>

      <StickyActionBar>
        <View className='flex items-center gap-2.5'>
          <AppButton
            variant='ghost'
            size='md'
            className='flex-1'
            onClick={() => Taro.redirectTo({ url: `/pages/lobby/index?id=${encodeURIComponent(tournament.id)}` })}
          >
            调整名单
          </AppButton>
          <AppButton
            variant='primary'
            size='md'
            primaryCta
            className='flex-1'
            onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
          >
            赛后算 AA
          </AppButton>
        </View>
      </StickyActionBar>
      <TopToastHost />
    </View>
  );
}
