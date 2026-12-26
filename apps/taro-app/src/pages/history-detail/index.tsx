import { useEffect, useMemo, useState } from 'react';
import { View, Text, Image, ScrollView } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro';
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
import { copyTextWithToast } from '@/platform/clipboard';
import { fetchCompletedTournamentById, isH5Preview } from '@/platform/cloud';
import { renderTournamentPosterPng, savePosterImage } from '@/platform/posterCanvas';
import { buildShareReportText, tournamentStore } from '@/store/tournamentStore';

export default function HistoryDetailPage() {
  const router = useRouter();
  const rawId = router.params?.id ? decodeURIComponent(router.params.id) : '';
  const [snap, setSnap] = useState<CompletedTournamentSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [posterUrl, setPosterUrl] = useState<string>('');
  const [generatingPoster, setGeneratingPoster] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchCompletedTournamentById(rawId)
      .then((item) => {
        if (alive) setSnap(item);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [rawId]);

  const standings = useMemo(
    () => (snap ? computeStandings(snap.players, snap.matches) : []),
    [snap]
  );

  const squadTotals = useMemo(
    () => (snap && snap.mode === 'squad_doubles' ? computeSquadTotals(snap.matches) : null),
    [snap]
  );

  const handleRematch = () => {
    if (!snap) return;
    tournamentStore.cloneTournamentAsDraft(snap);
    Taro.showToast({ title: '已复制名单与赛制', icon: 'none' });
    Taro.navigateTo({ url: '/pages/lobby/index' });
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
      setGeneratingPoster(false);
    }
  };

  const handleDownloadPoster = async () => {
    if (!posterUrl || !snap) return;
    const res = await savePosterImage(posterUrl, `${snap.name}-战报.png`);
    if (res.ok) {
      Taro.showToast({
        title: isH5Preview() ? '战报长图已开始下载' : '已保存战报图到相册',
        icon: 'success'
      });
      return;
    }
    if (res.reason?.includes('相册') && !isH5Preview()) {
      Taro.showModal({
        title: '需要相册权限',
        content: '开启相册写入权限后即可一键保存高清战报长图',
        confirmText: '去设置',
        success: (modalRes) => {
          if (modalRes.confirm) {
            void Taro.openSetting();
          }
        }
      });
      return;
    }
    Taro.showToast({ title: res.reason || '保存失败', icon: 'none' });
  };

  useShareAppMessage(() => ({
    title: snap ? `${snap.name} · 完赛战报榜` : '羽球轮转助手 · 完赛战报榜',
    path: snap
      ? `/pages/history-detail/index?id=${encodeURIComponent(snap.id)}`
      : '/pages/home/index'
  }));

  return (
    <View className='min-h-screen bg-court-bg pb-32'>
      <SafeNavBar title='战绩详情' showBack />

      <View className='px-5 pt-3 flex flex-col gap-4'>
        {loading ? (
          <View className='space-y-3'>
            <SkeletonCard variant='hero' />
            <SkeletonCard variant='list' />
          </View>
        ) : !snap ? (
          <SurfaceCard className='p-5'>
            <Text className='text-[14px] text-court-muted'>未找到对应的历史球局</Text>
          </SurfaceCard>
        ) : (
          <>
            <SurfaceCard variant='hero-dark' className='p-6'>
              <View className='flex items-center justify-between gap-2'>
                <Text className='text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200/70 whitespace-nowrap'>
                  {snap.modeLabel}
                </Text>
                <Text className='text-[12px] text-court-muted tabular-nums whitespace-nowrap'>
                  {snap.updatedAtLabel}
                </Text>
              </View>
              <Text className='block mt-3 text-[22px] font-extrabold text-court-ink leading-snug tracking-tight'>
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
                  <Text className='text-[15px] font-bold text-court-ink'>
                    完赛领奖台
                  </Text>
                  <Text
                    onClick={handleGeneratePoster}
                    className='px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-[12px] font-semibold active:scale-95 transition-transform flex-shrink-0 whitespace-nowrap'
                  >
                    生成战报图
                  </Text>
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
            <View className='space-y-2 reveal reveal-2'>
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
                          <Text className='w-5 text-center text-[12px] font-bold text-court-muted tabular-nums flex-shrink-0'>
                            {idx + 1}
                          </Text>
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
                        <Text
                          className={`w-[38px] text-right text-[12px] font-bold ${
                            row.pointDiff >= 0 ? 'text-brand-600' : 'text-accent-rose'
                          }`}
                        >
                          {diff}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </SurfaceCard>
            </View>

            {/* 赛程比分明细 · 双行竖排 + 居中大号比分 */}
            <View className='space-y-2 reveal reveal-3'>
              <SectionHeader title='赛程比分明细' />
              <SurfaceCard className='overflow-hidden'>
                {snap.matches.map((m, idx) => {
                  const aWin = m.scoreA > m.scoreB;
                  const bWin = m.scoreB > m.scoreA;
                  return (
                    <View
                      key={m.id}
                      className={`px-4 py-3.5 space-y-2 ${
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
                        <View className='space-y-1 min-w-0'>
                          <Text
                            className={`block text-[13px] leading-tight truncate ${
                              aWin ? 'font-bold text-court-ink' : 'font-medium text-court-muted'
                            }`}
                          >
                            {m.teamA[0].name}
                          </Text>
                          {m.teamA[1]?.name && (
                            <Text
                              className={`block text-[13px] leading-tight truncate ${
                                aWin ? 'font-bold text-court-ink' : 'font-medium text-court-muted'
                              }`}
                            >
                              {m.teamA[1].name}
                            </Text>
                          )}
                        </View>

                        <View className='flex items-center gap-1.5 px-1 flex-shrink-0 tabular-nums'>
                          <Text
                            className={`text-[22px] font-black leading-none tracking-tight ${
                              aWin ? 'text-brand-600' : 'text-court-muted'
                            }`}
                          >
                            {m.scoreA}
                          </Text>
                          <Text className='text-[13px] font-bold text-court-muted/50'>:</Text>
                          <Text
                            className={`text-[22px] font-black leading-none tracking-tight ${
                              bWin ? 'text-brand-600' : 'text-court-muted'
                            }`}
                          >
                            {m.scoreB}
                          </Text>
                        </View>

                        <View className='space-y-1 min-w-0 text-right'>
                          <Text
                            className={`block text-[13px] leading-tight truncate ${
                              bWin ? 'font-bold text-court-ink' : 'font-medium text-court-muted'
                            }`}
                          >
                            {m.teamB[0].name}
                          </Text>
                          {m.teamB[1]?.name && (
                            <Text
                              className={`block text-[13px] leading-tight truncate ${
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
              className='flex-1'
              onClick={handleRematch}
            >
              一键再来一局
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
          className='fixed inset-0 z-50 bg-court-ink/75 flex flex-col items-center justify-center p-5'
        >
          <View
            onClick={(e) => e.stopPropagation()}
            className='sheet-up w-full max-w-[340px] bg-white rounded-hero p-4 space-y-3 shadow-elevated'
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
                <View className='pb-3'>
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
            <Text className='block text-center text-[11px] text-court-muted'>
              下滑或长按图片查看/保存完整战报
            </Text>
            <View className='flex items-center gap-2.5'>
              <AppButton
                size='sm'
                className='flex-1'
                onClick={handleDownloadPoster}
              >
                {isH5Preview() ? '保存 PNG 战报图' : '保存到相册'}
              </AppButton>
              <AppButton
                variant='ghost'
                size='sm'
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
