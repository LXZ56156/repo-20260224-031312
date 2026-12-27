import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Image, ScrollView } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { GenderBadge } from '@/components/GenderBadge';
import {
  AppButton,
  SectionHeader,
  SkeletonCard,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import type { CompletedTournamentSnapshot } from '@/core/performanceStats';
import { buildTournamentPosterData } from '@/core/posterModel';
import { computeSquadTotals, computeStandings } from '@/core/rotation';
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

export default function HistoryDetailPage() {
  const router = useRouter();
  const rawId = router.params?.id ? decodeURIComponent(router.params.id) : '';
  const [snap, setSnap] = useState<CompletedTournamentSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [posterUrl, setPosterUrl] = useState<string>('');
  const [generatingPoster, setGeneratingPoster] = useState(false);
  const [rematching, setRematching] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const item = await fetchCompletedTournamentById(rawId);
      setSnap(item);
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

  const squadTotals = useMemo(
    () => (snap && snap.mode === 'squad_doubles' ? computeSquadTotals(snap.matches) : null),
    [snap]
  );

  const handleRematch = async () => {
    if (!snap || rematching) return;
    setRematching(true);

    if (!isH5Preview() && isShareableCloudId(snap.id)) {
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
        setRematching(false);
      }
    }

    try {
      tournamentStore.cloneTournamentAsDraft(snap);
      Taro.showToast({ title: '已复制名单与赛制', icon: 'none' });
      Taro.navigateTo({ url: '/pages/lobby/index' });
    } finally {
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
    if (!snap || generatingPoster) return;
    setGeneratingPoster(true);
    Taro.showLoading({ title: '生成战报中...' });
    try {
      const finishedMatches = snap.matches.filter((m) => m.status === 'finished').length;
      const posterData = buildTournamentPosterData({
        name: snap.name,
        modeLabel: snap.modeLabel,
        pointsPerGame: snap.pointsPerGame,
        courtCount: snap.courtCount,
        finishedMatches,
        totalMatches: snap.matches.length,
        standings,
        squadTotals,
        updatedAtLabel: snap.updatedAtLabel
      });
      const res = await renderTournamentPosterPng(posterData);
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

  const executeSavePoster = useCallback(async () => {
    if (!posterUrl || !snap) return;
    const res = await savePosterImage(posterUrl, `${snap.name}-战报.png`);
    if (res.ok) {
      Taro.showToast({
        title: isH5Preview() ? '战报长图已开始下载' : '已保存战报图到相册',
        icon: 'success'
      });
      return;
    }

    if (res.code === 'PRIVACY_DENIED' && !isH5Preview()) {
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

    if (res.code === 'AUTH_DENIED' && !isH5Preview()) {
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
  }, [posterUrl, snap]);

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

  return (
    <View className='min-h-screen bg-court-bg pb-32'>
      <SafeNavBar title='战绩详情' showBack />

      <View className='px-5 pt-3 flex flex-col gap-4'>
        {loading ? (
          <View className='flex flex-col gap-3'>
            <SkeletonCard variant='hero' />
            <SkeletonCard variant='list' />
          </View>
        ) : !snap ? (
          <SurfaceCard className='p-5 flex flex-col gap-3'>
            <Text className='block text-[14px] text-court-muted'>
              {loadError || '未找到对应的历史球局'}
            </Text>
            {loadError && (
              <View>
                <AppButton size='md' onClick={() => void loadDetail()}>
                  重新加载
                </AppButton>
              </View>
            )}
          </SurfaceCard>
        ) : (
          <>
            <SurfaceCard variant='hero-dark' className='p-6'>
              <View className='flex items-center justify-between gap-2'>
                <View className='px-2.5 py-0.5 rounded-full bg-brand-50 border border-brand-200/70'>
                  <Text className='text-[11px] font-bold text-brand-700 whitespace-nowrap'>
                    {snap.modeLabel}
                  </Text>
                </View>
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
              <View className='mt-2.5 flex flex-wrap items-center gap-2 text-[12px] text-court-muted tabular-nums'>
                <Text>{snap.players.length} 人参赛</Text>
                <Text>·</Text>
                <Text>{snap.courtCount} 片场地</Text>
                <Text>·</Text>
                <Text>{snap.pointsPerGame} 分制</Text>
                <Text>·</Text>
                <Text>共 {snap.matches.length} 局</Text>
              </View>

              {squadTotals && (
                <View className='mt-4 p-3 rounded-control bg-court-soft flex items-center justify-between'>
                  <View className='flex items-center gap-2'>
                    <Text className='text-[12px] font-bold text-accent-rose'>红队</Text>
                    <Text className='text-[18px] font-black text-court-ink tabular-nums'>
                      {squadTotals.winsA} 胜
                    </Text>
                    <Text className='text-[11px] text-court-muted tabular-nums'>
                      ({squadTotals.pointsA}分)
                    </Text>
                  </View>
                  <Text className='text-[11px] font-extrabold text-court-muted'>VS</Text>
                  <View className='flex items-center gap-2'>
                    <Text className='text-[11px] text-court-muted tabular-nums'>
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

            {/* 完赛领奖台 */}
            {standings.length >= 3 && (
              <SurfaceCard variant='hero' className='p-4 reveal reveal-1'>
                <View className='flex items-center justify-between gap-2 mb-3'>
                  <Text className='text-[15px] font-bold text-court-ink'>完赛领奖台</Text>
                  <View
                    onClick={handleGeneratePoster}
                    className='px-3 py-1 rounded-full bg-brand-50 active:scale-95 transition-transform flex-shrink-0'
                  >
                    <Text className='text-brand-700 text-[12px] font-semibold whitespace-nowrap'>
                      {generatingPoster ? '生成中...' : '生成战报图'}
                    </Text>
                  </View>
                </View>
                <View className='grid grid-cols-3 gap-2 items-end pt-1'>
                  {[standings[1], standings[0], standings[2]].map((row, idx) => {
                    const rank = idx === 1 ? 1 : idx === 0 ? 2 : 3;
                    const diff = row.pointDiff > 0 ? `+${row.pointDiff}` : `${row.pointDiff}`;
                    return (
                      <View
                        key={row.player.id}
                        className={`rounded-control text-center ${
                          rank === 1
                            ? 'bg-brand-50/60 shadow-card px-2.5 py-3.5'
                            : 'bg-court-soft/80 px-2 py-2.5'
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
                        <Text className='block mt-1.5 text-[13px] font-bold text-court-ink truncate'>
                          {row.player.name}
                        </Text>
                        <Text className='block mt-0.5 text-[11px] font-semibold text-court-body tabular-nums whitespace-nowrap'>
                          {row.wins}胜{row.losses}负
                        </Text>
                        <Text
                          className={`block text-[11px] font-bold tabular-nums whitespace-nowrap ${
                            row.pointDiff >= 0 ? 'text-brand-600' : 'text-accent-rose'
                          }`}
                        >
                          {diff} 净胜
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </SurfaceCard>
            )}

            {/* 完整战绩榜 · iOS Inset Grouped List */}
            <View className='flex flex-col gap-2 reveal reveal-2'>
              <SectionHeader title='完整战绩榜' />
              <SurfaceCard className='overflow-hidden'>
                {standings.map((row, idx) => {
                  const diff = row.pointDiff > 0 ? `+${row.pointDiff}` : `${row.pointDiff}`;
                  return (
                    <View
                      key={row.player.id}
                      className={`px-4 py-3 flex items-center justify-between gap-2 ${
                        idx > 0 ? 'border-t border-court-line/60' : ''
                      }`}
                    >
                      <View className='flex items-center gap-2 min-w-0 flex-1'>
                        {idx < 3 ? (
                          <View
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold flex-shrink-0 ${
                              idx === 0
                                ? 'rank-badge-1'
                                : idx === 1
                                ? 'rank-badge-2'
                                : 'rank-badge-3'
                            }`}
                          >
                            <Text>{idx + 1}</Text>
                          </View>
                        ) : (
                          <View className='w-5 flex items-center justify-center flex-shrink-0'>
                            <Text className='text-[12px] font-bold text-court-muted tabular-nums'>
                              {idx + 1}
                            </Text>
                          </View>
                        )}
                        <Text className='text-[14px] font-semibold text-court-ink truncate'>
                          {row.player.name}
                        </Text>
                        <GenderBadge gender={row.player.gender} compact />
                      </View>
                      <View className='flex items-center gap-3 flex-shrink-0 tabular-nums'>
                        <Text className='text-[13px] font-bold text-court-ink'>
                          {row.wins}胜{row.losses}负
                        </Text>
                        <View className='w-[38px] text-right'>
                          <Text
                            className={`text-[12px] font-bold ${
                              row.pointDiff >= 0 ? 'text-brand-600' : 'text-accent-rose'
                            }`}
                          >
                            {diff}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </SurfaceCard>
            </View>

            {/* 赛程比分明细 · 双行竖排 + 居中大号比分 */}
            <View className='flex flex-col gap-2 reveal reveal-3'>
              <SectionHeader title='赛程比分明细' />
              <SurfaceCard className='overflow-hidden'>
                {snap.matches.map((m, idx) => {
                  const aWin = m.scoreA > m.scoreB;
                  const bWin = m.scoreB > m.scoreA;
                  return (
                    <View
                      key={m.id}
                      className={`px-4 py-3.5 flex flex-col gap-2 ${
                        idx > 0 ? 'border-t border-court-line/60' : ''
                      }`}
                    >
                      <View className='flex items-center justify-between text-[11px] text-court-muted tabular-nums'>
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
                            {m.teamA[0].name}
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
                            {m.teamB[0].name}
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
                })}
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
              disabled={rematching}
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

      {posterUrl && (
        <View
          onClick={() => setPosterUrl('')}
          className='fixed inset-0 z-50 bg-black/65 flex flex-col items-center justify-center p-5'
        >
          <View
            onClick={(e) => e.stopPropagation()}
            className='sheet-up w-full max-w-[340px] bg-white rounded-hero p-4 flex flex-col gap-3 shadow-elevated'
          >
            <Text className='block text-[15px] font-bold text-court-ink'>
              高清战报长图预览
            </Text>
            <View className='relative rounded-control overflow-hidden'>
              <ScrollView
                scrollY
                showScrollbar={false}
                className='max-h-[58vh] rounded-control overflow-hidden no-scrollbar'
              >
                <View className='pb-8'>
                  <Image src={posterUrl} mode='widthFix' className='w-full block' />
                </View>
              </ScrollView>
              <View
                className='pointer-events-none absolute left-0 right-0 bottom-0 h-10'
                style={{
                  background:
                    'linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.92) 100%)'
                }}
              />
            </View>
            <View className='flex items-center gap-2.5'>
              <AppButton
                size='md'
                className='flex-1'
                onClick={() => void executeSavePoster()}
              >
                {isH5Preview() ? '保存 PNG 战报图' : '保存到相册'}
              </AppButton>
              <AppButton
                variant='ghost'
                size='md'
                className='w-[96px]'
                onClick={() => setPosterUrl('')}
              >
                完成
              </AppButton>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
