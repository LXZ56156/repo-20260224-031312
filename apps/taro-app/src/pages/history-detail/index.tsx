import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, Image, ScrollView, Text, View } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { History, Image as ImageIcon, RefreshCw, Wallet } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { GenderBadge } from '@/components/GenderBadge';
import {
  AppButton,
  ModalSheet,
  PillTag,
  SectionHeader,
  SkeletonCard,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import type { CompletedTournamentSnapshot } from '@/core/performanceStats';
import { buildTournamentPosterData, type PosterPodiumEntry } from '@/core/posterModel';
import { computeSquadTotals, computeStandings, type PlayerStanding } from '@/core/rotation';
import { buildTournamentSharePayload, isShareableCloudId } from '@/core/shareDefaults';
import { copyTextWithToast } from '@/platform/clipboard';
import {
  cloudCloneTournament,
  fetchCompletedTournamentById,
  fetchTournamentDetail,
  getLastCloudFetchError,
  isH5Preview
} from '@/platform/cloud';
import { renderTournamentPosterPng, savePosterImage } from '@/platform/posterCanvas';
import { buildShareReportText, tournamentStore } from '@/store/tournamentStore';
import { COLORS } from '../../theme/tokens';

const FALLBACK_CANVAS_ID = 'posterFallbackCanvas';

function computeStandingRanks(
  standings: PlayerStanding[]
): Array<{ rank: number; tied: boolean }> {
  const ranks: number[] = [];
  const counts = new Map<number, number>();
  standings.forEach((row, idx) => {
    const prev = idx > 0 ? standings[idx - 1] : null;
    const isTie = Boolean(
      prev &&
        row.wins === prev.wins &&
        row.pointDiff === prev.pointDiff &&
        row.pointsFor === prev.pointsFor
    );
    const rank = isTie ? ranks[idx - 1] : idx + 1;
    ranks.push(rank);
    counts.set(rank, (counts.get(rank) || 0) + 1);
  });
  return ranks.map((rank) => ({
    rank,
    tied: (counts.get(rank) || 0) > 1
  }));
}

function renderPodiumBadge(entry: PosterPodiumEntry) {
  const badgeToneCls =
    entry.rank === 1
      ? 'rank-badge-1'
      : entry.rank === 2
      ? 'rank-badge-2'
      : 'rank-badge-3';

  if (entry.tied) {
    return (
      <View
        className={`mx-auto px-2 h-6 rounded-full inline-flex items-center justify-center ${badgeToneCls}`}
      >
        <Text className='text-[10px] font-extrabold tabular-nums leading-none whitespace-nowrap'>
          并列第{entry.rank}
        </Text>
      </View>
    );
  }

  return (
    <View
      className={`w-6 h-6 mx-auto rounded-full flex items-center justify-center ${badgeToneCls}`}
    >
      <Text className='text-[11px] font-extrabold tabular-nums leading-none'>
        {entry.rank}
      </Text>
    </View>
  );
}

export default function HistoryDetailPage() {
  const router = useRouter();
  const h5 = isH5Preview();
  const rawId = (() => {
    if (!router.params?.id) return '';
    try {
      return decodeURIComponent(String(router.params.id)).trim();
    } catch {
      return String(router.params.id).trim();
    }
  })();
  const [snap, setSnap] = useState<CompletedTournamentSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [posterUrl, setPosterUrl] = useState<string>('');
  const [generatingPoster, setGeneratingPoster] = useState(false);
  const [rematching, setRematching] = useState(false);
  const rematchingRef = useRef(false);
  const [selectedPlayerFilter, setSelectedPlayerFilter] = useState<string>('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setPosterUrl('');
    try {
      const item = await fetchCompletedTournamentById(rawId);
      setSnap(item);
      setSelectedPlayerFilter('');
      if (!item) {
        setLoadError(getLastCloudFetchError());
      }
    } finally {
      setLoading(false);
    }
  }, [rawId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const standings = useMemo(
    () => (snap ? computeStandings(snap.players, snap.matches) : []),
    [snap]
  );

  const standingRanks = useMemo(
    () => computeStandingRanks(standings),
    [standings]
  );

  const squadTotals = useMemo(
    () => (snap && snap.mode === 'squad_doubles' ? computeSquadTotals(snap.matches) : null),
    [snap]
  );

  const finishedMatchesCount = useMemo(
    () => (snap ? snap.matches.filter((m) => m.status === 'finished').length : 0),
    [snap]
  );

  const posterModel = useMemo(() => {
    if (!snap) return null;
    return buildTournamentPosterData({
      name: snap.name,
      modeLabel: snap.modeLabel,
      pointsPerGame: snap.pointsPerGame,
      courtCount: snap.courtCount,
      finishedMatches: finishedMatchesCount,
      totalMatches: snap.matches.length,
      standings,
      squadTotals,
      updatedAtLabel: snap.updatedAtLabel
    });
  }, [snap, finishedMatchesCount, standings, squadTotals]);

  const filterPlayers = useMemo(() => {
    if (!snap) return [];
    if (standings.length > 0) return standings.map((s) => s.player.name);
    return snap.players.map((p) => p.name).filter(Boolean);
  }, [snap, standings]);

  const visibleMatches = useMemo(() => {
    if (!snap) return [];
    if (!selectedPlayerFilter) return snap.matches;
    const target = selectedPlayerFilter.trim().toLowerCase();
    return snap.matches.filter((m) => {
      const names = [
        m.teamA[0]?.name,
        m.teamA[1]?.name,
        m.teamB[0]?.name,
        m.teamB[1]?.name
      ];
      return names.some((n) => String(n || '').trim().toLowerCase() === target);
    });
  }, [snap, selectedPlayerFilter]);

  const handleOpenAA = () => {
    if (!snap) return;
    Taro.navigateTo({
      url: `/pages/aa-calc/index?historyId=${encodeURIComponent(snap.id)}`
    });
  };

  const handleRematch = async () => {
    if (!snap || rematchingRef.current || rematching) return;
    rematchingRef.current = true;
    setRematching(true);

    if (!h5 && isShareableCloudId(snap.id)) {
      Taro.showLoading({ title: '创建新球局中...' });
      try {
        const cloneRes = await cloudCloneTournament(snap.id);
        const newCloudId = String(cloneRes.data?.tournamentId || '').trim();
        if (cloneRes.ok && newCloudId) {
          const detail = await fetchTournamentDetail(newCloudId);
          if (detail) {
            tournamentStore.hydrateFromCloudDoc(detail);
          }
          Taro.hideLoading();
          Taro.navigateTo({
            url: `/pages/lobby/index?id=${encodeURIComponent(newCloudId)}`
          });
          return;
        }
      } catch {
        // fall through to local draft fallback
      } finally {
        Taro.hideLoading();
        rematchingRef.current = false;
        setRematching(false);
      }
    }

    try {
      tournamentStore.cloneTournamentAsDraft(snap);
      Taro.showToast({ title: '已复制名单与赛制', icon: 'none' });
      Taro.navigateTo({ url: '/pages/lobby/index' });
    } finally {
      rematchingRef.current = false;
      setRematching(false);
    }
  };

  const handleCopyReport = () => {
    if (!snap) return;
    const text = buildShareReportText(
      {
        id: snap.id,
        name: snap.name,
        mode: snap.mode,
        modeLabel: snap.modeLabel,
        courtCount: snap.courtCount,
        roundsCount: Math.max(1, ...snap.matches.map((m) => m.round)),
        pointsPerGame: snap.pointsPerGame,
        preferMixedDoubles: true,
        status: 'finished',
        syncStatus: 'local',
        players: snap.players,
        matches: snap.matches,
        updatedAt: snap.finishedAt
      },
      standings
    );
    copyTextWithToast(text, '战报已复制，去微信群发榜吧');
  };

  const handleGeneratePoster = async () => {
    if (!posterModel || generatingPoster) return;
    setGeneratingPoster(true);
    Taro.showLoading({ title: '生成战报中...' });
    try {
      const res = await renderTournamentPosterPng(posterModel, {
        fallbackCanvasId: FALLBACK_CANVAS_ID
      });
      if (!res.ok || !res.dataUrl) {
        Taro.showToast({ title: res.reason || '生成战报图失败', icon: 'none' });
        return;
      }
      setPosterUrl(res.dataUrl);
    } finally {
      Taro.hideLoading();
      setGeneratingPoster(false);
    }
  };

  const handleSharePosterToFriend = () => {
    if (!posterUrl || h5) return;
    const showShareImageMenu = (
      Taro as unknown as {
        showShareImageMenu?: (opts: {
          path: string;
          fail?: () => void;
        }) => void;
      }
    ).showShareImageMenu;

    if (typeof showShareImageMenu !== 'function') {
      Taro.showToast({
        title: '当前微信版本不支持直发，请先保存到相册再发送',
        icon: 'none'
      });
      return;
    }

    try {
      showShareImageMenu({
        path: posterUrl,
        fail: () => {
          Taro.showToast({
            title: '请先保存到相册，再发给好友或微信群',
            icon: 'none'
          });
        }
      });
    } catch {
      Taro.showToast({
        title: '请先保存到相册，再发给好友或微信群',
        icon: 'none'
      });
    }
  };

  const executeSavePoster = useCallback(async () => {
    if (!posterUrl || !snap) return;
    const res = await savePosterImage(posterUrl, `${snap.name}-战报.png`);
    if (res.ok) {
      if (res.longPressHint) {
        Taro.showToast({
          title: res.message || '请长按上方战报图保存至相册',
          icon: 'none',
          duration: 2400
        });
        return;
      }
      Taro.showToast({
        title: h5 ? '战报长图已开始下载' : '已保存战报图到相册',
        icon: 'success'
      });
      return;
    }

    if (res.code === 'PRIVACY_DENIED' && !h5) {
      Taro.showModal({
        title: '需要同意隐私指引',
        content: '请先阅读并同意小程序隐私保护指引，再保存战报图到相册',
        confirmText: '查看隐私指引',
        success: (modalRes) => {
          if (modalRes.confirm) {
            const openPrivacy = (
              Taro as unknown as {
                openPrivacyContract?: (opts?: Record<string, unknown>) => void;
              }
            ).openPrivacyContract;
            openPrivacy?.({});
          }
        }
      });
      return;
    }

    if (res.code === 'AUTH_DENIED' && !h5) {
      Taro.showModal({
        title: '需要相册权限',
        content: '开启相册写入权限后即可一键保存高清战报长图',
        confirmText: '去设置',
        success: async (modalRes) => {
          if (!modalRes.confirm) return;
          try {
            const settingRes = await Taro.openSetting();
            if (settingRes?.authSetting?.['scope.writePhotosAlbum'] === true) {
              const retryRes = await savePosterImage(posterUrl, `${snap.name}-战报.png`);
              if (retryRes.ok) {
                Taro.showToast({ title: '已保存战报图到相册', icon: 'success' });
              } else {
                Taro.showToast({ title: retryRes.reason || '保存失败', icon: 'none' });
              }
            }
          } catch {
            // ignore openSetting cancel
          }
        }
      });
      return;
    }

    Taro.showToast({ title: res.reason || '保存失败', icon: 'none' });
  }, [posterUrl, snap, h5]);

  useShareAppMessage(() => {
    const payload = buildTournamentSharePayload({
      cloudId: snap?.id,
      title: snap?.name,
      status: 'finished',
      playerCount: snap?.players.length
    });
    return {
      title: payload.title,
      path: payload.path
    };
  });

  useShareTimeline(() => {
    const payload = buildTournamentSharePayload({
      cloudId: snap?.id,
      title: snap?.name,
      status: 'finished',
      playerCount: snap?.players.length
    });
    return {
      title: payload.title,
      query: payload.timelineQuery
    };
  });

  const needsOpticalIndent = Boolean(snap && /^[【（]/.test(snap.name.trim()));
  const podium = posterModel?.podium || [];
  const hasLeaderboardData = finishedMatchesCount > 0 && standings.length > 0;
  const showFilterFade = filterPlayers.length > 3;

  // WeApp 端按实际内容行数精准计算战报预览区高度，消除短图下方大面积留白
  const posterRowCount = posterModel?.rows.length || 0;
  const posterScrollVh = Math.min(
    56,
    Math.max(
      30,
      Math.round(
        22 +
          (podium.length > 0 ? 10 : 0) +
          (posterModel?.squadBanner ? 4 : 0) +
          posterRowCount * 3.5
      )
    )
  );
  const posterNeedsScrollHint = posterScrollVh >= 52;

  return (
    <View className='min-h-screen bg-court-bg'>
      <View className='page-depth-content min-h-screen bg-court-bg pb-[124px]'>
      <SafeNavBar title='战绩详情' showBack />

      {/* WeApp 端离屏绘图异常时的 2D Canvas 兜底节点 */}
      {!h5 && (
        <Canvas
          type='2d'
          id={FALLBACK_CANVAS_ID}
          canvasId={FALLBACK_CANVAS_ID}
          style={{
            position: 'fixed',
            left: '-9999px',
            top: '-9999px',
            width: '750px',
            height: '1700px'
          }}
        />
      )}

      <View className='px-5 pt-3 flex flex-col gap-4'>
        {loading ? (
          <View className='flex flex-col gap-3'>
            <SkeletonCard variant='hero' />
            <SkeletonCard variant='list' />
          </View>
        ) : !snap ? (
          <SurfaceCard
            variant='hero-dark'
            className='p-6 flex flex-col items-center text-center gap-4'
          >
            <View className='w-14 h-14 rounded-[18px] bg-brand-50 border border-brand-200/70 flex items-center justify-center'>
              {loadError ? (
                <RefreshCw size={24} color={COLORS.brand[600]} strokeWidth={1.9} />
              ) : (
                <History size={24} color={COLORS.brand[600]} strokeWidth={1.9} />
              )}
            </View>
            <View className='flex flex-col gap-1.5'>
              <Text className='block text-[18px] font-bold text-court-ink'>
                {loadError ? '加载球局战绩失败' : '未找到对应的历史球局'}
              </Text>
              <Text className='block text-[13px] text-court-muted'>
                {loadError || '该球局可能已删除或尚未同步到本地'}
              </Text>
            </View>
            <View className='w-full flex flex-col gap-2.5 pt-1'>
              <AppButton
                variant='primary'
                block
                size='lg'
                primaryCta
                onClick={() => void loadDetail()}
              >
                重新加载
              </AppButton>
              <AppButton
                variant='secondary'
                block
                size='md'
                onClick={() => Taro.reLaunch({ url: '/pages/home/index' })}
              >
                返回首页
              </AppButton>
            </View>
          </SurfaceCard>
        ) : (
          <>
            <SurfaceCard variant='hero-dark' className='p-6'>
              <View className='flex items-center justify-between gap-2'>
                <PillTag size='sm' tone='brand'>
                  {snap.modeLabel}
                </PillTag>
                <Text className='text-[12px] text-court-muted tabular-nums whitespace-nowrap'>
                  {snap.updatedAtLabel}
                </Text>
              </View>
              <Text
                className='block mt-3 text-[22px] font-extrabold text-court-ink tracking-tight'
                style={needsOpticalIndent ? { marginLeft: '-0.45em' } : undefined}
              >
                {snap.name}
              </Text>
              <View className='mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-court-muted tabular-nums'>
                <Text className='whitespace-nowrap'>{`${snap.players.length} 人参赛`}</Text>
                <Text>·</Text>
                <Text className='whitespace-nowrap'>
                  {`${snap.courtCount}片场地 · ${snap.pointsPerGame}分制 · 共 ${snap.matches.length} 局`}
                </Text>
              </View>

              {/* 常驻复盘快捷入口：战报长图 + 本局算 AA */}
              <View className='mt-4 flex items-center gap-2'>
                <PillTag
                  size='md'
                  tone='brand'
                  onClick={handleGeneratePoster}
                >
                  <ImageIcon size={13} color={COLORS.brand[700]} strokeWidth={2} />
                  <Text className='leading-none whitespace-nowrap'>
                    {generatingPoster ? '生成中...' : '生成战报图'}
                  </Text>
                </PillTag>
                <PillTag
                  size='md'
                  tone='blue'
                  onClick={handleOpenAA}
                >
                  <Wallet size={13} color={COLORS.accent.blue} strokeWidth={2} />
                  <Text className='leading-none whitespace-nowrap'>本局算 AA</Text>
                </PillTag>
              </View>

              {squadTotals && (
                <View className='mt-4 p-3 rounded-control bg-court-soft flex items-center justify-between'>
                  <View className='flex items-center gap-2'>
                    <Text className='text-[12px] font-bold text-accent-rose'>红队</Text>
                    <Text className='text-[18px] font-black text-court-ink tabular-nums'>
                      {squadTotals.winsA} 胜
                    </Text>
                    <Text className='text-[11px] text-court-secondary tabular-nums'>
                      ({squadTotals.pointsA}分)
                    </Text>
                  </View>
                  <Text className='text-[11px] font-extrabold text-court-secondary'>VS</Text>
                  <View className='flex items-center gap-2'>
                    <Text className='text-[11px] text-court-secondary tabular-nums'>
                      ({squadTotals.pointsB}分)
                    </Text>
                    <Text className='text-[18px] font-black text-court-ink tabular-nums'>
                      {squadTotals.winsB} 胜
                    </Text>
                    <Text className='text-[12px] font-bold text-accent-blue'>蓝队</Text>
                  </View>
                </View>
              )}
            </SurfaceCard>

            {/* 完赛领奖台：>=3 人经典 2-1-3 阶梯；1~2 人对称居中；0 局完赛自动隐藏 */}
            {podium.length > 0 && (
              <SurfaceCard variant='hero' className='p-4 reveal reveal-1'>
                <View className='flex items-center justify-between gap-2 mb-3'>
                  <Text className='text-[15px] font-bold text-court-ink'>完赛领奖台</Text>
                </View>
                {podium.length >= 3 ? (
                  <View className='grid grid-cols-3 gap-2 items-end pt-1'>
                    {[podium[1], podium[0], podium[2]].map((entry, slotIdx) => {
                      const riseCls =
                        slotIdx === 1
                          ? 'px-2.5 py-4 podium-rise-1'
                          : slotIdx === 0
                          ? 'px-2 py-3 podium-rise-2'
                          : 'px-2 py-2.5 podium-rise-3';
                      const isPositive = !entry.diffLabel.startsWith('-');
                      return (
                        <View
                          key={`${entry.name}_${slotIdx}`}
                          className={`rounded-control text-center bg-white/95 border border-white shadow-card ${riseCls}`}
                        >
                          {renderPodiumBadge(entry)}
                          <Text className='block mt-1.5 text-[13px] font-extrabold text-court-ink truncate'>
                            {entry.name}
                          </Text>
                          <Text className='block mt-0.5 text-[11px] font-semibold text-court-body tabular-nums whitespace-nowrap'>
                            {entry.recordLabel}
                          </Text>
                          <Text
                            className={`block text-[11px] font-bold tabular-nums whitespace-nowrap ${
                              isPositive ? 'text-brand-600' : 'text-court-secondary'
                            }`}
                          >
                            {entry.diffLabel} 净胜
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <View
                    className={
                      podium.length === 1
                        ? 'flex justify-center pt-1'
                        : 'grid grid-cols-2 gap-2.5 pt-1'
                    }
                  >
                    {podium.map((entry, idx) => {
                      const isPositive = !entry.diffLabel.startsWith('-');
                      return (
                        <View
                          key={`${entry.name}_${idx}`}
                          className={`rounded-control text-center bg-white/95 border border-white shadow-card px-3 py-3.5 ${
                            podium.length === 1 ? 'w-full max-w-[180px]' : ''
                          } ${entry.rank === 1 ? 'podium-rise-1' : 'podium-rise-2'}`}
                        >
                          {renderPodiumBadge(entry)}
                          <Text className='block mt-1.5 text-[14px] font-extrabold text-court-ink truncate'>
                            {entry.name}
                          </Text>
                          <Text className='block mt-0.5 text-[12px] font-semibold text-court-body tabular-nums whitespace-nowrap'>
                            {entry.recordLabel}
                          </Text>
                          <Text
                            className={`block text-[12px] font-bold tabular-nums whitespace-nowrap ${
                              isPositive ? 'text-brand-600' : 'text-court-secondary'
                            }`}
                          >
                            {entry.diffLabel} 净胜
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                )}
              </SurfaceCard>
            )}

            {/* 完整战绩榜 · 点击球友联动筛选赛程 */}
            <View className='flex flex-col gap-2 reveal reveal-2'>
              <SectionHeader
                title='完整战绩榜'
                right={
                  selectedPlayerFilter ? (
                    <PillTag
                      size='sm'
                      tone='brand'
                      className='max-w-[160px]'
                      onClick={() => setSelectedPlayerFilter('')}
                    >
                      <Text className='leading-none truncate min-w-0'>
                        {`筛选：${selectedPlayerFilter}`}
                      </Text>
                      <Text className='leading-none flex-shrink-0 whitespace-nowrap'>
                        · 清除
                      </Text>
                    </PillTag>
                  ) : null
                }
              />
              <SurfaceCard className='overflow-hidden p-1 flex flex-col gap-0.5'>
                {!hasLeaderboardData ? (
                  <View className='py-7 px-4 text-center'>
                    <Text className='text-[13px] text-court-muted'>暂无完赛排名数据</Text>
                  </View>
                ) : (
                  standings.map((row, idx) => {
                    const rankMeta = standingRanks[idx] || { rank: idx + 1, tied: false };
                    const diff = row.pointDiff > 0 ? `+${row.pointDiff}` : `${row.pointDiff}`;
                    const isFiltered = selectedPlayerFilter === row.player.name;
                    return (
                      <View
                        key={row.player.id}
                        onClick={() =>
                          setSelectedPlayerFilter((prev) =>
                            prev === row.player.name ? '' : row.player.name
                          )
                        }
                        className={`px-3 py-2.5 rounded-control flex items-center justify-between gap-2 transition-colors ${
                          isFiltered ? 'bg-brand-50/70' : 'active:bg-court-soft/70'
                        }`}
                      >
                        <View className='flex items-center gap-2 min-w-0 flex-1'>
                          {rankMeta.rank <= 3 ? (
                            <View
                              className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${
                                rankMeta.rank === 1
                                  ? 'rank-badge-1'
                                  : rankMeta.rank === 2
                                  ? 'rank-badge-2'
                                  : 'rank-badge-3'
                              }`}
                            >
                              <Text className='text-[10px] font-extrabold tabular-nums leading-none'>
                                {rankMeta.rank}
                              </Text>
                            </View>
                          ) : (
                            <View className='w-5 flex items-center justify-center flex-shrink-0'>
                              <Text className='text-[12px] font-bold text-court-muted tabular-nums'>
                                {rankMeta.rank}
                              </Text>
                            </View>
                          )}
                          <Text
                            className={`text-[14px] font-semibold truncate ${
                              isFiltered ? 'text-brand-700' : 'text-court-ink'
                            }`}
                          >
                            {row.player.name}
                          </Text>
                          {rankMeta.tied && (
                            <View className='px-1.5 py-0.5 rounded-full bg-court-soft flex-shrink-0'>
                              <Text className='text-[11px] font-semibold text-court-secondary leading-none'>
                                并列
                              </Text>
                            </View>
                          )}
                          <GenderBadge gender={row.player.gender} compact />
                        </View>
                        <View className='flex items-center gap-3 flex-shrink-0 tabular-nums'>
                          <Text className='text-[13px] font-bold text-court-ink'>
                            {row.wins}胜{row.losses}负
                          </Text>
                          <View className='w-[38px] text-right'>
                            <Text
                              className={`text-[12px] font-bold ${
                                row.pointDiff >= 0 ? 'text-brand-600' : 'text-court-secondary'
                              }`}
                            >
                              {diff}
                            </Text>
                          </View>
                        </View>
                      </View>
                    );
                  })
                )}
              </SurfaceCard>
            </View>

            {/* 赛程比分明细 · 支持按球友筛选 */}
            <View className='flex flex-col gap-2.5 reveal reveal-3'>
              <SectionHeader
                title='赛程比分明细'
                right={
                  <Text className='text-[12px] font-medium text-court-muted tabular-nums'>
                    {visibleMatches.length} 局
                  </Text>
                }
              />

              {filterPlayers.length > 0 && (
                <ScrollView
                  scrollX
                  enhanced
                  enableFlex
                  showScrollbar={false}
                  className={`w-full whitespace-nowrap no-scrollbar ${
                    showFilterFade ? 'scroll-fade-right' : ''
                  }`}
                >
                  <View
                    className={`inline-flex items-center gap-1.5 pb-0.5 flex-shrink-0 w-max ${
                      showFilterFade ? 'pr-8' : 'pr-1'
                    }`}
                  >
                    <PillTag
                      size='sm'
                      tone='default'
                      active={!selectedPlayerFilter}
                      onClick={() => setSelectedPlayerFilter('')}
                    >
                      全部
                    </PillTag>
                    {filterPlayers.map((name) => (
                      <PillTag
                        key={name}
                        size='sm'
                        tone='default'
                        className='max-w-[120px]'
                        active={selectedPlayerFilter === name}
                        onClick={() =>
                          setSelectedPlayerFilter((prev) => (prev === name ? '' : name))
                        }
                      >
                        <Text className='leading-none truncate min-w-0'>{name}</Text>
                      </PillTag>
                    ))}
                  </View>
                </ScrollView>
              )}

              <SurfaceCard className='overflow-hidden flex flex-col'>
                {visibleMatches.length === 0 ? (
                  <View className='py-6 text-center'>
                    <Text className='text-[13px] text-court-muted'>
                      {selectedPlayerFilter ? '该球友暂无对局记录' : '本局暂无对局记录'}
                    </Text>
                  </View>
                ) : (
                  visibleMatches.map((m, idx) => {
                    const aWin = m.scoreA > m.scoreB;
                    const bWin = m.scoreB > m.scoreA;
                    return (
                      <View
                        key={m.id}
                        className={`px-4 py-3.5 flex flex-col gap-2 ${
                          idx % 2 === 1 ? 'bg-court-soft/55' : ''
                        }`}
                      >
                        <View className='flex items-center justify-between text-[12px] text-court-muted tabular-nums'>
                          <Text>
                            第 {m.round} 轮 · {m.court} 号场
                          </Text>
                          <Text>
                            {m.status === 'finished'
                              ? '已完赛'
                              : m.status === 'canceled'
                              ? '已取消'
                              : '未完赛'}
                          </Text>
                        </View>

                        <View className='grid grid-cols-[1fr_auto_1fr] items-center gap-2.5'>
                          <View className='flex flex-col gap-1 min-w-0'>
                            <Text
                              className={`block text-[13px] truncate ${
                                aWin ? 'font-bold text-court-ink' : 'font-medium text-court-muted'
                              }`}
                            >
                              {m.teamA?.[0]?.name || '待定'}
                            </Text>
                            {m.teamA[1]?.name && (
                              <Text
                                className={`block text-[13px] truncate ${
                                  aWin ? 'font-bold text-court-ink' : 'font-medium text-court-muted'
                                }`}
                              >
                                {m.teamA[1].name}
                              </Text>
                            )}
                          </View>

                          <View className='flex items-center gap-1.5 px-1 flex-shrink-0 tabular-nums'>
                            <Text
                              className={`text-[22px] font-black tracking-tight ${
                                aWin ? 'text-brand-600' : 'text-court-muted'
                              }`}
                            >
                              {m.scoreA}
                            </Text>
                            <Text className='text-[13px] font-bold text-court-muted/50'>:</Text>
                            <Text
                              className={`text-[22px] font-black tracking-tight ${
                                bWin ? 'text-brand-600' : 'text-court-muted'
                              }`}
                            >
                              {m.scoreB}
                            </Text>
                          </View>

                          <View className='flex flex-col gap-1 min-w-0 text-right'>
                            <Text
                              className={`block text-[13px] truncate ${
                                bWin ? 'font-bold text-court-ink' : 'font-medium text-court-muted'
                              }`}
                            >
                              {m.teamB?.[0]?.name || '待定'}
                            </Text>
                            {m.teamB[1]?.name && (
                              <Text
                                className={`block text-[13px] truncate ${
                                  bWin ? 'font-bold text-court-ink' : 'font-medium text-court-muted'
                                }`}
                              >
                                {m.teamB[1].name}
                              </Text>
                            )}
                          </View>
                        </View>
                      </View>
                    );
                  })
                )}
              </SurfaceCard>
            </View>
          </>
        )}
      </View>

      {snap && (
        <StickyActionBar>
          <View className='flex items-center gap-2.5'>
            <AppButton
              variant='primary'
              size='md'
              primaryCta
              loading={rematching}
              className='flex-1'
              onClick={() => void handleRematch()}
            >
              {rematching ? '创建中...' : '一键再来一局'}
            </AppButton>
            <AppButton
              variant='ghost'
              size='md'
              className='flex-1'
              onClick={handleCopyReport}
            >
              复制战报发群
            </AppButton>
          </View>
        </StickyActionBar>
      )}
      </View>

      <ModalSheet
        open={Boolean(posterUrl)}
        onClose={() => setPosterUrl('')}
        title='高清战报长图预览'
        variant='sheet'
        maxWidthClass='max-w-[430px]'
      >
        <View className='flex flex-col gap-3'>
          <View className='relative rounded-control overflow-hidden'>
            {h5 ? (
              <View className='max-h-[58vh] overflow-y-auto rounded-control no-scrollbar'>
                <Image src={posterUrl} mode='widthFix' className='w-full block' />
              </View>
            ) : (
              <ScrollView
                scrollY
                enhanced
                showScrollbar={false}
                style={{ height: `${posterScrollVh}vh` }}
                className='rounded-control overflow-hidden no-scrollbar'
              >
                <View className={posterNeedsScrollHint ? 'pb-4' : ''}>
                  <Image src={posterUrl} mode='widthFix' className='w-full block' />
                </View>
              </ScrollView>
            )}
            {posterNeedsScrollHint && (
              <View
                className='pointer-events-none absolute left-0 right-0 bottom-0 h-7'
                style={{
                  background:
                    'linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.88) 100%)'
                }}
              />
            )}
          </View>
          <View className='flex items-center gap-2'>
            {!h5 && (
              <AppButton
                variant='primary'
                size='md'
                className='flex-1'
                onClick={handleSharePosterToFriend}
              >
                发给好友
              </AppButton>
            )}
            <AppButton
              variant={h5 ? 'primary' : 'secondary'}
              size='md'
              className='flex-1'
              onClick={() => void executeSavePoster()}
            >
              {h5 ? '保存 PNG 战报图' : '保存到相册'}
            </AppButton>
          </View>
        </View>
      </ModalSheet>
    </View>
  );
}
