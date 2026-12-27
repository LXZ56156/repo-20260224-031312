import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input, ScrollView, CustomWrapper } from '@tarojs/components';
import Taro, {
  useDidShow,
  useRouter,
  useShareAppMessage,
  useShareTimeline
} from '@tarojs/taro';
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
import { extractShareTournamentId } from '@/core/routeFallback';
import { buildTournamentSharePayload } from '@/core/shareDefaults';
import { getBenchPlayersForMatch, type SubstitutionScope } from '@/core/substitution';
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
  match: DoublesMatch;
  mode: MatchMode;
  allPlayers: RosterPlayer[];
  pointsPerGame: 11 | 15 | 21;
  isCloudTournament: boolean;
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
 * 使用 Taro <CustomWrapper> + React.memo 隔离单场记分卡：
 * 在微信小程序端点击 +1 / -1 时，仅局部 setData 当前卡片，避免整页重绘卡顿。
 */
const MatchScoreCard = memo(function MatchScoreCard({
  match,
  mode,
  allPlayers,
  pointsPerGame,
  isCloudTournament,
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

  const isFinished = match.status === 'finished';
  const isTied = match.scoreA === match.scoreB;
  const isDraftTied = clampScoreInput(draftA) === clampScoreInput(draftB);
  const aWinning = match.scoreA > match.scoreB;
  const bWinning = match.scoreB > match.scoreA;
  const losePts = pointsPerGame === 11 ? 7 : pointsPerGame === 15 ? 11 : 15;
  const scorePresets = useMemo(() => getQuickScorePresets(pointsPerGame), [pointsPerGame]);
  const canSwapPartners = !isCloudTournament && mode === 'multi_rotate';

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
            <Text className='px-2.5 py-0.5 rounded-full bg-court-soft text-court-ink text-[11px] font-semibold tabular-nums'>
              {match.court}号场
            </Text>
            <Text className='text-[12px] font-medium text-court-muted tabular-nums'>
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
                  ? 'bg-brand-50 text-brand-600 border border-brand-200/70'
                  : 'bg-amber-50 text-accent-gold'
              }`}
            >
              {isLive && (
                <View className='w-1.5 h-1.5 rounded-full bg-brand-500 live-dot' />
              )}
              <Text>{isFinished ? '已完赛' : isLive ? '激战中' : '待上场'}</Text>
            </View>
          </View>
        </View>

        {/* 无边框超大比分视觉中心（点击比分可展开极速录分） */}
        <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-1.5'>
          <View className='flex flex-col gap-1.5 min-w-0'>
            <PlayerChip player={match.teamA[0]} align='left' />
            <PlayerChip player={match.teamA[1]} align='left' />
          </View>

          <View
            onClick={handleToggleQuickEdit}
            className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-control transition-all ${
              !isFinished
                ? quickEditOpen
                  ? 'bg-brand-50'
                  : 'active:scale-95 active:bg-court-soft'
                : ''
            }`}
          >
            <Text
              className={`text-[34px] font-black tabular-nums tracking-tight ${
                aWinning
                  ? 'text-brand-600'
                  : bWinning && isFinished
                  ? 'text-court-muted/60'
                  : 'text-court-ink'
              }`}
            >
              {match.scoreA}
            </Text>
            <Text className='text-[16px] font-bold text-court-muted/40 select-none'>:</Text>
            <Text
              className={`text-[34px] font-black tabular-nums tracking-tight ${
                bWinning
                  ? 'text-brand-600'
                  : aWinning && isFinished
                  ? 'text-court-muted/60'
                  : 'text-court-ink'
              }`}
            >
              {match.scoreB}
            </Text>
          </View>

          <View className='flex flex-col gap-1.5 min-w-0'>
            <PlayerChip player={match.teamB[0]} align='right' />
            <PlayerChip player={match.teamB[1]} align='right' />
          </View>
        </View>

        {/* 极速录分面板（点击中央比分展开） */}
        {!isFinished && quickEditOpen && (
          <View className='sheet-up mt-3 p-3 rounded-control bg-court-soft flex flex-col gap-2.5'>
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
                cursorSpacing={96}
                onInput={(e) => setDraftA(e.detail.value.replace(/[^\d]/g, ''))}
                className='h-[44px] rounded-control bg-white text-center text-[22px] font-black text-court-ink tabular-nums'
              />
              <Text className='text-[16px] font-bold text-court-muted'>:</Text>
              <Input
                type='number'
                value={draftB}
                maxlength={2}
                cursorSpacing={96}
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
                <Text>仅更新比分</Text>
              </View>
              <View
                onClick={() => handleApplyQuickScore(true)}
                className={`h-[38px] flex items-center justify-center rounded-full text-[13px] font-semibold active:scale-95 transition-transform whitespace-nowrap ${
                  isDraftTied
                    ? 'bg-black/[0.06] text-court-muted'
                    : 'app-btn-primary'
                }`}
              >
                <Text>确认并完赛</Text>
              </View>
            </View>
          </View>
        )}

        {/* 单手大热区录分控制区 */}
        {!isFinished && (
          <View className='mt-4 pt-3.5 border-t border-court-line/70 flex flex-col gap-2.5'>
            <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2'>
              <View className='flex items-center gap-1.5 min-w-0'>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    onUpdateScore(match.id, -1, 0);
                  }}
                  className='flex-1 h-[42px] flex items-center justify-center rounded-full bg-court-soft border border-black/[0.04] text-court-ink text-[16px] font-bold active:scale-95 transition-transform'
                >
                  <Text>-</Text>
                </View>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    onUpdateScore(match.id, 1, 0);
                  }}
                  className='flex-1 h-[42px] flex items-center justify-center rounded-full bg-brand-50 border border-brand-200/70 text-brand-600 text-[14px] font-bold active:scale-95 transition-transform'
                >
                  <Text>+1</Text>
                </View>
              </View>

              <View
                onClick={() => {
                  triggerLightHaptic();
                  onFinishMatch(match.id);
                }}
                className={`px-4 h-[42px] flex items-center justify-center rounded-full text-[13px] font-bold whitespace-nowrap active:scale-95 transition-transform ${
                  isTied
                    ? 'bg-court-soft text-court-muted'
                    : 'app-btn-primary'
                }`}
              >
                <Text>结束本场</Text>
              </View>

              <View className='flex items-center gap-1.5 min-w-0'>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    onUpdateScore(match.id, 0, 1);
                  }}
                  className='flex-1 h-[42px] flex items-center justify-center rounded-full bg-brand-50 border border-brand-200/70 text-brand-600 text-[14px] font-bold active:scale-95 transition-transform'
                >
                  <Text>+1</Text>
                </View>
                <View
                  onClick={() => {
                    triggerLightHaptic();
                    onUpdateScore(match.id, 0, -1);
                  }}
                  className='flex-1 h-[42px] flex items-center justify-center rounded-full bg-court-soft border border-black/[0.04] text-court-ink text-[16px] font-bold active:scale-95 transition-transform'
                >
                  <Text>-</Text>
                </View>
              </View>
            </View>

            <View className='grid grid-cols-2 gap-2 text-[11px]'>
              <Text
                onClick={() => onQuickFinish(match.id, 'A')}
                className='py-1.5 text-center rounded-full bg-court-soft text-court-muted font-medium active:opacity-70 tabular-nums whitespace-nowrap'
              >
                左队 {pointsPerGame}:{losePts} 速结
              </Text>
              <Text
                onClick={() => onQuickFinish(match.id, 'B')}
                className='py-1.5 text-center rounded-full bg-court-soft text-court-muted font-medium active:opacity-70 tabular-nums whitespace-nowrap'
              >
                右队 {losePts}:{pointsPerGame} 速结
              </Text>
            </View>

            {(canSwapPartners || hasPotentialBench) && (
              <View className='flex items-center justify-end gap-2 text-[11px]'>
                {canSwapPartners && (
                  <Text
                    onClick={() => onSwapPartners(match.id)}
                    className='px-3 py-1 rounded-full bg-accent-blueSoft text-accent-blue font-bold active:opacity-70 whitespace-nowrap'
                  >
                    换搭档
                  </Text>
                )}
                {hasPotentialBench && (
                  <Text
                    onClick={() => {
                      setQuickEditOpen(false);
                      setSubOpen((v) => !v);
                    }}
                    className={`px-3 py-1 rounded-full font-bold active:opacity-70 whitespace-nowrap ${
                      subOpen
                        ? 'bg-brand-500 text-white'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    替补
                  </Text>
                )}
              </View>
            )}

            {subOpen && (
              <View className='sheet-up mt-2 p-3 rounded-control bg-court-soft flex flex-col gap-2.5'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[11px] font-extrabold text-court-ink'>现场替补换人</Text>
                  <View className='flex items-center gap-1'>
                    {(['single_match', 'all_unfinished'] as SubstitutionScope[]).map((sc) => (
                      <Text
                        key={sc}
                        onClick={() => setSubScope(sc)}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                          subScope === sc
                            ? 'bg-brand-500 text-white'
                            : 'bg-white text-court-muted'
                        }`}
                      >
                        {sc === 'single_match' ? '仅本场' : '全部未完赛'}
                      </Text>
                    ))}
                  </View>
                </View>

                <View className='flex flex-col gap-1'>
                  <Text className='block text-[10px] text-court-muted'>离场</Text>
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

                <View className='flex flex-col gap-1'>
                  <Text className='block text-[10px] text-court-muted'>替补上场</Text>
                  {benchPlayers.length > 0 ? (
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
                  ) : (
                    <Text className='text-[11px] text-court-muted'>当前阵营暂无可用替补</Text>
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

export default function MatchPage() {
  const router = useRouter();
  const tournament = useActiveTournament();
  const initialTab = router.params?.tab === 'standings' ? 'standings' : 'schedule';
  const [tab, setTab] = useState<'schedule' | 'standings'>(initialTab);
  const [roundFilter, setRoundFilter] = useState<'all' | 'pending' | number>('all');
  const [finishing, setFinishing] = useState(false);

  const submittingMatchIdsRef = useRef<Set<string>>(new Set());
  const failedSyncMatchIdsRef = useRef<Set<string>>(new Set());
  const finishingRef = useRef(false);

  const h5 = isH5Preview();
  const isCloudTournament = Boolean(tournament.cloudId);
  const navTop = useMemo(() => getSafeWindowMetrics().totalTopHeight, []);
  const routeTargetId = useMemo(
    () => extractShareTournamentId(router.params as Record<string, unknown>),
    [router.params]
  );

  useEffect(() => {
    if (router.params?.tab === 'standings') {
      setTab('standings');
    }
  }, [router.params?.tab]);

  useEffect(() => {
    let cancelled = false;
    if (!h5 && routeTargetId && tournament.id !== routeTargetId && tournament.cloudId !== routeTargetId) {
      void fetchTournamentDetail(routeTargetId).then((detail) => {
        if (!cancelled && detail) tournamentStore.hydrateFromCloudDoc(detail);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [h5, routeTargetId, tournament.id, tournament.cloudId]);

  useDidShow(() => {
    if (h5 || finishingRef.current || submittingMatchIdsRef.current.size > 0) return;
    const cloudId = tournamentStore.getState().cloudId || routeTargetId;
    if (!cloudId) return;
    void fetchTournamentDetail(cloudId).then((detail) => {
      if (detail && submittingMatchIdsRef.current.size === 0 && !finishingRef.current) {
        tournamentStore.hydrateFromCloudDoc(detail);
      }
    });
  });

  useEffect(() => {
    setRoundFilter('all');
    failedSyncMatchIdsRef.current.clear();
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

  const syncMatchScoreToCloud = useCallback(async (matchId: string) => {
    if (submittingMatchIdsRef.current.has(matchId)) return;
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

    submittingMatchIdsRef.current.add(matchId);
    tournamentStore.setSyncState('syncing', '同步比分...');
    try {
      const res = await cloudSubmitScore({
        tournamentId: snap.cloudId,
        roundIndex,
        matchIndex,
        scoreA: target.scoreA,
        scoreB: target.scoreB
      });
      if (res.offlineFallback) {
        failedSyncMatchIdsRef.current.delete(matchId);
        tournamentStore.setSyncState('local', 'H5 本地预览');
      } else if (res.ok) {
        failedSyncMatchIdsRef.current.delete(matchId);
        tournamentStore.setSyncState(
          failedSyncMatchIdsRef.current.size > 0 ? 'error' : 'synced',
          failedSyncMatchIdsRef.current.size > 0 ? '仍有比分待重试' : '比分已同步'
        );
      } else {
        failedSyncMatchIdsRef.current.add(matchId);
        const errMsg = res.error || '比分同步失败，请稍后重试';
        tournamentStore.setSyncState('error', '同步异常·点此重试');
        Taro.showToast({ title: errMsg, icon: 'none' });
      }
    } finally {
      submittingMatchIdsRef.current.delete(matchId);
    }
  }, []);

  const handleRetrySync = useCallback(async () => {
    const snap = tournamentStore.getState();
    if (h5 || !snap.cloudId) return;
    const failedIds = Array.from(failedSyncMatchIdsRef.current);
    if (failedIds.length > 0) {
      for (const id of failedIds) {
        await syncMatchScoreToCloud(id);
      }
      return;
    }
    tournamentStore.setSyncState('syncing', '拉取最新赛况...');
    const detail = await fetchTournamentDetail(snap.cloudId);
    if (detail) {
      tournamentStore.hydrateFromCloudDoc(detail);
      tournamentStore.setSyncState('synced', '已同步云端');
      Taro.showToast({ title: '已刷新最新比分', icon: 'none' });
    } else {
      tournamentStore.setSyncState('error', '刷新失败·点此重试');
      Taro.showToast({ title: '网络异常，请稍后重试', icon: 'none' });
    }
  }, [h5, syncMatchScoreToCloud]);

  const handleUpdateScore = useCallback((id: string, dA: number, dB: number) => {
    tournamentStore.updateMatchScore(id, dA, dB);
  }, []);

  const handleSetExactScore = useCallback(
    (id: string, targetA: number, targetB: number, finish: boolean) => {
      if (finish && submittingMatchIdsRef.current.has(id)) return;
      const current = tournamentStore.getState().matches.find((item) => item.id === id);
      if (!current) return;
      const deltaA = targetA - current.scoreA;
      const deltaB = targetB - current.scoreB;
      if (deltaA !== 0 || deltaB !== 0) {
        tournamentStore.updateMatchScore(id, deltaA, deltaB);
      }
      if (finish) {
        const updated = tournamentStore.getState().matches.find((item) => item.id === id);
        if (updated && updated.status !== 'finished') {
          tournamentStore.toggleMatchFinished(id);
        }
        void syncMatchScoreToCloud(id);
      }
    },
    [syncMatchScoreToCloud]
  );

  const handleQuickFinish = useCallback(
    (id: string, winner: 'A' | 'B') => {
      if (submittingMatchIdsRef.current.has(id)) return;
      tournamentStore.quickFinishMatch(id, winner);
      void syncMatchScoreToCloud(id);
    },
    [syncMatchScoreToCloud]
  );

  const handleFinishMatch = useCallback(
    (id: string) => {
      if (submittingMatchIdsRef.current.has(id)) return;
      const current = tournamentStore.getState().matches.find((item) => item.id === id);
      if (!current || current.status === 'finished') return;
      if (current.scoreA === current.scoreB) {
        Taro.showToast({ title: '羽毛球不能平局完赛，请先分出胜负', icon: 'none' });
        return;
      }
      tournamentStore.toggleMatchFinished(id);
      void syncMatchScoreToCloud(id);
    },
    [syncMatchScoreToCloud]
  );

  const handleReopenMatch = useCallback((id: string) => {
    if (submittingMatchIdsRef.current.has(id)) return;
    const current = tournamentStore.getState().matches.find((item) => item.id === id);
    if (!current || current.status !== 'finished') return;
    tournamentStore.toggleMatchFinished(id);
    Taro.showToast({ title: '已重新开启录分', icon: 'none' });
  }, []);

  const handleSwapPartners = useCallback((id: string) => {
    if (tournamentStore.getState().cloudId) {
      Taro.showToast({ title: '云端赛事暂不支持赛中改阵，仅本地草稿可用', icon: 'none' });
      return;
    }
    if (tournamentStore.swapMatchPartners(id)) {
      Taro.showToast({ title: '已互换双方搭档', icon: 'none' });
    }
  }, []);

  const handleSubstitute = useCallback(
    (oldId: string, newId: string, scope: SubstitutionScope, matchId: string) => {
      if (tournamentStore.getState().cloudId) {
        Taro.showToast({ title: '云端赛事暂不支持赛中改阵，仅本地草稿可用', icon: 'none' });
        return;
      }
      const res = tournamentStore.substitutePlayer(oldId, newId, scope, matchId);
      if (res.updatedCount > 0) {
        const skipTip =
          res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 场同场冲突）` : '';
        Taro.showToast({
          title: `已替补更新 ${res.updatedCount} 场${skipTip}`,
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

  const handleCopyReport = () => {
    const text = buildShareReportText(
      tournament,
      standings.length > 0 ? standings : undefined
    );
    copyTextWithToast(text, '战报已复制，可直接发群', 'success');
  };

  const handleFinishTournament = async () => {
    if (finishingRef.current || finishing) return;
    const snap = tournamentStore.getState();
    const total = snap.matches.length;
    const done = snap.matches.filter((m) => m.status === 'finished').length;
    const allFinished = total > 0 && done === total;

    // 云端局全部场次已完赛时，最后一场 submitScore 已自动在云端完赛，避免再调 finishTournament 报 FINISH_RUNNING_ONLY
    if (allFinished && Boolean(snap.cloudId)) {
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
        content: `还有 ${pending} 场未完赛，确认提前结束并归档本场赛事？`,
        confirmText: '确认归档'
      });
      if (!confirmed) return;
    }

    if (!h5 && snap.cloudId) {
      finishingRef.current = true;
      setFinishing(true);
      tournamentStore.setSyncState('syncing', '同步归档中...');
      Taro.showLoading({ title: '归档中...', mask: true });
      try {
        const res = await cloudFinishTournament({ tournamentId: snap.cloudId });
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
      } finally {
        Taro.hideLoading();
        finishingRef.current = false;
        setFinishing(false);
      }
      return;
    }

    tournamentStore.finishTournamentNow();
    Taro.showToast({ title: '已归档至历史战绩', icon: 'success' });
    setTab('standings');
    Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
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

  return (
    <View className='min-h-screen bg-court-bg pb-32'>
      <SafeNavBar title='赛程与录分' showBack />

      <View
        style={{ top: `${navTop}px` }}
        className='sticky z-30 ios-glass-bar px-4 pt-2 pb-2.5 flex flex-col gap-2.5'
      >
        <View className='flex items-center justify-between px-1 gap-2'>
          <Text className='text-[12px] font-semibold text-court-muted truncate tabular-nums'>
            {tournament.modeLabel} · {finishedCount}/{tournament.matches.length} 场 · {tournament.pointsPerGame}分制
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
              <Text>红蓝对抗</Text>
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
                      全部 {tournament.matches.length} 场已完赛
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
                        ? 'bg-brand-500 text-white shadow-card'
                        : 'ios-glass-pill text-court-body'
                    }`}
                  >
                    全部 ({tournament.matches.length})
                  </Text>
                  <Text
                    onClick={() => setRoundFilter('pending')}
                    className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap flex-shrink-0 tap-pill ${
                      roundFilter === 'pending'
                        ? 'bg-brand-500 text-white shadow-card'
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
                  {roundFilter === 'pending' ? '当前全部场次均已完赛' : '暂无对局'}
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
                  isCloudTournament={isCloudTournament}
                  onUpdateScore={handleUpdateScore}
                  onSetExactScore={handleSetExactScore}
                  onQuickFinish={handleQuickFinish}
                  onFinishMatch={handleFinishMatch}
                  onReopenMatch={handleReopenMatch}
                  onSwapPartners={handleSwapPartners}
                  onSubstitute={handleSubstitute}
                />
              ))
            )}

            <View className='flex items-center gap-2.5 pt-1'>
              <AppButton
                variant='secondary'
                size='md'
                className='flex-1'
                onClick={() => {
                  if (isCloudTournament) {
                    Taro.showToast({
                      title: '云端赛事暂不支持赛中改阵，仅本地草稿可用',
                      icon: 'none'
                    });
                    return;
                  }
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
                  variant='secondary'
                  size='md'
                  disabled={finishing}
                  className='w-[116px]'
                  onClick={handleFinishTournament}
                >
                  {finishing ? '归档中...' : '归档本场'}
                </AppButton>
              )}
            </View>
          </View>
        ) : (
          <View className='flex flex-col gap-4 reveal reveal-1'>
            {/* 2-1-3 阶梯式实时领奖台 */}
            <SurfaceCard variant='hero' className='p-4 flex flex-col gap-3'>
              <View className='flex flex-col gap-1'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[14px] font-bold text-court-ink'>实时领奖台</Text>
                  <Text
                    onClick={handleCopyReport}
                    className='px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-[11px] font-bold flex-shrink-0 whitespace-nowrap active:scale-95 transition-transform'
                  >
                    复制战报发群
                  </Text>
                </View>
                <Text
                  className={`block text-[16px] font-extrabold text-court-ink ${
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
                          <Text className='tabular-nums'>{rank}</Text>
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
            {fairness && (
              <SurfaceCard className='p-4 flex flex-col gap-3'>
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
                      className='px-2.5 py-0.5 rounded-full bg-court-soft text-[11px] text-court-muted tabular-nums max-w-full truncate'
                    >
                      {item.player.name} · {item.scheduled}场
                    </Text>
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
    </View>
  );
}
