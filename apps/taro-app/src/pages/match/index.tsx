import { useMemo, useState } from 'react';
import { View, Text, Button, CustomWrapper } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { SyncStatusBadge } from '@/components/SyncStatusBadge';
import {
  computeSquadTotals,
  computeStandings,
  type DoublesMatch,
  type RosterPlayer
} from '@/core/rotation';
import { getBenchPlayersForMatch, type SubstitutionScope } from '@/core/substitution';
import { analyzeScheduleFairness } from '@/core/scheduleFairness';
import { cloudSubmitScore } from '@/platform/cloud';
import {
  buildShareReportText,
  tournamentStore,
  useActiveTournament
} from '@/store/tournamentStore';

function PlayerChip({ player }: { player: RosterPlayer }) {
  const dotCls =
    player.gender === 'female'
      ? 'bg-rose-400'
      : player.gender === 'male'
      ? 'bg-sky-500'
      : 'bg-amber-400';

  return (
    <View className='flex items-center gap-1.5 min-w-0'>
      <View className={`w-2 h-2 rounded-full flex-shrink-0 ${dotCls}`} />
      <Text className='text-[14px] font-bold text-court-ink truncate'>{player.name}</Text>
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
  const isFinished = match.status === 'finished';
  const aWinning = match.scoreA > match.scoreB;
  const bWinning = match.scoreB > match.scoreA;
  const losePts = pointsPerGame === 11 ? 7 : pointsPerGame === 15 ? 11 : 15;
  const benchPlayers = useMemo(
    () => getBenchPlayersForMatch(allPlayers, match),
    [allPlayers, match]
  );
  const onCourtPlayers = [match.teamA[0], match.teamA[1], match.teamB[0], match.teamB[1]];
  const activeOutId = onCourtPlayers.some((p) => p.id === selectedOutId)
    ? selectedOutId
    : (onCourtPlayers[0]?.id || '');

  return (
    <CustomWrapper>
      <View
        className={`bg-white rounded-card p-4 border shadow-sm ${
          match.status === 'playing' ? 'border-brand-500/40' : 'border-court-line'
        }`}
      >
        {/* 顶栏：轮次 + 场地 + 状态 */}
        <View className='flex items-center justify-between mb-3'>
          <View className='flex items-center gap-2'>
            <Text className='px-2 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-bold'>
              {match.court}号场
            </Text>
            <Text className='text-[12px] font-semibold text-court-muted'>
              第 {match.round} 轮
            </Text>
          </View>
          <Text
            onClick={() => onFinishToggle(match.id)}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              isFinished
                ? 'bg-slate-100 text-slate-600 border-slate-200'
                : match.status === 'playing'
                ? 'bg-brand-50 text-brand-700 border-brand-100'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {isFinished ? '已完赛 · 点此修改' : match.status === 'playing' ? '进行中' : '待上场'}
          </Text>
        </View>

        {/* 对阵与大比分 */}
        <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2'>
          <View className='space-y-1.5 min-w-0'>
            <PlayerChip player={match.teamA[0]} />
            <PlayerChip player={match.teamA[1]} />
          </View>

          <View className='flex items-center gap-2 px-3 py-2 rounded-2xl bg-court-bg'>
            <Text
              className={`text-[24px] font-black tabular-nums leading-none ${
                aWinning ? 'text-brand-600' : 'text-court-ink'
              }`}
            >
              {match.scoreA}
            </Text>
            <Text className='text-[14px] font-bold text-slate-400'>:</Text>
            <Text
              className={`text-[24px] font-black tabular-nums leading-none ${
                bWinning ? 'text-brand-600' : 'text-court-ink'
              }`}
            >
              {match.scoreB}
            </Text>
          </View>

          <View className='space-y-1.5 min-w-0 items-end flex flex-col'>
            <PlayerChip player={match.teamB[0]} />
            <PlayerChip player={match.teamB[1]} />
          </View>
        </View>

        {/* 单手快录控制区 */}
        {!isFinished && (
          <View className='mt-3.5 pt-3 border-t border-court-line space-y-2'>
            <View className='flex items-center justify-between gap-1.5'>
              <View className='flex items-center gap-1 flex-shrink-0'>
                <Text
                  onClick={() => onUpdateScore(match.id, -1, 0)}
                  className='w-8 h-8 leading-8 text-center rounded-lg bg-slate-100 text-slate-700 text-[15px] font-bold active:opacity-70'
                >
                  -
                </Text>
                <Text
                  onClick={() => onUpdateScore(match.id, 1, 0)}
                  className='w-10 h-8 leading-8 text-center rounded-lg bg-brand-50 text-brand-700 text-[13px] font-bold border border-brand-100 active:opacity-70'
                >
                  +1
                </Text>
              </View>

              <Text
                onClick={() => onFinishToggle(match.id)}
                className='px-3.5 h-8 leading-8 rounded-lg bg-brand-600 text-white text-[12px] font-bold whitespace-nowrap flex-shrink-0 active:opacity-80'
              >
                结束本场
              </Text>

              <View className='flex items-center gap-1 flex-shrink-0'>
                <Text
                  onClick={() => onUpdateScore(match.id, 0, 1)}
                  className='w-10 h-8 leading-8 text-center rounded-lg bg-brand-50 text-brand-700 text-[13px] font-bold border border-brand-100 active:opacity-70'
                >
                  +1
                </Text>
                <Text
                  onClick={() => onUpdateScore(match.id, 0, -1)}
                  className='w-8 h-8 leading-8 text-center rounded-lg bg-slate-100 text-slate-700 text-[15px] font-bold active:opacity-70'
                >
                  -
                </Text>
              </View>
            </View>

            <View className='flex items-center justify-between gap-1 text-[11px] text-court-muted'>
              <Text
                onClick={() => onQuickFinish(match.id, 'A')}
                className='px-2 py-0.5 rounded bg-slate-100 text-slate-600 active:opacity-70 flex-shrink-0'
              >
                左队 {pointsPerGame}:{losePts} 胜
              </Text>
              <View className='flex items-center gap-1'>
                <Text
                  onClick={() => onSwapPartners(match.id)}
                  className='px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-semibold active:opacity-70'
                >
                  换搭档
                </Text>
                {benchPlayers.length > 0 && (
                  <Text
                    onClick={() => setSubOpen((v) => !v)}
                    className={`px-2 py-0.5 rounded font-semibold active:opacity-70 ${
                      subOpen ? 'bg-slate-900 text-white' : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    替补
                  </Text>
                )}
              </View>
              <Text
                onClick={() => onQuickFinish(match.id, 'B')}
                className='px-2 py-0.5 rounded bg-slate-100 text-slate-600 active:opacity-70 flex-shrink-0'
              >
                右队 {losePts}:{pointsPerGame} 胜
              </Text>
            </View>

            {/* 现场替补换人面板（展开态） */}
            {subOpen && benchPlayers.length > 0 && (
              <View className='mt-2 p-3 rounded-xl bg-slate-50 border border-court-line space-y-2.5'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[11px] font-bold text-court-ink'>现场替补换人</Text>
                  <View className='flex items-center gap-1'>
                    {(['single_match', 'all_unfinished'] as SubstitutionScope[]).map((sc) => (
                      <Text
                        key={sc}
                        onClick={() => setSubScope(sc)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          subScope === sc
                            ? 'bg-slate-900 text-white'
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
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                          activeOutId === p.id
                            ? 'bg-rose-500 text-white border-rose-500'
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
                        className='px-2.5 py-1 rounded-full text-[11px] font-semibold bg-brand-50 text-brand-700 border border-brand-200 active:opacity-70'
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
      </View>
    </CustomWrapper>
  );
}

export default function MatchPage() {
  const tournament = useActiveTournament();
  const [tab, setTab] = useState<'schedule' | 'standings'>('schedule');
  const [roundFilter, setRoundFilter] = useState<'all' | 'pending' | number>('all');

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

    tournamentStore.setSyncState('syncing', '同步比分...');
    void cloudSubmitScore({
      tournamentId: snap.cloudId,
      roundIndex: Math.max(0, target.round - 1),
      matchIndex: Math.max(0, target.court - 1),
      scoreA: target.scoreA,
      scoreB: target.scoreB
    }).then((res) => {
      if (res.offlineFallback) {
        tournamentStore.setSyncState('local', 'H5 本地预览');
      } else if (res.ok) {
        tournamentStore.setSyncState('synced', '比分已同步');
      } else {
        tournamentStore.setSyncState('error', '比分同步失败·已存本地');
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

  return (
    <View className='min-h-screen bg-court-bg pb-24'>
      <SafeNavBar
        title='赛程与现场录分'
        subtitle={`已完成 ${finishedCount} / ${tournament.matches.length} 场 · ${tournament.pointsPerGame}分制`}
        showBack
      />

      <View className='px-4 pt-3 space-y-4'>
        {/* 同步状态与模式信息条 */}
        <View className='flex items-center justify-between px-1'>
          <Text className='text-[12px] font-bold text-court-muted truncate mr-2'>
            {tournament.modeLabel} · {tournament.courtCount} 片场地
          </Text>
          <SyncStatusBadge status={tournament.syncStatus} message={tournament.syncMessage} />
        </View>

        {/* 小队对抗总比分条 */}
        {squadTotals && (
          <View className='bg-white rounded-card p-3.5 border border-court-line flex items-center justify-between'>
            <View className='text-left'>
              <Text className='block text-[11px] font-bold text-rose-600'>红队</Text>
              <Text className='block text-[20px] font-black text-court-ink tabular-nums'>
                {squadTotals.winsA} 胜
              </Text>
              <Text className='block text-[10px] text-court-muted tabular-nums'>
                总得分 {squadTotals.pointsA}
              </Text>
            </View>
            <View className='px-3 py-1 rounded-full bg-court-bg text-[11px] font-bold text-court-muted'>
              红蓝对抗
            </View>
            <View className='text-right'>
              <Text className='block text-[11px] font-bold text-sky-700'>蓝队</Text>
              <Text className='block text-[20px] font-black text-court-ink tabular-nums'>
                {squadTotals.winsB} 胜
              </Text>
              <Text className='block text-[10px] text-court-muted tabular-nums'>
                总得分 {squadTotals.pointsB}
              </Text>
            </View>
          </View>
        )}

        {/* 顶部分段切换器 */}
        <View className='grid grid-cols-2 p-1 rounded-xl bg-white border border-court-line'>
          <Text
            onClick={() => setTab('schedule')}
            className={`text-center py-2 rounded-lg text-[13px] font-bold ${
              tab === 'schedule' ? 'bg-brand-600 text-white' : 'text-court-muted'
            }`}
          >
            现场赛程 ({tournament.matches.length})
          </Text>
          <Text
            onClick={() => setTab('standings')}
            className={`text-center py-2 rounded-lg text-[13px] font-bold ${
              tab === 'standings' ? 'bg-brand-600 text-white' : 'text-court-muted'
            }`}
          >
            实时战绩榜
          </Text>
        </View>

        {tab === 'schedule' ? (
          <View className='space-y-3'>
            {/* 完赛归档横幅 */}
            {tournament.status === 'finished' && (
              <View className='bg-slate-900 text-white rounded-card p-3.5 flex items-center justify-between gap-2'>
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[13px] font-extrabold text-emerald-400'>
                    本场已归档至历史战绩
                  </Text>
                  <Text className='block text-[11px] text-slate-300 mt-0.5'>
                    可随时查看完赛领奖台或发起再来一局
                  </Text>
                </View>
                <Text
                  onClick={() =>
                    Taro.navigateTo({
                      url: `/pages/history-detail/index?id=${encodeURIComponent(tournament.id)}`
                    })
                  }
                  className='px-3 py-1.5 rounded-lg bg-brand-600 text-white text-[12px] font-bold flex-shrink-0'
                >
                  看档案
                </Text>
              </View>
            )}

            {/* 轮次与待录分极速筛选条 */}
            {tournament.matches.length > 0 && (
              <View className='flex flex-wrap items-center gap-1.5'>
                <Text
                  onClick={() => setRoundFilter('all')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    roundFilter === 'all'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-court-muted border-court-line'
                  }`}
                >
                  全部 ({tournament.matches.length})
                </Text>
                <Text
                  onClick={() => setRoundFilter('pending')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    roundFilter === 'pending'
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'bg-white text-court-muted border-court-line'
                  }`}
                >
                  待录分 ({tournament.matches.length - finishedCount})
                </Text>
                {roundNumbers.map((r) => (
                  <Text
                    key={r}
                    onClick={() => setRoundFilter(r)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                      roundFilter === r
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-court-muted border-court-line'
                    }`}
                  >
                    第{r}轮
                  </Text>
                ))}
              </View>
            )}

            {visibleMatches.length === 0 ? (
              <View className='bg-white rounded-card p-6 border border-court-line text-center'>
                <Text className='block text-[14px] font-bold text-court-ink'>
                  {roundFilter === 'pending' ? '当前全部场次均已完赛 🎉' : '暂无对局'}
                </Text>
                <Text className='block mt-1 text-[12px] text-court-muted'>
                  可以点击下方「加赛一轮」继续打，或切换到实时战绩榜发群
                </Text>
              </View>
            ) : (
              visibleMatches.map((m) => (
              <MatchScoreCard
                key={m.id}
                match={m}
                allPlayers={tournament.players}
                pointsPerGame={tournament.pointsPerGame}
                onUpdateScore={(id, dA, dB) => {
                  tournamentStore.updateMatchScore(id, dA, dB);
                  syncMatchScoreToCloud(id);
                }}
                onQuickFinish={(id, winner) => {
                  tournamentStore.quickFinishMatch(id, winner);
                  syncMatchScoreToCloud(id);
                }}
                onFinishToggle={(id) => {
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

            {/* 现场扩展操作：加赛一轮 / 归档本场 */}
            <View className='flex items-center gap-2.5 pt-1'>
              <Button
                className='flex-1 h-[40px] leading-[40px] rounded-xl bg-white text-brand-700 border border-brand-200 text-[13px] font-bold m-0'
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
              </Button>
              {tournament.status !== 'finished' && (
                <Button
                  className='w-[112px] h-[40px] leading-[40px] rounded-xl bg-slate-900 text-white text-[13px] font-bold m-0'
                  onClick={() => {
                    tournamentStore.finishTournamentNow();
                    Taro.showToast({ title: '已归档至历史战绩', icon: 'success' });
                  }}
                >
                  归档本场
                </Button>
              )}
            </View>
          </View>
        ) : (
          <View className='space-y-3'>
            {/* 战报领奖台卡 + 一键发群 */}
            <View className='bg-slate-900 rounded-hero p-4 text-white space-y-3'>
              <View className='flex items-center justify-between gap-2'>
                <View className='min-w-0'>
                  <Text className='block text-[11px] font-bold text-brand-500 uppercase tracking-wider'>
                    LIVE PODIUM
                  </Text>
                  <Text className='block text-[16px] font-extrabold truncate mt-0.5'>
                    {tournament.name}
                  </Text>
                </View>
                <Text
                  onClick={handleCopyReport}
                  className='px-3 py-1.5 rounded-full bg-brand-600 text-white text-[11px] font-bold flex-shrink-0 active:opacity-80'
                >
                  复制战报发群
                </Text>
              </View>

              {topThree.length > 0 && (
                <View className='grid grid-cols-3 gap-2 pt-1'>
                  {topThree.map((row, idx) => (
                    <View
                      key={row.player.id}
                      className='rounded-xl bg-slate-800/90 p-2.5 text-center border border-slate-700/80'
                    >
                      <Text className='block text-[11px] font-bold text-amber-400'>
                        {idx === 0 ? 'MVP #1' : idx === 1 ? '亚军 #2' : '季军 #3'}
                      </Text>
                      <Text className='block text-[14px] font-extrabold text-white truncate mt-1'>
                        {row.player.name}
                      </Text>
                      <Text className='block text-[11px] text-slate-300 mt-0.5 tabular-nums'>
                        {row.wins}胜{row.losses}负 ({row.pointDiff >= 0 ? `+${row.pointDiff}` : row.pointDiff})
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* 完整战绩表 */}
            <View className='bg-white rounded-card border border-court-line overflow-hidden'>
              <View className='grid grid-cols-[44px_1fr_64px_64px] px-4 py-2.5 bg-slate-50 border-b border-court-line text-[11px] font-bold text-court-muted'>
                <Text>排名</Text>
                <Text>球友</Text>
                <Text className='text-right'>胜-负</Text>
                <Text className='text-right'>净胜分</Text>
              </View>
              {standings.map((row, idx) => (
                <View
                  key={row.player.id}
                  className='grid grid-cols-[44px_1fr_64px_64px] items-center px-4 py-3 border-b border-court-line last:border-b-0'
                >
                  <Text
                    className={`text-[14px] font-black ${
                      idx === 0
                        ? 'text-amber-500'
                        : idx === 1
                        ? 'text-slate-500'
                        : idx === 2
                        ? 'text-orange-500'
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
                    className={`text-right text-[13px] font-bold tabular-nums ${
                      row.pointDiff > 0
                        ? 'text-brand-600'
                        : row.pointDiff < 0
                        ? 'text-rose-500'
                        : 'text-court-muted'
                    }`}
                  >
                    {row.pointDiff > 0 ? `+${row.pointDiff}` : row.pointDiff}
                  </Text>
                </View>
              ))}
            </View>

            {/* 排阵公平度与上场均衡体检 */}
            <View className='bg-white rounded-card p-4 border border-court-line space-y-3'>
              <View className='flex items-center justify-between gap-2'>
                <Text className='text-[14px] font-bold text-court-ink'>排阵公平度体检</Text>
                <Text
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    fairness.fairnessGrade === '极佳'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : fairness.fairnessGrade === '良好'
                      ? 'bg-sky-50 text-sky-700 border-sky-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}
                >
                  均衡度：{fairness.fairnessGrade}
                </Text>
              </View>
              <View className='grid grid-cols-3 gap-2 text-center'>
                <View className='p-2.5 rounded-xl bg-slate-50 border border-slate-100'>
                  <Text className='block text-[10px] text-court-muted'>出场极差</Text>
                  <Text className='block mt-0.5 text-[15px] font-extrabold text-court-ink tabular-nums'>
                    ±{fairness.loadGap} 场
                  </Text>
                </View>
                <View className='p-2.5 rounded-xl bg-slate-50 border border-slate-100'>
                  <Text className='block text-[10px] text-court-muted'>最高连打</Text>
                  <Text className='block mt-0.5 text-[15px] font-extrabold text-court-ink tabular-nums'>
                    {fairness.maxConsecutiveRounds} 轮
                  </Text>
                </View>
                <View className='p-2.5 rounded-xl bg-slate-50 border border-slate-100'>
                  <Text className='block text-[10px] text-court-muted'>重复搭档</Text>
                  <Text className='block mt-0.5 text-[15px] font-extrabold text-court-ink tabular-nums'>
                    {fairness.repeatedPartnerCount} 次
                  </Text>
                </View>
              </View>
              <View className='flex flex-wrap gap-1.5'>
                {fairness.playerLoads.map((item) => (
                  <Text
                    key={item.player.id}
                    className='px-2 py-0.5 rounded-full bg-court-bg text-[11px] text-court-muted tabular-nums'
                  >
                    {item.player.name} · {item.scheduled}场
                  </Text>
                ))}
              </View>
            </View>
          </View>
        )}
      </View>

      {/* 底部快捷跳转 */}
      <View className='fixed bottom-0 left-0 right-0 z-20 bg-white/95 border-t border-court-line px-4 py-3 flex items-center gap-2.5'>
        <Button
          onClick={() => Taro.navigateTo({ url: '/pages/lobby/index' })}
          className='flex-1 h-[42px] leading-[42px] rounded-xl bg-court-bg text-court-ink text-[14px] font-bold m-0'
        >
          调整名单
        </Button>
        <Button
          onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
          className='flex-1 h-[42px] leading-[42px] rounded-xl bg-brand-600 text-white text-[14px] font-bold m-0'
        >
          赛后算 AA
        </Button>
      </View>
    </View>
  );
}
