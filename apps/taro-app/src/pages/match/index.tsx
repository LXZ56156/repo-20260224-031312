import { useEffect, useMemo, useState } from 'react';
import { View, Text, Input, ScrollView, CustomWrapper } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { SyncStatusBadge } from '@/components/SyncStatusBadge';
import {
  AppButton,
  MetricTile,
  SegmentTabs,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import {
  computeSquadTotals,
  computeStandings,
  type DoublesMatch,
  type RosterPlayer
} from '@/core/rotation';
import { getBenchPlayersForMatch, type SubstitutionScope } from '@/core/substitution';
import { analyzeScheduleFairness } from '@/core/scheduleFairness';
import { copyTextWithToast } from '@/platform/clipboard';
import {
  cloudFinishTournament,
  cloudSubmitScore,
  fetchTournamentDetail,
  isH5Preview
} from '@/platform/cloud';
import {
  buildShareReportText,
  tournamentStore,
  useActiveTournament,
  type MatchMode
} from '@/store/tournamentStore';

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

function getNavTopOffset(): number {
  if (isH5Preview()) return 100;
  try {
    const win =
      typeof Taro.getWindowInfo === 'function'
        ? Taro.getWindowInfo()
        : Taro.getSystemInfoSync();
    const statusBarHeight = Math.max(20, win?.statusBarHeight ?? 44);
    const menu =
      typeof Taro.getMenuButtonBoundingClientRect === 'function'
        ? Taro.getMenuButtonBoundingClientRect()
        : null;
    if (menu && menu.height > 0 && menu.top >= statusBarHeight) {
      const gap = menu.top - statusBarHeight;
      return statusBarHeight + Math.max(40, menu.height + gap * 2);
    }
    return statusBarHeight + 44;
  } catch {
    return 88;
  }
}

function clampScoreInput(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  return Math.max(0, Math.min(30, parseInt(digits, 10) || 0));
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
  match: DoublesMatch;
  mode: MatchMode;
  allPlayers: RosterPlayer[];
  pointsPerGame: 11 | 15 | 21;
  onUpdateScore: (id: string, deltaA: number, deltaB: number) => void;
  onSetExactScore: (id: string, scoreA: number, scoreB: number, finish: boolean) => void;
  onQuickFinish: (id: string, winner: 'A' | 'B') => void;
  onFinishMatch: (id: string) => void;
  onReopenMatch: (id: string) => void;
  onSwapPartners: (id: string) => void;
  onSubstitute: (
    oldPlayerId: string,
    newPlayerId: string,
    scope: SubstitutionScope,
    matchId: string
  ) => void;
}

/**
 * 使用 Taro <CustomWrapper> 隔离单场记分卡：
 * 在微信小程序端点击 +1 / -1 时，仅局部 setData 当前卡片，避免整页重绘卡顿。
 */
function MatchScoreCard({
  match,
  mode,
  allPlayers,
  pointsPerGame,
  onUpdateScore,
  onSetExactScore,
  onQuickFinish,
  onFinishMatch,
  onReopenMatch,
  onSwapPartners,
  onSubstitute
}: MatchCardProps) {
  const [subOpen, setSubOpen] = useState(false);
  const [quickEditOpen, setQuickEditOpen] = useState(false);
  const [draftA, setDraftA] = useState(String(match.scoreA));
  const [draftB, setDraftB] = useState(String(match.scoreB));
  const [selectedOutId, setSelectedOutId] = useState<string>('');
  const [subScope, setSubScope] = useState<SubstitutionScope>('single_match');
  const [bumpA, setBumpA] = useState(0);
  const [bumpB, setBumpB] = useState(0);

  const isFinished = match.status === 'finished';
  const isTied = match.scoreA === match.scoreB;
  const isDraftTied = clampScoreInput(draftA) === clampScoreInput(draftB);
  const aWinning = match.scoreA > match.scoreB;
  const bWinning = match.scoreB > match.scoreA;
  const losePts = pointsPerGame === 11 ? 7 : pointsPerGame === 15 ? 11 : 15;
  const scorePresets = useMemo(() => getQuickScorePresets(pointsPerGame), [pointsPerGame]);
  const canSwapPartners = mode === 'multi_rotate';

  const benchPlayers = useMemo(
    () => getBenchPlayersForMatch(allPlayers, match),
    [allPlayers, match]
  );
  const onCourtPlayers = [match.teamA[0], match.teamA[1], match.teamB[0], match.teamB[1]].filter(
    (p) => Boolean(p && String(p.name || '').trim() && !p.id.endsWith('__single_pad'))
  );
  const activeOutId = onCourtPlayers.some((p) => p.id === selectedOutId)
    ? selectedOutId
    : (onCourtPlayers[0]?.id || '');

  const handleToggleQuickEdit = () => {
    if (isFinished) return;
    if (!quickEditOpen) {
      setDraftA(String(match.scoreA));
      setDraftB(String(match.scoreB));
      setSubOpen(false);
    }
    setQuickEditOpen((v) => !v);
  };

  const handleApplyQuickScore = (finish: boolean) => {
    const numA = clampScoreInput(draftA);
    const numB = clampScoreInput(draftB);
    if (finish && numA === numB) {
      Taro.showToast({ title: '羽毛球不能平局完赛，请先分出胜负', icon: 'none' });
      return;
    }
    triggerLightHaptic();
    onSetExactScore(match.id, numA, numB, finish);
    setQuickEditOpen(false);
  };

  const isLive = match.status === 'playing' && !isFinished;

  return (
    <CustomWrapper>
      <SurfaceCard
        variant={isLive ? 'hero-dark' : 'default'}
        className='px-4 py-4'
      >
        {/* 顶栏：场地 + 轮次 + 状态 */}
        <View className='flex items-center justify-between mb-3.5'>
          <View className='flex items-center gap-2'>
            <Text
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                isLive ? 'bg-white/12 text-white' : 'bg-court-soft text-court-ink'
              }`}
            >
              {match.court}号场
            </Text>
            <Text
              className={`text-[12px] font-medium tabular-nums ${
                isLive ? 'text-white/55' : 'text-court-muted'
              }`}
            >
              第 {match.round} 轮
            </Text>
          </View>
          <View className='flex items-center gap-1.5 flex-shrink-0'>
            {isFinished && (
              <Text
                onClick={() => {
                  triggerLightHaptic();
                  setDraftA(String(match.scoreA));
                  setDraftB(String(match.scoreB));
                  setSubOpen(false);
                  setQuickEditOpen(true);
                  onReopenMatch(match.id);
                }}
                className='px-2.5 py-0.5 rounded-full bg-court-soft text-court-body text-[11px] font-semibold whitespace-nowrap active:scale-95 transition-transform'
              >
                改分
              </Text>
            )}
            <View
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                isFinished
                  ? 'bg-court-soft text-court-muted'
                  : isLive
                  ? 'bg-brand-400/15 text-brand-400 border border-brand-400/25'
                  : 'bg-amber-50 text-accent-gold'
              }`}
            >
              {isLive && (
                <View className='w-1.5 h-1.5 rounded-full bg-brand-400 live-dot' />
              )}
              <Text>{isFinished ? '已完赛' : isLive ? '激战中' : '待上场'}</Text>
            </View>
          </View>
        </View>

        {/* Apple Sports 无边框超大比分视觉中心（点击比分可展开极速录分） */}
        <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-1.5'>
          <View className='space-y-1.5 min-w-0'>
            <PlayerChip player={match.teamA[0]} align='left' dark={isLive} />
            <PlayerChip player={match.teamA[1]} align='left' dark={isLive} />
          </View>

          <View
            onClick={handleToggleQuickEdit}
            className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-xl transition-all ${
              !isFinished
                ? quickEditOpen
                  ? isLive
                    ? 'bg-white/12'
                    : 'bg-brand-50'
                  : isLive
                  ? 'active:scale-95 active:bg-white/10'
                  : 'active:scale-95 active:bg-court-soft'
                : ''
            }`}
          >
            <Text
              key={`a-${bumpA}`}
              className={`text-[34px] font-black tabular-nums leading-none tracking-tight ${
                bumpA > 0 ? 'score-bump' : ''
              } ${
                isLive
                  ? aWinning
                    ? 'text-brand-400'
                    : 'text-white'
                  : aWinning
                  ? 'text-brand-600'
                  : bWinning && isFinished
                  ? 'text-court-muted/60'
                  : 'text-court-ink'
              }`}
            >
              {match.scoreA}
            </Text>
            <Text
              className={`text-[16px] font-bold select-none ${
                isLive ? 'text-white/30' : 'text-court-muted/40'
              }`}
            >
              :
            </Text>
            <Text
              key={`b-${bumpB}`}
              className={`text-[34px] font-black tabular-nums leading-none tracking-tight ${
                bumpB > 0 ? 'score-bump' : ''
              } ${
                isLive
                  ? bWinning
                    ? 'text-brand-400'
                    : 'text-white'
                  : bWinning
                  ? 'text-brand-600'
                  : aWinning && isFinished
                  ? 'text-court-muted/60'
                  : 'text-court-ink'
              }`}
            >
              {match.scoreB}
            </Text>
          </View>

          <View className='space-y-1.5 min-w-0'>
            <PlayerChip player={match.teamB[0]} align='right' dark={isLive} />
            <PlayerChip player={match.teamB[1]} align='right' dark={isLive} />
          </View>
        </View>

        {/* 极速录分面板（点击中央比分展开） */}
        {!isFinished && quickEditOpen && (
          <View className='sheet-up mt-3 p-3 rounded-control bg-court-soft space-y-2.5'>
            <View className='flex items-center justify-between gap-2'>
              <Text className='text-[12px] font-bold text-court-ink'>极速录分</Text>
              <View className='flex items-center gap-1.5'>
                <Text
                  onClick={() => {
                    setDraftA('0');
                    setDraftB('0');
                  }}
                  className='px-2.5 py-0.5 rounded-full bg-white text-court-muted text-[11px] font-semibold active:opacity-70 whitespace-nowrap'
                >
                  清零
                </Text>
                <Text
                  onClick={() => {
                    setDraftA(draftB);
                    setDraftB(draftA);
                  }}
                  className='px-2.5 py-0.5 rounded-full bg-white text-court-body text-[11px] font-semibold active:opacity-70 whitespace-nowrap'
                >
                  ⇄ 互换左右
                </Text>
              </View>
            </View>

            <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2'>
              <Input
                type='number'
                value={draftA}
                maxlength={2}
                onInput={(e) => setDraftA(e.detail.value.replace(/[^\d]/g, ''))}
                className='h-[44px] rounded-control bg-white text-center text-[22px] font-black text-court-ink tabular-nums'
              />
              <Text className='text-[16px] font-bold text-court-muted'>:</Text>
              <Input
                type='number'
                value={draftB}
                maxlength={2}
                onInput={(e) => setDraftB(e.detail.value.replace(/[^\d]/g, ''))}
                className='h-[44px] rounded-control bg-white text-center text-[22px] font-black text-court-ink tabular-nums'
              />
            </View>

            <View className='grid grid-cols-4 gap-1.5'>
              {scorePresets.map(([a, b]) => (
                <Text
                  key={`${a}-${b}`}
                  onClick={() => {
                    setDraftA(String(a));
                    setDraftB(String(b));
                  }}
                  className='py-1.5 text-center rounded-full bg-white text-court-ink text-[12px] font-bold tabular-nums whitespace-nowrap active:scale-95 transition-transform'
                >
                  {a} : {b}
                </Text>
              ))}
            </View>

            <View className='grid grid-cols-2 gap-2 pt-0.5'>
              <View
                onClick={() => handleApplyQuickScore(false)}
                className='h-[38px] flex items-center justify-center rounded-full bg-white text-court-ink text-[13px] font-semibold active:opacity-75 whitespace-nowrap'
              >
                <Text className='leading-none'>仅更新比分</Text>
              </View>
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

        {/* 单手大热区录分控制区 */}
        {!isFinished && (
          <View className={`mt-4 pt-3.5 border-t space-y-2.5 ${isLive ? 'border-white/10' : 'border-court-line/60'}`}>
            <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2'>
              <View className='flex items-center gap-1.5 min-w-0'>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    setBumpA((n) => n + 1);
                    onUpdateScore(match.id, -1, 0);
                  }}
                  className={`flex-1 h-[42px] flex items-center justify-center rounded-full text-[16px] font-bold active:scale-95 transition-transform ${
                    isLive
                      ? 'bg-white/10 border border-white/12 text-white'
                      : 'bg-court-soft border border-black/[0.04] text-court-ink'
                  }`}
                >
                  <Text className='leading-none'>-</Text>
                </View>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    setBumpA((n) => n + 1);
                    onUpdateScore(match.id, 1, 0);
                  }}
                  className={`flex-1 h-[42px] flex items-center justify-center rounded-full text-[14px] font-bold active:scale-95 transition-transform ${
                    isLive
                      ? 'bg-brand-400/20 border border-brand-400/35 text-brand-400'
                      : 'bg-brand-50 border border-brand-200/60 text-brand-600'
                  }`}
                >
                  <Text className='leading-none'>+1</Text>
                </View>
              </View>

              <View
                onClick={() => {
                  triggerLightHaptic();
                  onFinishMatch(match.id);
                }}
                className={`px-4 h-[42px] flex items-center justify-center rounded-full text-[13px] font-bold whitespace-nowrap active:scale-95 transition-transform ${
                  isTied
                    ? isLive
                      ? 'bg-white/10 text-white/40'
                      : 'bg-court-soft text-court-muted'
                    : isLive
                    ? 'app-btn-light'
                    : 'app-btn-primary'
                }`}
              >
                <Text className='leading-none'>结束本场</Text>
              </View>

              <View className='flex items-center gap-1.5 min-w-0'>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    setBumpB((n) => n + 1);
                    onUpdateScore(match.id, 0, 1);
                  }}
                  className={`flex-1 h-[42px] flex items-center justify-center rounded-full text-[14px] font-bold active:scale-95 transition-transform ${
                    isLive
                      ? 'bg-brand-400/20 border border-brand-400/35 text-brand-400'
                      : 'bg-brand-50 border border-brand-200/60 text-brand-600'
                  }`}
                >
                  <Text className='leading-none'>+1</Text>
                </View>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    setBumpB((n) => n + 1);
                    onUpdateScore(match.id, 0, -1);
                  }}
                  className={`flex-1 h-[42px] flex items-center justify-center rounded-full text-[16px] font-bold active:scale-95 transition-transform ${
                    isLive
                      ? 'bg-white/10 border border-white/12 text-white'
                      : 'bg-court-soft border border-black/[0.04] text-court-ink'
                  }`}
                >
                  <Text className='leading-none'>-</Text>
                </View>
              </View>
            </View>

            <View className='grid grid-cols-2 gap-2 text-[11px]'>
              <Text
                onClick={() => onQuickFinish(match.id, 'A')}
                className={`py-1.5 text-center rounded-full font-medium active:opacity-70 tabular-nums whitespace-nowrap ${
                  isLive ? 'bg-white/[0.08] text-white/65' : 'bg-court-soft text-court-muted'
                }`}
              >
                左队 {pointsPerGame}:{losePts} 速结
              </Text>
              <Text
                onClick={() => onQuickFinish(match.id, 'B')}
                className={`py-1.5 text-center rounded-full font-medium active:opacity-70 tabular-nums whitespace-nowrap ${
                  isLive ? 'bg-white/[0.08] text-white/65' : 'bg-court-soft text-court-muted'
                }`}
              >
                右队 {losePts}:{pointsPerGame} 速结
              </Text>
            </View>

            {(canSwapPartners || benchPlayers.length > 0) && (
              <View className='flex items-center justify-end gap-2 text-[11px]'>
                {canSwapPartners && (
                  <Text
                    onClick={() => onSwapPartners(match.id)}
                    className='px-3 py-1 rounded-full bg-accent-blueSoft text-accent-blue font-bold active:opacity-70 whitespace-nowrap'
                  >
                    换搭档
                  </Text>
                )}
                {benchPlayers.length > 0 && (
                  <Text
                    onClick={() => {
                      setQuickEditOpen(false);
                      setSubOpen((v) => !v);
                    }}
                    className={`px-3 py-1 rounded-full font-bold active:opacity-70 whitespace-nowrap ${
                      subOpen
                        ? 'bg-court-ink text-white'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    替补
                  </Text>
                )}
              </View>
            )}

            {subOpen && benchPlayers.length > 0 && (
              <View className='sheet-up mt-2 p-3 rounded-control bg-court-soft space-y-2.5'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[11px] font-extrabold text-court-ink'>现场替补换人</Text>
                  <View className='flex items-center gap-1'>
                    {(['single_match', 'all_unfinished'] as SubstitutionScope[]).map((sc) => (
                      <Text
                        key={sc}
                        onClick={() => setSubScope(sc)}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                          subScope === sc
                            ? 'bg-court-ink text-white'
                            : 'bg-white text-court-muted'
                        }`}
                      >
                        {sc === 'single_match' ? '仅本场' : '全部未完赛'}
                      </Text>
                    ))}
                  </View>
                </View>

                <View>
                  <Text className='block text-[10px] text-court-muted mb-1'>1. 选择离场球友</Text>
                  <View className='flex flex-wrap gap-1.5'>
                    {onCourtPlayers.map((p) => (
                      <Text
                        key={p.id}
                        onClick={() => setSelectedOutId(p.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          activeOutId === p.id
                            ? 'bg-accent-rose text-white'
                            : 'bg-white text-court-ink'
                        }`}
                      >
                        {p.name}
                      </Text>
                    ))}
                  </View>
                </View>

                <View>
                  <Text className='block text-[10px] text-court-muted mb-1'>
                    2. 点击场下球友立即上场替换
                  </Text>
                  <View className='flex flex-wrap gap-1.5'>
                    {benchPlayers.map((bp) => (
                      <Text
                        key={bp.id}
                        onClick={() => {
                          if (!activeOutId) return;
                          onSubstitute(activeOutId, bp.id, subScope, match.id);
                          setSubOpen(false);
                          setSelectedOutId('');
                        }}
                        className='px-2.5 py-1 rounded-full text-[11px] font-bold bg-brand-50 text-brand-700 active:opacity-70'
                      >
                        + {bp.name}
                      </Text>
                    ))}
                  </View>
                </View>
              </View>
            )}
          </View>
        )}
      </SurfaceCard>
    </CustomWrapper>
  );
}

