import { useEffect, useMemo, useState } from 'react';
import { View, Text, Button, Image } from '@tarojs/components';
import Taro, { useRouter } from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { GenderBadge } from '@/components/GenderBadge';
import type { CompletedTournamentSnapshot } from '@/core/performanceStats';
import { buildTournamentPosterData } from '@/core/posterModel';
import { computeSquadTotals, computeStandings } from '@/core/rotation';
import { fetchCompletedTournamentById } from '@/platform/cloud';
import { renderTournamentPosterPng, triggerH5PosterDownload } from '@/platform/posterCanvas';
import { buildShareReportText, tournamentStore } from '@/store/tournamentStore';

export default function HistoryDetailPage() {
  const router = useRouter();
  const rawId = router.params?.id ? decodeURIComponent(router.params.id) : '';
  const [snap, setSnap] = useState<CompletedTournamentSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [posterUrl, setPosterUrl] = useState<string>('');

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

  const handleGeneratePoster = () => {
    if (!snap) return;
    const posterData = buildTournamentPosterData({
      name: snap.name,
      modeLabel: snap.modeLabel,
      pointsPerGame: snap.pointsPerGame,
      courtCount: snap.courtCount,
      finishedMatches: snap.matches.length,
      totalMatches: snap.matches.length,
      standings,
      squadTotals,
      updatedAtLabel: snap.updatedAtLabel
    });
    const res = renderTournamentPosterPng(posterData);
    if (!res.ok || !res.dataUrl) {
      Taro.showToast({ title: res.reason || '生成战报图失败', icon: 'none' });
      return;
    }
    setPosterUrl(res.dataUrl);
  };

  const handleDownloadPoster = () => {
    if (!posterUrl || !snap) return;
    triggerH5PosterDownload(posterUrl, `${snap.name}-战报.png`);
    Taro.showToast({ title: '战报长图已开始下载', icon: 'none' });
  };

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar
        title='历史球局详情'
        subtitle={snap ? `${snap.modeLabel} · ${snap.updatedAtLabel}` : '完赛档案'}
        showBack
      />

      <View className='px-4 pt-4 pb-8 space-y-4'>
        {loading ? (
          <View className='bg-white rounded-hero p-5 border border-court-line'>
            <Text className='text-[14px] text-court-muted'>正在加载球局档案...</Text>
          </View>
        ) : !snap ? (
          <View className='bg-white rounded-hero p-5 border border-court-line'>
            <Text className='text-[14px] text-court-muted'>未找到对应的历史球局</Text>
          </View>
        ) : (
          <>
            {/* 球局摘要卡 */}
            <View className='bg-white rounded-hero p-5 border border-court-line shadow-sm'>
              <View className='flex items-center justify-between gap-2'>
                <Text className='text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-100'>
                  {snap.modeLabel}
                </Text>
                <Text className='text-[12px] text-court-muted'>{snap.updatedAtLabel}</Text>
              </View>
              <Text className='block mt-2.5 text-[19px] font-extrabold text-court-ink leading-snug'>
                {snap.name}
              </Text>
              <View className='mt-2.5 flex flex-wrap items-center gap-2 text-[12px] text-court-muted'>
                <Text>{snap.players.length} 人参赛</Text>
                <Text>·</Text>
                <Text>{snap.courtCount} 片场地</Text>
                <Text>·</Text>
                <Text>{snap.pointsPerGame} 分制</Text>
                <Text>·</Text>
                <Text>共 {snap.matches.length} 局</Text>
              </View>

              {squadTotals && (
                <View className='mt-4 p-3 rounded-xl bg-slate-50 border border-court-line flex items-center justify-between'>
                  <View className='flex items-center gap-2'>
                    <Text className='text-[12px] font-bold text-rose-600'>红队</Text>
                    <Text className='text-[18px] font-black text-court-ink tabular-nums'>
                      {squadTotals.winsA} 胜
                    </Text>
                    <Text className='text-[11px] text-court-muted tabular-nums'>
                      ({squadTotals.pointsA}分)
                    </Text>
                  </View>
                  <Text className='text-[11px] font-bold text-court-muted'>VS</Text>
                  <View className='flex items-center gap-2'>
                    <Text className='text-[11px] text-court-muted tabular-nums'>
                      ({squadTotals.pointsB}分)
                    </Text>
                    <Text className='text-[18px] font-black text-court-ink tabular-nums'>
                      {squadTotals.winsB} 胜
                    </Text>
                    <Text className='text-[12px] font-bold text-sky-600'>蓝队</Text>
                  </View>
                </View>
              )}
            </View>

            {/* 深色 FINAL PODIUM */}
            {standings.length >= 3 && (
              <View className='bg-slate-900 text-white rounded-hero p-4'>
                <View className='flex items-center justify-between gap-2 mb-3'>
                  <Text className='text-[11px] font-bold tracking-wider text-brand-400 uppercase'>
                    FINAL PODIUM · 完赛领奖台
                  </Text>
                  <Text
                    onClick={handleGeneratePoster}
                    className='px-2.5 py-1 rounded-full bg-brand-600 text-white text-[11px] font-bold active:opacity-80 flex-shrink-0'
                  >
                    生成战报图
                  </Text>
                </View>
                <View className='grid grid-cols-3 gap-2'>
                  {[standings[1], standings[0], standings[2]].map((row, idx) => {
                    const rank = idx === 1 ? 1 : idx === 0 ? 2 : 3;
                    const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : '🥉';
                    const diff = row.pointDiff > 0 ? `+${row.pointDiff}` : `${row.pointDiff}`;
                    return (
                      <View
                        key={row.player.id}
                        className={`rounded-xl p-2.5 text-center ${
                          rank === 1 ? 'bg-brand-600/30 border border-brand-400/40' : 'bg-white/5'
                        }`}
                      >
                        <Text className='block text-[16px]'>{medal}</Text>
                        <Text className='block mt-1 text-[13px] font-bold truncate'>
                          {row.player.name}
                        </Text>
                        <Text className='block mt-0.5 text-[11px] text-slate-300 tabular-nums'>
                          {row.wins}胜{row.losses}负 ({diff})
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            {/* 完整战绩榜 */}
            <View className='bg-white rounded-card p-4 border border-court-line space-y-2.5'>
              <Text className='block text-[15px] font-bold text-court-ink'>完整战绩榜</Text>
              {standings.map((row, idx) => {
                const diff = row.pointDiff > 0 ? `+${row.pointDiff}` : `${row.pointDiff}`;
                return (
                  <View
                    key={row.player.id}
                    className='flex items-center justify-between gap-2 py-2 border-b border-slate-100 last:border-b-0'
                  >
                    <View className='flex items-center gap-2 min-w-0 flex-1'>
                      <Text className='w-[20px] text-[12px] font-extrabold text-court-muted tabular-nums flex-shrink-0'>
                        {idx + 1}
                      </Text>
                      <Text className='text-[14px] font-bold text-court-ink truncate'>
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
                          row.pointDiff >= 0 ? 'text-brand-600' : 'text-rose-500'
                        }`}
                      >
                        {diff}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* 赛程比分明细 */}
            <View className='bg-white rounded-card p-4 border border-court-line space-y-2.5'>
              <Text className='block text-[15px] font-bold text-court-ink'>赛程比分明细</Text>
              {snap.matches.map((m) => {
                const aWin = m.scoreA > m.scoreB;
                const bWin = m.scoreB > m.scoreA;
                return (
                  <View
                    key={m.id}
                    className='p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5'
                  >
                    <View className='flex items-center justify-between text-[11px] text-court-muted'>
                      <Text>
                        第 {m.round} 轮 · {m.court} 号场
                      </Text>
                      <Text>已完赛</Text>
                    </View>
                    <View className='flex items-center justify-between gap-2'>
                      <Text
                        className={`min-w-0 flex-1 text-[13px] truncate ${
                          aWin ? 'font-bold text-court-ink' : 'text-court-muted'
                        }`}
                      >
                        {m.teamA[0].name} / {m.teamA[1].name}
                      </Text>
                      <View className='flex items-center gap-1.5 flex-shrink-0 tabular-nums'>
                        <Text
                          className={`text-[15px] font-black ${
                            aWin ? 'text-brand-600' : 'text-court-muted'
                          }`}
                        >
                          {m.scoreA}
                        </Text>
                        <Text className='text-[12px] text-court-muted'>:</Text>
                        <Text
                          className={`text-[15px] font-black ${
                            bWin ? 'text-brand-600' : 'text-court-muted'
                          }`}
                        >
                          {m.scoreB}
                        </Text>
                      </View>
                      <Text
                        className={`min-w-0 flex-1 text-right text-[13px] truncate ${
                          bWin ? 'font-bold text-court-ink' : 'text-court-muted'
                        }`}
                      >
                        {m.teamB[0].name} / {m.teamB[1].name}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* 底部操作区 */}
            <View className='flex items-center gap-3'>
              <Button
                className='flex-1 h-[46px] leading-[46px] rounded-xl bg-brand-600 text-white text-[14px] font-bold m-0'
                onClick={handleRematch}
              >
                一键再来一局
              </Button>
              <Button
                className='flex-1 h-[46px] leading-[46px] rounded-xl bg-white text-court-ink border border-court-line text-[14px] font-bold m-0'
                onClick={handleCopyReport}
              >
                复制战报发群
              </Button>
            </View>
          </>
        )}
      </View>

      {posterUrl && (
        <View
          onClick={() => setPosterUrl('')}
          className='fixed inset-0 z-50 bg-slate-950/75 flex flex-col items-center justify-center p-5'
        >
          <View
            onClick={(e) => e.stopPropagation()}
            className='w-full max-w-[340px] bg-white rounded-hero p-3.5 space-y-3 shadow-xl'
          >
            <View className='flex items-center justify-between'>
              <Text className='text-[14px] font-extrabold text-court-ink'>高清战报长图预览</Text>
              <Text
                onClick={() => setPosterUrl('')}
                className='text-[12px] font-semibold text-court-muted px-2 py-0.5'
              >
                关闭
              </Text>
            </View>
            <View className='max-h-[62vh] overflow-y-auto rounded-xl border border-court-line'>
              <Image src={posterUrl} mode='widthFix' className='w-full block' />
            </View>
            <View className='flex items-center gap-2.5'>
              <Button
                className='flex-1 h-[40px] leading-[40px] rounded-xl bg-brand-600 text-white text-[13px] font-bold m-0'
                onClick={handleDownloadPoster}
              >
                保存 PNG 战报图
              </Button>
              <Button
                className='w-[96px] h-[40px] leading-[40px] rounded-xl bg-slate-100 text-court-ink text-[13px] font-bold m-0'
                onClick={() => setPosterUrl('')}
              >
                完成
              </Button>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
