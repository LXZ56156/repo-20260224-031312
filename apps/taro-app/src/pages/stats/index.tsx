import { useEffect, useMemo, useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { GenderBadge } from '@/components/GenderBadge';
import {
  AppButton,
  MetricTile,
  SectionHeader,
  SegmentTabs,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import {
  computePersonalPerformance,
  formatPerformanceShareText,
  type CompletedTournamentSnapshot,
  type PerformanceWindow
} from '@/core/performanceStats';
import { getProfileInitials, type ProfileGender } from '@/core/userProfile';
import { cloudGetUserProfile, cloudSaveUserProfile, fetchCompletedHistory } from '@/platform/cloud';
import { profileStore, useUserProfile } from '@/store/profileStore';

export default function StatsPage() {
  const userProfile = useUserProfile();
  const [windowType, setWindowType] = useState<PerformanceWindow>('all');
  const [history, setHistory] = useState<CompletedTournamentSnapshot[]>([]);
  const [selectedPlayer, setSelectedPlayer] = useState<string>(userProfile.nickName || '林子轩');
  const [loading, setLoading] = useState(true);
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState(userProfile.nickName);
  const [draftGender, setDraftGender] = useState<'male' | 'female'>(
    userProfile.gender === 'female' ? 'female' : 'male'
  );
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([fetchCompletedHistory(), cloudGetUserProfile()])
      .then(([list, remoteRes]) => {
        if (!alive) return;
        setHistory(list);
        if (remoteRes.ok && remoteRes.data?.profile?.nickName) {
          profileStore.hydrateFromCloud(remoteRes.data.profile);
          setSelectedPlayer(remoteRes.data.profile.nickName);
        } else {
          const firstPlayer = list[0]?.players[0]?.name;
          if (firstPlayer) setSelectedPlayer((prev) => prev || firstPlayer);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const handleOpenProfileEditor = () => {
    setDraftName(userProfile.nickName);
    setDraftGender(userProfile.gender === 'female' ? 'female' : 'male');
    setEditingProfile((prev) => !prev);
  };

  const handleSaveProfile = async () => {
    if (savingProfile) return;
    const localRes = profileStore.saveLocalProfile({
      nickName: draftName,
      gender: draftGender as ProfileGender
    });
    if (!localRes.ok || !localRes.profile) {
      Taro.showToast({ title: localRes.error || '请检查昵称与性别', icon: 'none' });
      return;
    }
    setSavingProfile(true);
    try {
      const cloudRes = await cloudSaveUserProfile({
        nickName: localRes.profile.nickName,
        gender: draftGender,
        avatar: localRes.profile.avatar
      });
      setSelectedPlayer(localRes.profile.nickName);
      setEditingProfile(false);
      Taro.showToast({
        title: cloudRes.offlineFallback ? '名片已保存（本地）' : '名片已同步至云端',
        icon: 'none'
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const playerCandidates = useMemo(() => {
    const names = new Set<string>();
    for (const snap of history) {
      for (const p of snap.players) {
        if (p.name) names.add(p.name);
        if (names.size >= 8) break;
      }
      if (names.size >= 8) break;
    }
    return Array.from(names);
  }, [history]);

  const stats = useMemo(
    () => computePersonalPerformance(history, selectedPlayer, windowType),
    [history, selectedPlayer, windowType]
  );

  const winPct = Math.round(stats.winRate * 100);
  const diffLabel = stats.pointDiff > 0 ? `+${stats.pointDiff}` : `${stats.pointDiff}`;
  const avgDiffLabel = stats.avgPointDiff > 0 ? `+${stats.avgPointDiff}` : `${stats.avgPointDiff}`;
  const streakBadge =
    stats.currentStreak.type === 'win'
      ? `🔥 ${stats.currentStreak.count} 连胜`
      : stats.currentStreak.type === 'loss'
      ? `连败 ${stats.currentStreak.count} 场`
      : '等待首胜';

  const handleCopyStats = () => {
    const text = formatPerformanceShareText(stats);
    Taro.setClipboardData({
      data: text,
      success: () => {
        Taro.showToast({ title: '战绩卡已复制，去微信群粘贴吧', icon: 'none' });
      }
    });
  };

  const openDetail = (id: string) => {
    Taro.navigateTo({ url: `/pages/history-detail/index?id=${encodeURIComponent(id)}` });
  };

  return (
    <View className='min-h-screen bg-court-bg pb-28'>
      <SafeNavBar title='我的战绩' subtitle='完赛胜率 · 走势 · 黄金搭档' showBack />

      <View className='px-4 pt-4 space-y-4'>
        <SegmentTabs
          value={windowType}
          onChange={setWindowType}
          options={[
            { key: 'all', label: '全部历史' },
            { key: 'last_30_days', label: '近 30 天' }
          ]}
        />

        {playerCandidates.length > 1 && (
          <View className='flex flex-wrap items-center gap-1.5'>
            <Text className='text-[11px] font-bold text-court-muted mr-1'>统计视角</Text>
            {playerCandidates.slice(0, 6).map((name) => (
              <Text
                key={name}
                onClick={() => setSelectedPlayer(name)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                  selectedPlayer === name
                    ? 'bg-court-ink text-white border-court-ink'
                    : 'bg-white text-court-muted border-court-line'
                }`}
              >
                {name}
              </Text>
            ))}
          </View>
        )}

        {/* Dark Court Pine Hero 战绩卡 */}
        <SurfaceCard variant='hero-dark' className='p-5'>
          <View className='flex items-center justify-between gap-2'>
            <View className='flex items-center gap-2.5 min-w-0 flex-1'>
              <View className='w-[40px] h-[40px] rounded-full bg-white/15 border border-white/25 flex items-center justify-center flex-shrink-0'>
                <Text className='text-[15px] font-black text-amber-300'>
                  {getProfileInitials(selectedPlayer || userProfile.nickName)}
                </Text>
              </View>
              <View className='min-w-0 flex-1'>
                <Text className='block text-[10px] font-bold tracking-[0.14em] text-amber-300 uppercase whitespace-nowrap'>
                  PLAYER STATS
                </Text>
                <View className='flex items-center gap-1.5 mt-0.5'>
                  <Text className='text-[17px] font-extrabold text-white truncate'>
                    {selectedPlayer || '我的战绩'}
                  </Text>
                  {selectedPlayer === userProfile.nickName && userProfile.gender !== 'unknown' && (
                    <GenderBadge gender={userProfile.gender} compact />
                  )}
                </View>
              </View>
            </View>
            <View className='flex items-center gap-1.5 flex-shrink-0'>
              <Text className='px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/12 text-amber-300 whitespace-nowrap'>
                {streakBadge}
              </Text>
              <Text
                onClick={handleOpenProfileEditor}
                className='px-2.5 py-1 rounded-full text-[11px] font-bold bg-white/12 text-white border border-white/20 whitespace-nowrap active:opacity-80'
              >
                {editingProfile ? '收起' : '名片'}
              </Text>
            </View>
          </View>

          {editingProfile && (
            <View className='mt-3.5 p-3 rounded-control bg-black/25 border border-white/15 space-y-2.5'>
              <View className='flex items-center justify-between'>
                <Text className='text-[12px] font-bold text-white'>我的球友名片</Text>
                <Text className='text-[11px] text-brand-100/80'>同步用于混双均衡排阵</Text>
              </View>
              <Input
                value={draftName}
                maxlength={20}
                onInput={(e) => setDraftName(e.detail.value)}
                placeholder='输入球友昵称'
                className='h-[38px] px-3 rounded-lg bg-white/12 text-white text-[13px]'
              />
              <View className='flex items-center justify-between gap-2'>
                <View className='flex items-center gap-2'>
                  {(['male', 'female'] as const).map((g) => (
                    <Text
                      key={g}
                      onClick={() => setDraftGender(g)}
                      className={`px-3 py-1.5 rounded-lg text-[12px] font-bold whitespace-nowrap ${
                        draftGender === g
                          ? g === 'male'
                            ? 'bg-accent-blue text-white'
                            : 'bg-accent-rose text-white'
                          : 'bg-white/10 text-brand-100'
                      }`}
                    >
                      {g === 'male' ? '♂ 男生' : '♀ 女生'}
                    </Text>
                  ))}
                </View>
                <Text
                  onClick={handleSaveProfile}
                  className='px-3.5 py-1.5 rounded-lg text-[12px] font-extrabold bg-accent-amber text-court-ink whitespace-nowrap active:opacity-80'
                >
                  {savingProfile ? '保存中...' : '保存名片'}
                </Text>
              </View>
            </View>
          )}

          <View className='mt-5 flex items-end justify-between gap-3'>
            <View>
              <Text className='block text-[11px] text-brand-100/80'>综合胜率</Text>
              <Text className='block text-[38px] leading-none font-black text-white tabular-nums mt-1'>
                {winPct}%
              </Text>
            </View>
            <View className='flex items-center gap-4 text-right'>
              <View>
                <Text className='block text-[11px] text-brand-100/80'>胜 / 负</Text>
                <Text className='block text-[16px] font-extrabold text-white tabular-nums mt-0.5'>
                  {stats.wins}胜 {stats.losses}负
                </Text>
              </View>
              <View>
                <Text className='block text-[11px] text-brand-100/80'>总净胜分</Text>
                <Text
                  className={`block text-[16px] font-extrabold tabular-nums mt-0.5 ${
                    stats.pointDiff >= 0 ? 'text-amber-300' : 'text-rose-300'
                  }`}
                >
                  {diffLabel}
                </Text>
              </View>
            </View>
          </View>

          <View className='mt-5 pt-4 border-t border-white/15'>
            <View className='flex items-center justify-between text-[11px] text-brand-100/80 mb-2'>
              <Text>近 10 场走势（新 → 旧）</Text>
              <Text className='tabular-nums text-white font-bold'>
                {stats.last10.wins}胜 {stats.last10.losses}负
              </Text>
            </View>
            <View className='flex items-center gap-1.5'>
              {Array.from({ length: 10 }, (_, idx) => {
                const res = stats.last10.results[idx];
                const cls =
                  res === true
                    ? 'bg-accent-amber text-court-ink'
                    : res === false
                    ? 'bg-rose-400 text-white'
                    : 'bg-white/10 text-white/40';
                return (
                  <View
                    key={idx}
                    className={`flex-1 h-[24px] rounded-md flex items-center justify-center ${cls}`}
                  >
                    <Text className='text-[10px] font-extrabold'>
                      {res === true ? '胜' : res === false ? '负' : '-'}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        </SurfaceCard>

        {/* 4 格核心指标 */}
        <View className='grid grid-cols-2 gap-3'>
          <MetricTile label='完赛球局' value={`${stats.tournamentsCompleted} 场`} />
          <MetricTile label='累计对局' value={`${stats.matchesPlayed} 局`} />
          <MetricTile label='场均净胜' value={`${avgDiffLabel} 分`} tone='brand' />
          <MetricTile label='历史最高连胜' value={`${stats.bestWinStreak} 连胜`} />
        </View>

        {/* 黄金搭档 */}
        <SurfaceCard className='p-4 space-y-3'>
          <View className='flex items-center justify-between'>
            <Text className='text-[15px] font-extrabold text-court-ink'>黄金搭档</Text>
            <Text className='text-[11px] text-court-muted'>按胜率与合拍场次排序</Text>
          </View>
          {stats.partnerSynergy.length === 0 ? (
            <Text className='block text-[13px] text-court-muted py-2'>
              当前时间范围暂无双打合拍记录
            </Text>
          ) : (
            <View className='space-y-3'>
              {stats.partnerSynergy.slice(0, 3).map((p, idx) => {
                const pPct = Math.round(p.winRate * 100);
                const pDiff = p.pointDiff > 0 ? `+${p.pointDiff}` : `${p.pointDiff}`;
                return (
                  <View key={p.partnerName} className='space-y-1.5'>
                    <View className='flex items-center justify-between gap-2'>
                      <View className='flex items-center gap-2 min-w-0 flex-1'>
                        <Text className='text-[12px] font-black text-brand-700 w-[20px] tabular-nums'>
                          #{idx + 1}
                        </Text>
                        <Text className='text-[14px] font-extrabold text-court-ink truncate'>
                          {p.partnerName}
                        </Text>
                        <Text className='text-[11px] text-court-muted flex-shrink-0 tabular-nums'>
                          合拍 {p.matches} 局
                        </Text>
                      </View>
                      <Text className='text-[12px] font-extrabold text-court-ink tabular-nums flex-shrink-0'>
                        {pPct}% · {pDiff}
                      </Text>
                    </View>
                    <View className='h-2 rounded-full bg-court-soft overflow-hidden'>
                      <View
                        className='h-full rounded-full bg-brand-600'
                        style={{ width: `${pPct}%` }}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </SurfaceCard>

        {/* 历史完赛档案 */}
        <View className='space-y-2.5'>
          <SectionHeader
            title='历史完赛档案'
            kicker='ARCHIVED MATCHES'
            right={
              <Text className='text-[12px] font-semibold text-court-muted tabular-nums'>
                共 {history.length} 场
              </Text>
            }
          />
          {loading ? (
            <SurfaceCard className='p-4'>
              <Text className='text-[13px] text-court-muted'>正在读取完赛档案...</Text>
            </SurfaceCard>
          ) : history.length === 0 ? (
            <SurfaceCard className='p-4'>
              <Text className='text-[13px] text-court-muted'>暂无完赛记录，打完一场球后自动归档</Text>
            </SurfaceCard>
          ) : (
            history.map((snap) => (
              <SurfaceCard
                key={snap.id}
                onClick={() => openDetail(snap.id)}
                className='p-4 flex items-center justify-between gap-3'
              >
                <View className='min-w-0 flex-1'>
                  <Text className='block text-[15px] font-extrabold text-court-ink truncate'>
                    {snap.name}
                  </Text>
                  <Text className='block mt-1 text-[12px] text-court-muted tabular-nums'>
                    {snap.modeLabel} · {snap.pointsPerGame}分制 · {snap.matches.length}局 · {snap.updatedAtLabel}
                  </Text>
                </View>
                <Text className='text-[12px] font-extrabold text-brand-700 flex-shrink-0 whitespace-nowrap'>
                  详情 →
                </Text>
              </SurfaceCard>
            ))
          )}
        </View>
      </View>

      <StickyActionBar>
        <AppButton block size='md' primaryCta onClick={handleCopyStats}>
          复制个人战绩发群
        </AppButton>
      </StickyActionBar>
    </View>
  );
}
