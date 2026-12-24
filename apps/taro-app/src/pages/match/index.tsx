import { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, CustomWrapper } from '@tarojs/components';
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
import {
  cloudFinishTournament,
  cloudSubmitScore,
  fetchTournamentDetail,
  isH5Preview
} from '@/platform/cloud';
import {
  buildShareReportText,
  tournamentStore,
  useActiveTournament
} from '@/store/tournamentStore';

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

function PlayerChip({ player, align = 'left' }: { player?: RosterPlayer; align?: 'left' | 'right' }) {
  if (!player || !player.name) return null;
  const dotCls =
    player.gender === 'female'
      ? 'bg-accent-rose'
      : player.gender === 'male'
      ? 'bg-accent-blue'
      : 'bg-accent-amber';

  return (
    <View className={`flex items-center gap-1.5 min-w-0 ${align === 'right' ? 'justify-end' : ''}`}>
      {align === 'left' && <View className={`w-2 h-2 rounded-full flex-shrink-0 ${dotCls}`} />}
      <Text className='text-[14px] font-extrabold text-court-ink truncate'>{player.name}</Text>
      {align === 'right' && <View className={`w-2 h-2 rounded-full flex-shrink-0 ${dotCls}`} />}
    </View>
  );
}

interface MatchCardProps {
  match: DoublesMatch;
  allPlayers: RosterPlayer[];
  pointsPerGame: 11 | 15 | 21;
  onUpdateScore: (id: string, deltaA: number, deltaB: number) => void;
  onQuickFinish: (id: string, winner: 'A' | 'B') => void;
  onFinishToggle: (id: string) => void;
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
  allPlayers,
  pointsPerGame,
  onUpdateScore,
  onQuickFinish,
  onFinishToggle,
  onSwapPartners,
  onSubstitute
}: MatchCardProps) {
  const [subOpen, setSubOpen] = useState(false);
  const [selectedOutId, setSelectedOutId] = useState<string>('');
  const [subScope, setSubScope] = useState<SubstitutionScope>('single_match');
  const [bumpA, setBumpA] = useState(0);
  const [bumpB, setBumpB] = useState(0);
  const isFinished = match.status === 'finished';
  const aWinning = match.scoreA > match.scoreB;
  const bWinning = match.scoreB > match.scoreA;
  const losePts = pointsPerGame === 11 ? 7 : pointsPerGame === 15 ? 11 : 15;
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

  return (
    <CustomWrapper>
      <SurfaceCard
        variant={match.status === 'playing' ? 'elevated' : 'default'}
        className='p-4'
      >
        {/* 顶栏：场地徽章 + 轮次 + 状态 */}
        <View className='flex items-center justify-between mb-3.5'>
          <View className='flex items-center gap-2'>
            <Text className='px-2.5 py-0.5 rounded-md bg-brand-50 text-brand-700 border border-brand-200/80 text-[11px] font-extrabold tabular-nums'>
              {match.court}号场
            </Text>
            <Text className='text-[12px] font-bold text-court-muted tabular-nums'>
              第 {match.round} 轮
            </Text>
          </View>
          <View
            onClick={() => onFinishToggle(match.id)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap active:scale-95 transition-transform ${
              isFinished
                ? 'bg-court-soft text-court-muted border-court-line'
                : match.status === 'playing'
                ? 'bg-brand-50 text-brand-700 border-brand-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {match.status === 'playing' && !isFinished && (
              <View className='w-1.5 h-1.5 rounded-full bg-brand-500 live-dot' />
            )}
            <Text>{isFinished ? '已完赛 · 点此修改' : match.status === 'playing' ? '激战中' : '待上场'}</Text>
          </View>
        </View>

        {/* 专业球场记分牌 */}
        <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2'>
          <View className='space-y-1.5 min-w-0'>
            <PlayerChip player={match.teamA[0]} align='left' />
            <PlayerChip player={match.teamA[1]} align='left' />
          </View>

          <View
            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-2xl border transition-colors ${
              match.status === 'playing'
                ? 'bg-brand-50/60 border-brand-200'
                : 'bg-court-soft border-court-line'
            }`}
          >
            <Text
              key={`a-${bumpA}`}
              className={`text-[30px] font-black tabular-nums leading-none ${
                bumpA > 0 ? 'score-bump' : ''
              } ${aWinning ? 'text-brand-600' : 'text-court-ink'}`}
            >
              {match.scoreA}
            </Text>
            <Text className='text-[16px] font-black text-court-muted/50'>:</Text>
            <Text
              key={`b-${bumpB}`}
              className={`text-[30px] font-black tabular-nums leading-none ${
                bumpB > 0 ? 'score-bump' : ''
              } ${bWinning ? 'text-brand-600' : 'text-court-ink'}`}
            >
              {match.scoreB}
            </Text>
          </View>

          <View className='space-y-1.5 min-w-0'>
            <PlayerChip player={match.teamB[0]} align='right' />
            <PlayerChip player={match.teamB[1]} align='right' />
          </View>
        </View>

        {/* 单手盲操大热区录分控制区 */}
        {!isFinished && (
          <View className='mt-4 pt-3.5 border-t border-court-line/80 space-y-2.5'>
            <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2'>
              <View className='flex items-center gap-1.5 min-w-0'>
                <Text
                  onClick={() => {
                    triggerLightHaptic();
                    setBumpA((n) => n + 1);
                    onUpdateScore(match.id, -1, 0);
                  }}
                  className='flex-1 h-[40px] leading-[38px] text-center rounded-control bg-court-soft text-court-ink text-[16px] font-extrabold border border-court-line active:scale-95 transition-transform'
                >
                  -
                </Text>
                <Text
                  onClick={() => {
                    triggerLightHaptic();
                    setBumpA((n) => n + 1);
                    onUpdateScore(match.id, 1, 0);
                  }}
                  className='flex-1 h-[40px] leading-[38px] text-center rounded-control bg-brand-50 text-brand-700 text-[14px] font-black border border-brand-200 active:scale-95 transition-transform'
                >
                  +1
                </Text>
              </View>

              <Text
                onClick={() => {
                  triggerLightHaptic();
                  onFinishToggle(match.id);
                }}
                className='app-btn-primary px-3.5 h-[40px] leading-[40px] rounded-control text-[13px] font-extrabold whitespace-nowrap active:scale-95 transition-transform'
              >
                结束本场
              </Text>

              <View className='flex items-center gap-1.5 min-w-0'>
                <Text
                  onClick={() => {
                    triggerLightHaptic();
                    setBumpB((n) => n + 1);
                    onUpdateScore(match.id, 0, 1);
                  }}
                  className='flex-1 h-[40px] leading-[38px] text-center rounded-control bg-brand-50 text-brand-700 text-[14px] font-black border border-brand-200 active:scale-95 transition-transform'
                >
                  +1
                </Text>
                <Text
                  onClick={() => {
                    triggerLightHaptic();
                    setBumpB((n) => n + 1);
                    onUpdateScore(match.id, 0, -1);
                  }}
                  className='flex-1 h-[40px] leading-[38px] text-center rounded-control bg-court-soft text-court-ink text-[16px] font-extrabold border border-court-line active:scale-95 transition-transform'
                >
                  -
                </Text>
              </View>
            </View>

            <View className='grid grid-cols-2 gap-2 text-[11px]'>
              <Text
                onClick={() => onQuickFinish(match.id, 'A')}
                className='py-1.5 text-center rounded-lg bg-court-soft text-court-body border border-court-line font-semibold active:opacity-70 tabular-nums whitespace-nowrap'
              >
                左队 {pointsPerGame}:{losePts} 速结
              </Text>
              <Text
                onClick={() => onQuickFinish(match.id, 'B')}
                className='py-1.5 text-center rounded-lg bg-court-soft text-court-body border border-court-line font-semibold active:opacity-70 tabular-nums whitespace-nowrap'
              >
                右队 {losePts}:{pointsPerGame} 速结
              </Text>
            </View>

            <View className='flex items-center justify-end gap-2 text-[11px]'>
              <Text
                onClick={() => onSwapPartners(match.id)}
                className='px-3 py-1 rounded-full bg-blue-50 text-accent-blue border border-blue-200 font-bold active:opacity-70 whitespace-nowrap'
              >
                换搭档
              </Text>
              {benchPlayers.length > 0 && (
                <Text
                  onClick={() => setSubOpen((v) => !v)}
                  className={`px-3 py-1 rounded-full border font-bold active:opacity-70 whitespace-nowrap ${
                    subOpen
                      ? 'bg-court-ink text-white border-court-ink'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}
                >
                  替补
                </Text>
              )}
            </View>

            {subOpen && benchPlayers.length > 0 && (
              <View className='sheet-up mt-2 p-3 rounded-control bg-court-soft border border-court-line space-y-2.5'>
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
                            : 'bg-white text-court-muted border border-court-line'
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
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                          activeOutId === p.id
                            ? 'bg-accent-rose text-white border-accent-rose'
                            : 'bg-white text-court-ink border-court-line'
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
                        className='px-2.5 py-1 rounded-full text-[11px] font-bold bg-brand-50 text-brand-700 border border-brand-200 active:opacity-70'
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
  const topThree = standings.slice(0, 3);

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
    Taro.setClipboardData({
      data: text,
      success: () => Taro.showToast({ title: '战报已复制，可直接发群', icon: 'success' })
    });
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
    <View className='min-h-screen bg-court-bg pb-28'>
      <SafeNavBar
        title='赛程与现场录分'
        subtitle={`已完成 ${finishedCount} / ${tournament.matches.length} 场 · ${tournament.pointsPerGame}分制`}
        showBack
      />

      <View className='px-4 pt-3.5 space-y-4'>
        <View className='flex items-center justify-between px-1'>
          <Text className='text-[12px] font-bold text-court-muted truncate mr-2 tabular-nums'>
            {tournament.modeLabel} · {tournament.courtCount} 片场地
          </Text>
          <SyncStatusBadge status={tournament.syncStatus} message={tournament.syncMessage} />
        </View>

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
            <View className='px-3 py-1 rounded-full bg-court-soft border border-court-line text-[11px] font-extrabold text-court-muted'>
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

        <SegmentTabs
          value={tab}
          onChange={setTab}
          options={[
            { key: 'schedule', label: `现场赛程 (${tournament.matches.length})` },
            { key: 'standings', label: '实时战绩榜' }
          ]}
        />

        {tab === 'schedule' ? (
          <View className='space-y-3'>
            {tournament.status === 'finished' && (
              <SurfaceCard variant='hero' className='p-3.5 flex items-center justify-between gap-2 reveal reveal-1'>
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[13px] font-extrabold text-brand-700'>
                    本场已归档至历史战绩
                  </Text>
                  <Text className='block text-[11px] text-court-muted mt-0.5'>
                    可随时查看完赛领奖台或发起再来一局
                  </Text>
                </View>
                <Text
                  onClick={() =>
                    Taro.navigateTo({
                      url: `/pages/history-detail/index?id=${encodeURIComponent(tournament.id)}`
                    })
                  }
                  className='px-3 py-1.5 rounded-full bg-brand-500 text-white text-[12px] font-bold flex-shrink-0 whitespace-nowrap shadow-card active:scale-95 transition-transform'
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
                className='w-full whitespace-nowrap no-scrollbar'
              >
                <View className='inline-flex items-center gap-1.5 pr-4 pb-0.5'>
                  <Text
                    onClick={() => setRoundFilter('all')}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold border whitespace-nowrap flex-shrink-0 transition-all duration-150 ${
                      roundFilter === 'all'
                        ? 'bg-brand-500 text-white border-brand-500 shadow-card'
                        : 'bg-white text-court-muted border-court-line'
                    }`}
                  >
                    全部 ({tournament.matches.length})
                  </Text>
                  <Text
                    onClick={() => setRoundFilter('pending')}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold border whitespace-nowrap flex-shrink-0 transition-all duration-150 ${
                      roundFilter === 'pending'
                        ? 'bg-brand-500 text-white border-brand-500 shadow-card'
                        : 'bg-white text-court-muted border-court-line'
                    }`}
                  >
                    待录分 ({tournament.matches.length - finishedCount})
                  </Text>
                  {roundNumbers.map((r) => (
                    <Text
                      key={r}
                      onClick={() => setRoundFilter(r)}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold border whitespace-nowrap flex-shrink-0 transition-all duration-150 ${
                        roundFilter === r
                          ? 'bg-brand-500 text-white border-brand-500 shadow-card'
                          : 'bg-white text-court-muted border-court-line'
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
                <Text className='block mt-1 text-[12px] text-court-muted'>
                  可以点击下方「加赛一轮」继续打，或切换到实时战绩榜发群
                </Text>
              </SurfaceCard>
            ) : (
              visibleMatches.map((m) => (
                <MatchScoreCard
                  key={m.id}
                  match={m}
                  allPlayers={tournament.players}
                  pointsPerGame={tournament.pointsPerGame}
                  onUpdateScore={(id, dA, dB) => {
                    tournamentStore.updateMatchScore(id, dA, dB);
                  }}
                  onQuickFinish={(id, winner) => {
                    tournamentStore.quickFinishMatch(id, winner);
                    syncMatchScoreToCloud(id);
                  }}
                  onFinishToggle={(id) => {
                    const current = tournamentStore
                      .getState()
                      .matches.find((item) => item.id === id);
                    if (current && current.status !== 'finished' && current.scoreA === current.scoreB) {
                      Taro.showToast({ title: '请先录入胜负分（不能平局完赛）', icon: 'none' });
                      return;
                    }
                    tournamentStore.toggleMatchFinished(id);
                    syncMatchScoreToCloud(id);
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
          <View className='space-y-3.5 reveal reveal-1'>
            {/* 轻专业玉绿实时领奖台 */}
            <SurfaceCard variant='hero' className='p-4 space-y-3'>
              <View className='space-y-1'>
                <View className='flex items-center justify-between gap-2'>
                  <View className='flex items-center gap-1.5'>
                    <View className='w-1 h-3.5 rounded-full bg-brand-500' />
                    <Text className='text-[12px] font-bold text-brand-700'>实时领奖台</Text>
                  </View>
                  <Text
                    onClick={handleCopyReport}
                    className='app-btn-primary px-3 py-1 rounded-full text-[11px] font-bold flex-shrink-0 whitespace-nowrap active:scale-95 transition-transform'
                  >
                    复制战报发群
                  </Text>
                </View>
                <Text className='block text-[17px] font-extrabold text-court-ink leading-snug'>
                  {tournament.name}
                </Text>
              </View>

              {topThree.length > 0 && (
                <View className='grid grid-cols-3 gap-2 pt-1'>
                  {topThree.map((row, idx) => {
                    const diff = row.pointDiff >= 0 ? `+${row.pointDiff}` : `${row.pointDiff}`;
                    return (
                      <View
                        key={row.player.id}
                        className={`rounded-control p-2.5 text-center border ${
                          idx === 0
                            ? 'bg-white border-amber-300 shadow-card'
                            : 'bg-white/90 border-court-line'
                        }`}
                      >
                        <View
                          className={`w-6 h-6 mx-auto rounded-full flex items-center justify-center text-[11px] font-extrabold ${
                            idx === 0
                              ? 'rank-badge-1'
                              : idx === 1
                              ? 'rank-badge-2'
                              : 'rank-badge-3'
                          }`}
                        >
                          <Text>{idx + 1}</Text>
                        </View>
                        <Text className='block text-[13px] font-extrabold text-court-ink truncate mt-1.5'>
                          {row.player.name}
                        </Text>
                        <Text className='block text-[11px] font-semibold text-court-body mt-0.5 tabular-nums whitespace-nowrap'>
                          {row.wins}胜{row.losses}负
                        </Text>
                        <Text
                          className={`block text-[11px] font-extrabold tabular-nums whitespace-nowrap ${
                            row.pointDiff >= 0 ? 'text-brand-600' : 'text-accent-rose'
                          }`}
                        >
                          {diff} 净胜
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </SurfaceCard>

            {/* 完整战绩表 */}
            <SurfaceCard className='overflow-hidden'>
              <View className='grid grid-cols-[44px_1fr_64px_64px] px-4 py-2.5 bg-court-soft border-b border-court-line text-[11px] font-bold text-court-muted'>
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
                    {row.pointDiff > 0 ? `+${row.pointDiff}` : row.pointDiff}
                  </Text>
                </View>
              ))}
            </SurfaceCard>

            {/* 排阵公平度体检 */}
            <SurfaceCard className='p-4 space-y-3'>
              <View className='flex items-center justify-between gap-2'>
                <Text className='text-[14px] font-extrabold text-court-ink'>排阵公平度体检</Text>
                <Text
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                    fairness.fairnessGrade === '极佳'
                      ? 'bg-brand-50 text-brand-700 border-brand-200'
                      : fairness.fairnessGrade === '良好'
                      ? 'bg-blue-50 text-accent-blue border-blue-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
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
