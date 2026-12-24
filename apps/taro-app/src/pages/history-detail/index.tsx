import { useEffect, useMemo, useState } from 'react';
import { View, Text, Image, ScrollView } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { GenderBadge } from '@/components/GenderBadge';
import {
  AppButton,
  SectionHeader,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import type { CompletedTournamentSnapshot } from '@/core/performanceStats';
import { buildTournamentPosterData } from '@/core/posterModel';
import { computeSquadTotals, computeStandings } from '@/core/rotation';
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
    Taro.setClipboardData({
      data: text,
      success: () => {
        Taro.showToast({ title: '战报已复制，去微信群发榜吧', icon: 'none' });
      }
    });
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
    <View className='min-h-screen bg-court-bg pb-28'>
      <SafeNavBar
        title='战绩详情'
        subtitle={snap ? `${snap.modeLabel} · ${snap.updatedAtLabel}` : undefined}
        showBack
      />

      <View className='px-4 pt-4 space-y-4'>
        {loading ? (
          <SurfaceCard className='p-5'>
            <Text className='text-[14px] text-court-muted'>正在加载球局档案...</Text>
          </SurfaceCard>
        ) : !snap ? (
          <SurfaceCard className='p-5'>
            <Text className='text-[14px] text-court-muted'>未找到对应的历史球局</Text>
          </SurfaceCard>
        ) : (
          <>
            <SurfaceCard className='p-5'>
              <View className='flex items-center justify-between gap-2'>
                <Text className='text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-100 whitespace-nowrap'>
                  {snap.modeLabel}
                </Text>
                <Text className='text-[12px] text-court-muted tabular-nums'>{snap.updatedAtLabel}</Text>
              </View>
              <Text className='block mt-2.5 text-[20px] font-extrabold text-court-ink leading-snug'>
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
                <View className='mt-4 p-3 rounded-control bg-court-soft border border-court-line flex items-center justify-between'>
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

            {/* 轻专业玉绿完赛领奖台 */}
            {standings.length >= 3 && (
              <SurfaceCard variant='hero' className='p-4 reveal reveal-1'>
                <View className='flex items-center justify-between gap-2 mb-3'>
                  <View className='flex items-center gap-2'>
                    <View className='w-1 h-4 rounded-full bg-brand-500' />
                    <Text className='text-[14px] font-extrabold text-court-ink'>
                      完赛领奖台
                    </Text>
                  </View>
                  <Text
                    onClick={handleGeneratePoster}
                    className='app-btn-primary px-3 py-1 rounded-full text-[11px] font-bold active:scale-95 transition-transform flex-shrink-0 whitespace-nowrap'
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
                        className={`rounded-control text-center border ${
                          rank === 1
                            ? 'bg-white border-amber-300 shadow-card px-2.5 py-3.5'
                            : 'bg-white/95 border-court-line px-2 py-2.5'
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

            {/* 完整战绩榜 */}
            <SurfaceCard className='p-4 space-y-2.5 reveal reveal-2'>
              <SectionHeader title='完整战绩榜' className='!px-0' />
              {standings.map((row, idx) => {
                const diff = row.pointDiff > 0 ? `+${row.pointDiff}` : `${row.pointDiff}`;
                return (
                  <View
                    key={row.player.id}
                    className='flex items-center justify-between gap-2 py-2 border-b border-court-line/70 last:border-b-0'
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
                      <Text className='text-[14px] font-extrabold text-court-ink truncate'>
                        {row.player.name}
                      </Text>
                      <GenderBadge gender={row.player.gender} compact />
                    </View>
                    <View className='flex items-center gap-3 flex-shrink-0 tabular-nums'>
                      <Text className='text-[13px] font-bold text-court-ink'>
                        {row.wins}胜{row.losses}负
                      </Text>
                      <Text
                        className={`w-[38px] text-right text-[12px] font-extrabold ${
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

            {/* 赛程比分明细 */}
            <SurfaceCard className='p-4 space-y-2.5 reveal reveal-3'>
              <SectionHeader title='赛程比分明细' className='!px-0' />
              {snap.matches.map((m) => {
                const aWin = m.scoreA > m.scoreB;
                const bWin = m.scoreB > m.scoreA;
                return (
                  <View
                    key={m.id}
                    className='p-3 rounded-control bg-court-soft border border-court-line/70 space-y-1.5'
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
                    <View className='flex items-center justify-between gap-2'>
                      <Text
                        className={`min-w-0 flex-1 text-[13px] truncate ${
                          aWin ? 'font-extrabold text-court-ink' : 'text-court-muted'
                        }`}
                      >
                        {m.teamA[1]?.name ? `${m.teamA[0].name} / ${m.teamA[1].name}` : m.teamA[0].name}
                      </Text>
                      <View className='flex items-center gap-1.5 flex-shrink-0 tabular-nums'>
                        <Text
                          className={`text-[15px] font-black ${
                            aWin ? 'text-brand-700' : 'text-court-muted'
                          }`}
                        >
                          {m.scoreA}
                        </Text>
                        <Text className='text-[12px] text-court-muted'>:</Text>
                        <Text
                          className={`text-[15px] font-black ${
                            bWin ? 'text-brand-700' : 'text-court-muted'
                          }`}
                        >
                          {m.scoreB}
                        </Text>
                      </View>
                      <Text
                        className={`min-w-0 flex-1 text-right text-[13px] truncate ${
                          bWin ? 'font-extrabold text-court-ink' : 'text-court-muted'
                        }`}
                      >
                        {m.teamB[1]?.name ? `${m.teamB[0].name} / ${m.teamB[1].name}` : m.teamB[0].name}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </SurfaceCard>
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
            className='sheet-up w-full max-w-[340px] bg-white rounded-hero p-3.5 space-y-3 shadow-elevated'
          >
            <View className='flex items-center justify-between'>
              <Text className='text-[14px] font-extrabold text-court-ink'>高清战报长图预览</Text>
              <Text
                onClick={() => setPosterUrl('')}
                className='text-[12px] font-bold text-court-muted px-2 py-0.5'
              >
                关闭
              </Text>
            </View>
            <ScrollView scrollY className='max-h-[62vh] rounded-control border border-court-line'>
              <Image src={posterUrl} mode='widthFix' className='w-full block' />
            </ScrollView>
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
