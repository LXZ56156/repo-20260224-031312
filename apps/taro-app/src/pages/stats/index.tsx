import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input, ScrollView } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { GenderBadge } from '@/components/GenderBadge';
import {
  AppButton,
  MetricTile,
  SectionHeader,
  SegmentTabs,
  SurfaceCard
} from '@/components/ui';
import {
  computePersonalPerformance,
  formatPerformanceShareText,
  type CompletedTournamentSnapshot,
  type PerformanceWindow
} from '@/core/performanceStats';
import { getProfileInitials, type ProfileGender } from '@/core/userProfile';
import {
  cloudGetUserProfile,
  cloudSaveUserProfile,
  fetchCompletedHistory,
  isH5Preview
} from '@/platform/cloud';
import { profileStore, useUserProfile } from '@/store/profileStore';

export default function StatsPage() {
  const userProfile = useUserProfile();
  const h5 = isH5Preview();
  const [windowType, setWindowType] = useState<PerformanceWindow>('all');
  const [history, setHistory] = useState<CompletedTournamentSnapshot[]>([]);
  const [selectedPlayer, setSelectedPlayer] = useState<string>(
    userProfile.nickName || (h5 ? '林子轩' : '')
  );
  const [loading, setLoading] = useState(true);
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState(userProfile.nickName);
  const [draftGender, setDraftGender] = useState<'male' | 'female'>(
    userProfile.gender === 'female' ? 'female' : 'male'
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const mountedRef = useRef(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [list, remoteRes] = await Promise.all([
        fetchCompletedHistory(),
        cloudGetUserProfile()
      ]);
      setHistory(list);
      if (remoteRes.ok && remoteRes.data?.profile?.nickName) {
        profileStore.hydrateFromCloud(remoteRes.data.profile);
        setSelectedPlayer((prev) => prev || remoteRes.data?.profile?.nickName || '');
      } else {
        const firstPlayer = list[0]?.players[0]?.name;
        if (firstPlayer) setSelectedPlayer((prev) => prev || firstPlayer);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
    mountedRef.current = true;
  }, [loadData]);

  useDidShow(() => {
    if (mountedRef.current) {
      void loadData(true);
    }
  });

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
        title: cloudRes.offlineFallback
          ? '名片已保存（本地）'
          : cloudRes.ok
          ? '名片已同步至云端'
          : '已存本地，云端同步稍后重试',
        icon: 'none'
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const playerCandidates = useMemo(() => {
    const names = new Set<string>();
    if (userProfile.nickName?.trim()) {
      names.add(userProfile.nickName.trim());
    }
    for (const snap of history) {
      for (const p of snap.players) {
        if (p.name) names.add(p.name);
        if (names.size >= 8) break;
      }
      if (names.size >= 8) break;
    }
    return Array.from(names);
  }, [history, userProfile.nickName]);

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
    <View className='min-h-screen bg-court-bg pb-24'>
      <SafeNavBar title='我的' subtitle='球友名片 · 完赛战绩 · 黄金搭档' />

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
          <View className='flex items-center gap-2'>
            <Text className='text-[11px] font-bold text-court-muted flex-shrink-0 whitespace-nowrap'>
              视角
            </Text>
            <ScrollView
              scrollX
              enableFlex
              showScrollbar={false}
              className='flex-1 min-w-0 whitespace-nowrap no-scrollbar'
            >
              <View className='inline-flex items-center gap-1.5 pr-4 pb-0.5'>
                {playerCandidates.slice(0, 6).map((name) => (
                  <Text
                    key={name}
                    onClick={() => setSelectedPlayer(name)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold border whitespace-nowrap flex-shrink-0 transition-all duration-150 ${
                      selectedPlayer === name
                        ? 'bg-brand-500 text-white border-brand-500 shadow-card'
                        : 'bg-white text-court-muted border-court-line'
                    }`}
                  >
                    {name}
                  </Text>
                ))}
              </View>
            </ScrollView>
          </View>
        )}

        {/* 轻专业玉绿个人战绩 Hero 卡（修复姓名截断，信息层次清晰） */}
        <SurfaceCard variant='hero' className='p-5 reveal reveal-1'>
          <View className='flex items-center justify-between gap-2.5'>
            <View className='flex items-center gap-3 min-w-0 flex-1'>
              <View className='w-[44px] h-[44px] rounded-full bg-white border border-brand-200 flex items-center justify-center flex-shrink-0 shadow-card'>
                <Text className='text-[16px] font-black text-brand-700'>
                  {getProfileInitials(selectedPlayer || userProfile.nickName)}
                </Text>
              </View>
              <View className='min-w-0 flex-1'>
                <View className='flex items-center gap-1.5'>
                  <Text className='text-[18px] font-extrabold text-court-ink truncate'>
                    {selectedPlayer || '我的战绩'}
                  </Text>
                  {selectedPlayer === userProfile.nickName && userProfile.gender !== 'unknown' && (
                    <GenderBadge gender={userProfile.gender} compact />
                  )}
                </View>
                <Text className='inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200/80 text-[10px] font-bold'>
                  {streakBadge}
                </Text>
              </View>
            </View>
            <Text
              onClick={handleOpenProfileEditor}
              className='px-3 py-1.5 rounded-full text-[11px] font-bold bg-white text-brand-700 border border-brand-200 shadow-card whitespace-nowrap flex-shrink-0 active:scale-95 transition-transform'
            >
              {editingProfile ? '收起' : '名片'}
            </Text>
          </View>

          {editingProfile && (
            <View className='sheet-up mt-3.5 p-3 rounded-control bg-white border border-brand-200/80 space-y-2.5 shadow-card'>
              <View className='flex items-center justify-between'>
                <Text className='text-[12px] font-bold text-court-ink'>我的球友名片</Text>
                <Text className='text-[11px] text-court-muted'>同步用于混双均衡排阵</Text>
              </View>
              <Input
                value={draftName}
                maxlength={20}
                onInput={(e) => setDraftName(e.detail.value)}
                placeholder='输入球友昵称'
                className='h-[38px] px-3 rounded-lg bg-court-soft border border-court-line text-court-ink text-[13px]'
              />
              <View className='flex items-center justify-between gap-2'>
                <View className='flex items-center gap-2'>
                  {(['male', 'female'] as const).map((g) => (
                    <Text
                      key={g}
                      onClick={() => setDraftGender(g)}
                      className={`px-3 py-1.5 rounded-lg text-[12px] font-bold whitespace-nowrap transition-colors ${
                        draftGender === g
                          ? g === 'male'
                            ? 'bg-accent-blue text-white'
                            : 'bg-accent-rose text-white'
                          : 'bg-court-soft text-court-muted border border-court-line'
                      }`}
                    >
                      {g === 'male' ? '♂ 男生' : '♀ 女生'}
                    </Text>
                  ))}
                </View>
                <Text
                  onClick={handleSaveProfile}
                  className='app-btn-primary px-3.5 py-1.5 rounded-lg text-[12px] font-bold whitespace-nowrap active:scale-95 transition-transform'
                >
                  {savingProfile ? '保存中...' : '保存名片'}
                </Text>
              </View>
            </View>
          )}

          <View className='mt-4 p-3.5 rounded-control bg-white/90 border border-court-line/80 flex items-end justify-between gap-3'>
            <View>
              <Text className='block text-[11px] font-semibold text-court-muted'>综合胜率</Text>
              <Text className='block text-[36px] leading-none font-black text-brand-600 tabular-nums mt-1'>
                {winPct}%
              </Text>
            </View>
            <View className='flex items-center gap-4 text-right'>
              <View>
                <Text className='block text-[11px] text-court-muted'>胜 / 负</Text>
                <Text className='block text-[16px] font-extrabold text-court-ink tabular-nums mt-0.5'>
                  {stats.wins}胜 {stats.losses}负
                </Text>
              </View>
              <View>
                <Text className='block text-[11px] text-court-muted'>总净胜分</Text>
                <Text
                  className={`block text-[16px] font-extrabold tabular-nums mt-0.5 ${
                    stats.pointDiff >= 0 ? 'text-brand-600' : 'text-accent-rose'
                  }`}
                >
                  {diffLabel}
                </Text>
              </View>
            </View>
          </View>

          <View className='mt-3.5 pt-3 border-t border-brand-100'>
            <View className='flex items-center justify-between text-[11px] text-court-muted mb-2'>
              <Text>近 10 场走势（新 → 旧）</Text>
              <Text className='tabular-nums text-court-ink font-bold'>
                {stats.last10.wins}胜 {stats.last10.losses}负
              </Text>
            </View>
            <View className='flex items-center gap-1.5'>
              {Array.from({ length: 10 }, (_, idx) => {
                const res = stats.last10.results[idx];
                const cls =
                  res === true
                    ? 'bg-brand-500 text-white'
                    : res === false
                    ? 'bg-rose-400 text-white'
                    : 'bg-white/85 text-slate-400 border border-court-line';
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
        <AppButton block size='md' primaryCta onClick={handleCopyStats}>
          复制个人战绩发群
        </AppButton>
      </View>
    </View>
  );
}