export default function MatchPage() {
  const router = useRouter();
  const tournament = useActiveTournament();
  const [tab, setTab] = useState<'schedule' | 'standings'>('schedule');
  const [roundFilter, setRoundFilter] = useState<'all' | 'pending' | number>('all');
  const h5 = isH5Preview();
  const navTop = useMemo(() => getNavTopOffset(), []);

  useEffect(() => {
    const targetId = router.params?.id ? decodeURIComponent(router.params.id) : '';
    let cancelled = false;
    if (!h5 && targetId && tournament.id !== targetId) {
      void fetchTournamentDetail(targetId).then((detail) => {
        if (!cancelled && detail) tournamentStore.hydrateFromCloudDoc(detail);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [h5, router.params?.id, tournament.id]);

  useEffect(() => {
    setRoundFilter('all');
  }, [tournament.id]);

  const roundNumbers = useMemo(() => {
    const set = new Set<number>();
    tournament.matches.forEach((m) => set.add(m.round));
    return Array.from(set).sort((a, b) => a - b);
  }, [tournament.matches]);

  const visibleMatches = useMemo(() => {
    if (roundFilter === 'all') return tournament.matches;
    if (roundFilter === 'pending') {
      return tournament.matches.filter((m) => m.status !== 'finished');
    }
    return tournament.matches.filter((m) => m.round === roundFilter);
  }, [tournament.matches, roundFilter]);

  const standings = useMemo(
    () => computeStandings(tournament.players, tournament.matches),
    [tournament.players, tournament.matches]
  );

  const fairness = useMemo(
    () => analyzeScheduleFairness(tournament.players, tournament.matches),
    [tournament.players, tournament.matches]
  );

  const squadTotals = useMemo(
    () => (tournament.mode === 'squad_doubles' ? computeSquadTotals(tournament.matches) : null),
    [tournament.mode, tournament.matches]
  );

  const finishedCount = tournament.matches.filter((m) => m.status === 'finished').length;
  const hasStandingsRecord =
    finishedCount > 0 && standings.some((row) => row.wins > 0 || row.losses > 0);
  const podiumRows = useMemo(() => {
    if (!hasStandingsRecord || standings.length === 0) return [];
    if (standings.length >= 3) {
      return [
        { row: standings[1], rank: 2 as const },
        { row: standings[0], rank: 1 as const },
        { row: standings[2], rank: 3 as const }
      ];
    }
    return standings.map((row, idx) => ({ row, rank: (idx + 1) as 1 | 2 | 3 }));
  }, [hasStandingsRecord, standings]);

  const syncMatchScoreToCloud = (matchId: string) => {
    const snap = tournamentStore.getState();
    const target = snap.matches.find((m) => m.id === matchId);
    if (!snap.cloudId || !target) return;
    if (target.status !== 'finished' || target.scoreA === target.scoreB) return;

    const roundIndex =
      typeof target.cloudRoundIndex === 'number'
        ? target.cloudRoundIndex
        : Math.max(0, target.round - 1);
    const matchIndex =
      typeof target.cloudMatchIndex === 'number'
        ? target.cloudMatchIndex
        : Math.max(0, target.court - 1);

    tournamentStore.setSyncState('syncing', '同步比分...');
    void cloudSubmitScore({
      tournamentId: snap.cloudId,
      roundIndex,
      matchIndex,
      scoreA: target.scoreA,
      scoreB: target.scoreB
    }).then((res) => {
      if (res.offlineFallback) {
        tournamentStore.setSyncState('local', 'H5 本地预览');
      } else if (res.ok) {
        tournamentStore.setSyncState('synced', '比分已同步');
      } else {
        tournamentStore.setSyncState('error', res.error || '比分同步失败·已存本地');
      }
    });
  };

  const handleCopyReport = () => {
    const text = buildShareReportText(tournament, standings);
    copyTextWithToast(text, '战报已复制，可直接发群', 'success');
  };

  const handleFinishTournament = () => {
    tournamentStore.finishTournamentNow();
    Taro.showToast({ title: '已归档至历史战绩', icon: 'success' });
    const cloudId = tournamentStore.getState().cloudId;
    if (cloudId) {
      tournamentStore.setSyncState('syncing', '同步归档中...');
      void cloudFinishTournament({ tournamentId: cloudId }).then((res) => {
        if (res.offlineFallback) {
          tournamentStore.setSyncState('local', 'H5 本地预览');
        } else if (res.ok) {
          tournamentStore.setSyncState('synced', '云端已归档');
        } else {
          tournamentStore.setSyncState('error', '归档同步失败·已存本地');
        }
      });
    }
  };

  useShareAppMessage(() => {
    const shareId = tournament.cloudId || tournament.id;
    return {
      title: `${tournament.name} · 实时赛况 (${finishedCount}/${tournament.matches.length}场)`,
      path: `/pages/home/index?shareCode=${encodeURIComponent(shareId)}`
    };
  });

  return (
    <View className='min-h-screen bg-court-bg pb-32'>
      <SafeNavBar title='赛程与录分' showBack />

      <View
        style={{ top: `${navTop}px` }}
        className='sticky z-30 ios-glass-bar px-4 pt-2 pb-2.5 flex flex-col gap-2.5'
      >
        <View className='flex items-center justify-between px-1'>
          <Text className='text-[12px] font-semibold text-court-muted truncate mr-2 tabular-nums'>
            {tournament.modeLabel} · {finishedCount}/{tournament.matches.length} 场 · {tournament.pointsPerGame}分制
          </Text>
          <SyncStatusBadge status={tournament.syncStatus} message={tournament.syncMessage} />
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

      <View className='px-4 pt-3.5 flex flex-col gap-3.5'>
        {squadTotals && (
          <SurfaceCard className='p-3.5 flex items-center justify-between'>
            <View className='text-left'>
              <Text className='block text-[11px] font-bold text-accent-rose'>红队</Text>
              <Text className='block text-[22px] font-black text-court-ink tabular-nums'>
                {squadTotals.winsA} 胜
              </Text>
              <Text className='block text-[10px] text-court-muted tabular-nums'>
                总得分 {squadTotals.pointsA}
              </Text>
            </View>
            <View className='px-3 py-1 rounded-full bg-court-soft text-[11px] font-bold text-court-muted'>
              红蓝对抗
            </View>
            <View className='text-right'>
              <Text className='block text-[11px] font-bold text-accent-blue'>蓝队</Text>
              <Text className='block text-[22px] font-black text-court-ink tabular-nums'>
                {squadTotals.winsB} 胜
              </Text>
              <Text className='block text-[10px] text-court-muted tabular-nums'>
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
                    <Text className='block text-[13px] font-extrabold text-brand-700'>
                      全部 {tournament.matches.length} 场已完赛 🎉
                    </Text>
                    <Text className='block text-[11px] text-court-muted mt-0.5'>
                      可归档生成战报或查看最终榜单
                    </Text>
                  </View>
                  <Text
                    onClick={handleFinishTournament}
                    className='app-btn-primary px-3.5 py-1.5 rounded-full text-[12px] font-semibold flex-shrink-0 whitespace-nowrap tap-pill'
                  >
                    归档看榜
                  </Text>
                </SurfaceCard>
              )}

            {tournament.status === 'finished' && (
              <SurfaceCard variant='hero' className='p-3.5 flex items-center justify-between gap-2 reveal reveal-1'>
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[13px] font-extrabold text-brand-700'>
                    本场已归档至历史战绩
                  </Text>
                </View>
                <Text
                  onClick={() =>
                    Taro.navigateTo({
                      url: `/pages/history-detail/index?id=${encodeURIComponent(tournament.id)}`
                    })
                  }
                  className='px-3 py-1.5 rounded-full bg-brand-50 text-brand-700 text-[12px] font-bold flex-shrink-0 whitespace-nowrap active:scale-95 transition-transform'
                >
                  看档案
                </Text>
              </SurfaceCard>
            )}

            {tournament.matches.length > 0 && (
              <ScrollView
                scrollX
                enableFlex
                showScrollbar={false}
                className='w-full whitespace-nowrap no-scrollbar scroll-fade-right'
              >
                <View className='inline-flex items-center gap-1.5 pr-8 pb-0.5'>
                  <Text
                    onClick={() => setRoundFilter('all')}
                    className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap flex-shrink-0 tap-pill ${
                      roundFilter === 'all'
                        ? 'bg-court-ink text-white shadow-card'
                        : 'ios-glass-pill text-court-body'
                    }`}
                  >
                    全部 ({tournament.matches.length})
                  </Text>
                  <Text
                    onClick={() => setRoundFilter('pending')}
                    className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap flex-shrink-0 tap-pill ${
                      roundFilter === 'pending'
                        ? 'bg-court-ink text-white shadow-card'
                        : 'ios-glass-pill text-court-body'
                    }`}
                  >
                    待录分 ({tournament.matches.length - finishedCount})
                  </Text>
                  {roundNumbers.map((r) => (
                    <Text
                      key={r}
                      onClick={() => setRoundFilter(r)}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap flex-shrink-0 tap-pill ${
                        roundFilter === r
                          ? 'bg-brand-500 text-white shadow-card'
                          : 'ios-glass-pill text-court-body'
                      }`}
                    >
                      第{r}轮
                    </Text>
                  ))}
                </View>
              </ScrollView>
            )}

            {visibleMatches.length === 0 ? (
              <SurfaceCard className='p-6 text-center'>
                <Text className='block text-[14px] font-extrabold text-court-ink'>
                  {roundFilter === 'pending' ? '当前全部场次均已完赛 🎉' : '暂无对局'}
                </Text>
              </SurfaceCard>
            ) : (
              visibleMatches.map((m) => (
                <MatchScoreCard
                  key={m.id}
                  match={m}
                  mode={tournament.mode}
                  allPlayers={tournament.players}
                  pointsPerGame={tournament.pointsPerGame}
                  onUpdateScore={(id, dA, dB) => {
                    tournamentStore.updateMatchScore(id, dA, dB);
                  }}
                  onSetExactScore={(id, targetA, targetB, finish) => {
                    const current = tournamentStore
                      .getState()
                      .matches.find((item) => item.id === id);
                    if (!current) return;
                    const deltaA = targetA - current.scoreA;
                    const deltaB = targetB - current.scoreB;
                    if (deltaA !== 0 || deltaB !== 0) {
                      tournamentStore.updateMatchScore(id, deltaA, deltaB);
                    }
                    if (finish) {
                      const updated = tournamentStore
                        .getState()
                        .matches.find((item) => item.id === id);
                      if (updated && updated.status !== 'finished') {
                        tournamentStore.toggleMatchFinished(id);
                      }
                      syncMatchScoreToCloud(id);
                    }
                  }}
                  onQuickFinish={(id, winner) => {
                    tournamentStore.quickFinishMatch(id, winner);
                    syncMatchScoreToCloud(id);
                  }}
                  onFinishMatch={(id) => {
                    const current = tournamentStore
                      .getState()
                      .matches.find((item) => item.id === id);
                    if (!current || current.status === 'finished') return;
                    if (current.scoreA === current.scoreB) {
                      Taro.showToast({ title: '羽毛球不能平局完赛，请先分出胜负', icon: 'none' });
                      return;
                    }
                    tournamentStore.toggleMatchFinished(id);
                    syncMatchScoreToCloud(id);
                  }}
                  onReopenMatch={(id) => {
                    const current = tournamentStore
                      .getState()
                      .matches.find((item) => item.id === id);
                    if (!current || current.status !== 'finished') return;
                    tournamentStore.toggleMatchFinished(id);
                    Taro.showToast({ title: '已重新开启录分', icon: 'none' });
                  }}
                  onSwapPartners={(id) => {
                    if (tournamentStore.swapMatchPartners(id)) {
                      Taro.showToast({ title: '已互换双方搭档', icon: 'none' });
                    }
                  }}
                  onSubstitute={(oldId, newId, scope, matchId) => {
                    const res = tournamentStore.substitutePlayer(oldId, newId, scope, matchId);
                    if (res.updatedCount > 0) {
                      const skipTip =
                        res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 场同场冲突）` : '';
                      Taro.showToast({
                        title: `已替补更新 ${res.updatedCount} 场${skipTip}`,
                        icon: 'none'
                      });
                    }
                  }}
                />
              ))
            )}

            <View className='flex items-center gap-2.5 pt-1'>
              <AppButton
                variant='secondary'
                size='md'
                className='flex-1'
                onClick={() => {
                  const res = tournamentStore.addExtraRound();
                  if (res.ok) {
                    setRoundFilter('all');
                    Taro.showToast({ title: `已追加 ${res.added} 场新对局`, icon: 'none' });
                  } else {
                    Taro.showToast({ title: res.error || '无法加赛', icon: 'none' });
                  }
                }}
              >
                + 加赛一轮
              </AppButton>
              {tournament.status !== 'finished' && (
                <AppButton
                  variant='dark'
                  size='md'
                  className='w-[116px]'
                  onClick={handleFinishTournament}
                >
                  归档本场
                </AppButton>
              )}
            </View>
          </View>
        ) : (
          <View className='flex flex-col gap-4 reveal reveal-1'>
            {/* Apple HIG 2-1-3 阶梯式实时领奖台 */}
            <SurfaceCard variant='hero' className='p-4 space-y-3'>
              <View className='space-y-1'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[14px] font-bold text-court-ink'>实时领奖台</Text>
                  <Text
                    onClick={handleCopyReport}
                    className='px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-[11px] font-bold flex-shrink-0 whitespace-nowrap active:scale-95 transition-transform'
                  >
                    复制战报发群
                  </Text>
                </View>
                <Text className='block text-[16px] font-extrabold text-court-ink leading-snug'>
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
                          className={`w-6 h-6 mx-auto rounded-full flex items-center justify-center text-[11px] font-extrabold ${
                            rank === 1
                              ? 'rank-badge-1'
                              : rank === 2
                              ? 'rank-badge-2'
                              : 'rank-badge-3'
                          }`}
                        >
                          <Text>{rank}</Text>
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
                              ? 'text-accent-rose'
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
                    完成首场录分后自动揭晓领奖台
                  </Text>
                </View>
              )}
            </SurfaceCard>

            {/* 完整战绩表 */}
            <SurfaceCard className='overflow-hidden'>
              <View className='grid grid-cols-[44px_1fr_64px_64px] px-4 py-2.5 bg-court-soft text-[11px] font-bold text-court-muted'>
                <Text>排名</Text>
                <Text>球友</Text>
                <Text className='text-right'>胜-负</Text>
                <Text className='text-right'>净胜分</Text>
              </View>
              {standings.map((row, idx) => (
                <View
                  key={row.player.id}
                  className='grid grid-cols-[44px_1fr_64px_64px] items-center px-4 py-3 border-b border-court-line/70 last:border-b-0'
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
                  <Text className='text-right text-[13px] font-bold text-court-ink tabular-nums'>
                    {row.wins}-{row.losses}
                  </Text>
                  <Text
                    className={`text-right text-[13px] font-extrabold tabular-nums ${
                      row.pointDiff > 0
                        ? 'text-brand-600'
                        : row.pointDiff < 0
                        ? 'text-accent-rose'
                        : 'text-court-muted'
                    }`}
                  >
                    {formatPointDiff(row.pointDiff)}
                  </Text>
                </View>
              ))}
            </SurfaceCard>

            {/* 排阵公平度体检 */}
            <SurfaceCard className='p-4 space-y-3'>
              <View className='flex items-center justify-between gap-2'>
                <Text className='text-[14px] font-extrabold text-court-ink'>排阵公平度体检</Text>
                <Text
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                    fairness.fairnessGrade === '极佳'
                      ? 'bg-brand-50 text-brand-700'
                      : fairness.fairnessGrade === '良好'
                      ? 'bg-accent-blueSoft text-accent-blue'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  均衡度：{fairness.fairnessGrade}
                </Text>
              </View>
              <View className='grid grid-cols-3 gap-2 text-center'>
                <MetricTile label='出场极差' value={`±${fairness.loadGap} 场`} />
                <MetricTile label='最高连打' value={`${fairness.maxConsecutiveRounds} 轮`} />
                <MetricTile label='重复搭档' value={`${fairness.repeatedPartnerCount} 次`} />
              </View>
              <View className='flex flex-wrap gap-1.5'>
                {fairness.playerLoads.map((item) => (
                  <Text
                    key={item.player.id}
                    className='px-2.5 py-0.5 rounded-full bg-court-soft text-[11px] text-court-muted tabular-nums'
                  >
                    {item.player.name} · {item.scheduled}场
                  </Text>
                ))}
              </View>
            </SurfaceCard>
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
    </View>
  );
}
