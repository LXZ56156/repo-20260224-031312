import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Input, ScrollView } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import { Award, Flame, Swords, TrendingUp, Trophy, UserPen } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { FloatingTabBar } from '@/components/FloatingTabBar';
import { GenderBadge } from '@/components/GenderBadge';
import {
  AppButton,
  SectionHeader,
  SegmentTabs,
  SkeletonCard,
  SurfaceCard
} from '@/components/ui';
import {
  computePersonalPerformance,
  formatPerformanceShareText,
  type CompletedTournamentSnapshot,
  type PerformanceWindow
} from '@/core/performanceStats';
import { getProfileInitials, type ProfileGender } from '@/core/userProfile';
import { copyTextWithToast } from '@/platform/clipboard';
import {
  cloudGetUserProfile,
  cloudSaveUserProfile,
  fetchCompletedHistory,
  isH5Preview
} from '@/platform/cloud';
import { profileStore, useUserProfile } from '@/store/profileStore';
import { tabBarStore } from '@/store/tabBarStore';
import { useActiveTournament } from '@/store/tournamentStore';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function StatsTabView({ embedded = false }: { embedded?: boolean }) {
  const userProfile = useUserProfile();
  const activeTournament = useActiveTournament();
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

  const filteredHistory = useMemo(() => {
    if (windowType === 'all') return history;
    const cutoff = Date.now() - THIRTY_DAYS_MS;
    return history.filter((snap) => snap.finishedAt >= cutoff);
  }, [history, windowType]);

  const playerCandidates = useMemo(() => {
    const names = new Set<string>();
    if (userProfile.nickName?.trim()) {
      names.add(userProfile.nickName.trim());
    }
    for (const snap of history) {
      for (const p of snap.players) {
        if (p.name?.trim()) names.add(p.name.trim());
      }
    }
    return Array.from(names);
  }, [history, userProfile.nickName]);

  const genderByName = useMemo(() => {
    const map = new Map<string, 'male' | 'female'>();
    const myNick = String(userProfile?.nickName || '').trim().toLowerCase();
    const myGender = userProfile?.gender;
    for (const p of activeTournament.players) {
      const key = String(p.name || '').trim().toLowerCase();
      if (key && (p.gender === 'male' || p.gender === 'female')) {
        map.set(key, p.gender);
      }
    }
    for (const snap of history) {
      for (const p of snap.players) {
        const key = String(p.name || '').trim().toLowerCase();
        if (key && !map.has(key) && (p.gender === 'male' || p.gender === 'female')) {
          map.set(key, p.gender);
        }
      }
    }
    if (myNick && (myGender === 'male' || myGender === 'female')) {
      map.set(myNick, myGender);
    }
    return map;
  }, [activeTournament.players, history, userProfile?.nickName, userProfile?.gender]);

  const selectedGender = useMemo(() => {
    const key = String(selectedPlayer || '').trim().toLowerCase();
    return key ? genderByName.get(key) : undefined;
  }, [selectedPlayer, genderByName]);

  const stats = useMemo(
    () => computePersonalPerformance(history, selectedPlayer, windowType),
    [history, selectedPlayer, windowType]
  );

  const winPct = Math.round(stats.winRate * 100);
  const winRateColorClass =
    stats.matchesPlayed === 0
      ? 'text-court-muted'
      : winPct >= 50
      ? 'text-brand-600'
      : 'text-court-ink';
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
    copyTextWithToast(text, '战绩卡已复制，去微信群粘贴吧');
  };

  const openDetail = (id: string) => {
    Taro.navigateTo({ url: `/pages/history-detail/index?id=${encodeURIComponent(id)}` });
  };

  return (
    <View className='min-h-screen bg-court-bg pb-32'>
      <SafeNavBar title='我的' />

      <View className='px-5 pt-3 flex flex-col gap-4 tab-page-fade'>
        <SegmentTabs
          value={windowType}
          onChange={setWindowType}
          options={[
            { key: 'all', label: '全部历史' },
            { key: 'last_30_days', label: '近 30 天' }
          ]}
        />

        {playerCandidates.length > 1 && (
          <ScrollView
            scrollX
            enableFlex
            showScrollbar={false}
            className='w-full whitespace-nowrap no-scrollbar scroll-fade-right'
          >
            <View className='inline-flex items-center gap-1.5 pr-8 pb-0.5'>
              {playerCandidates.map((name) => (
                <Text
                  key={name}
                  onClick={() => setSelectedPlayer(name)}
                  className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap flex-shrink-0 tap-pill ${
                    selectedPlayer === name
                      ? 'bg-court-ink text-white shadow-card'
                      : 'ios-glass-pill text-court-body'
                  }`}
                >
                  {name}
                </Text>
              ))}
            </View>
          </ScrollView>
        )}

        {/* Apple 瓷釉玉光个人战绩仪表盘 */}
        <SurfaceCard
          variant='hero-dark'
          className='p-5 rounded-hero'
        >
          <View className='flex items-center justify-between gap-2'>
            <View className='flex items-center gap-3 min-w-0 flex-1'>
              <View className='w-[44px] h-[44px] rounded-full bg-brand-50 border border-brand-200/70 flex items-center justify-center flex-shrink-0'>
                <Text className='text-[17px] font-extrabold text-brand-600'>
                  {getProfileInitials(selectedPlayer || userProfile.nickName)}
                </Text>
              </View>
              <View className='min-w-0 flex-1'>
                <View className='flex items-center gap-1.5'>
                  <Text className='text-[18px] font-bold text-court-ink truncate'>
                    {selectedPlayer || '我的战绩'}
                  </Text>
                  {selectedGender && (
                    <GenderBadge gender={selectedGender} compact />
                  )}
                </View>
                <Text className='block mt-0.5 text-[12px] font-semibold text-accent-gold'>
                  {streakBadge}
                </Text>
              </View>
            </View>
            <View
              onClick={handleOpenProfileEditor}
              className='px-3 py-1.5 rounded-full bg-court-soft border border-black/[0.04] inline-flex items-center gap-1 flex-shrink-0 active:scale-95 transition-transform'
            >
              <UserPen size={12} color='#111315' strokeWidth={1.85} />
              <Text className='text-[12px] font-semibold text-court-ink whitespace-nowrap'>
                {editingProfile ? '收起' : '名片'}
              </Text>
            </View>
          </View>

          {editingProfile && (
            <View className='sheet-up mt-4 p-3.5 rounded-control bg-court-soft space-y-2.5'>
              <Text className='block text-[12px] font-semibold text-court-muted'>我的球友名片</Text>
              <Input
                value={draftName}
                maxlength={20}
                onInput={(e) => setDraftName(e.detail.value)}
                placeholder='输入球友昵称'
                className='h-[38px] px-3 rounded-xl bg-white text-court-ink text-[14px]'
              />
              <View className='flex items-center justify-between gap-2 pt-0.5'>
                <View className='flex items-center gap-2'>
                  {(['male', 'female'] as const).map((g) => {
                    const active = draftGender === g;
                    return (
                      <View
                        key={g}
                        onClick={() => setDraftGender(g)}
                        className={`h-[34px] px-4 rounded-full inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold whitespace-nowrap transition-colors active:scale-95 ${
                          active
                            ? g === 'male'
                              ? 'bg-accent-blue text-white'
                              : 'bg-accent-rose text-white'
                            : 'bg-white text-court-body'
                        }`}
                      >
                        <View
                          className={`w-1.5 h-1.5 rounded-full ${
                            active
                              ? 'bg-white'
                              : g === 'male'
                              ? 'bg-accent-blue'
                              : 'bg-accent-rose'
                          }`}
                        />
                        <Text className='leading-none'>{g === 'male' ? '男' : '女'}</Text>
                      </View>
                    );
                  })}
                </View>
                <View
                  onClick={handleSaveProfile}
                  className='app-btn-primary h-[34px] px-5 rounded-full inline-flex items-center justify-center text-[13px] font-semibold whitespace-nowrap active:scale-95 transition-transform'
                >
                  <Text className='leading-none'>{savingProfile ? '保存中...' : '保存'}</Text>
                </View>
              </View>
            </View>
          )}

          <View className='mt-6 flex items-end justify-between gap-3'>
            <View>
              <Text className='block text-[12px] font-medium text-court-muted'>综合胜率</Text>
              <Text
                className={`block text-[48px] leading-none font-black tabular-nums mt-1.5 tracking-tight ${winRateColorClass}`}
              >
                {winPct}%
              </Text>
            </View>
            <View className='flex items-center gap-5 text-right pb-1'>
              <View>
                <Text className='block text-[11px] text-court-muted'>胜 / 负</Text>
                <Text className='block text-[17px] font-bold text-court-ink tabular-nums mt-0.5'>
                  {stats.wins} - {stats.losses}
                </Text>
              </View>
              <View>
                <Text className='block text-[11px] text-court-muted'>净胜分</Text>
                <Text
                  className={`block text-[17px] font-bold tabular-nums mt-0.5 ${
                    stats.pointDiff >= 0 ? 'text-brand-600' : 'text-accent-rose'
                  }`}
                >
                  {diffLabel}
                </Text>
              </View>
            </View>
          </View>

          <View className='mt-5 pt-4 border-t border-court-line/70'>
            <View className='flex items-center justify-between text-[11px] text-court-muted mb-2.5'>
              <View className='flex items-center gap-1.5'>
                <Text>近 10 场</Text>
                <Text className='text-[10px] text-court-muted/75'>最新在左</Text>
              </View>
              <Text className='tabular-nums text-court-ink font-semibold'>
                {stats.last10.wins}胜 {stats.last10.losses}负
              </Text>
            </View>
            <View className='flex items-center gap-1.5'>
              {Array.from({ length: 10 }, (_, idx) => {
                const res = stats.last10.results[idx];
                const cls =
                  res === true
                    ? 'bg-brand-50 text-brand-600 border border-brand-200/70'
                    : res === false
                    ? 'bg-rose-50 text-accent-rose border border-rose-200/70'
                    : 'bg-court-soft text-court-muted/50';
                return (
                  <View
                    key={idx}
                    className={`flex-1 h-[26px] rounded-lg flex items-center justify-center ${cls}`}
                  >
                    <Text className='text-[11px] font-bold leading-none'>
                      {res === true ? '胜' : res === false ? '负' : '·'}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        </SurfaceCard>

        {/* 4 格 Bento 核心指标（带矢量微图标） */}
        <View className='grid grid-cols-2 gap-3'>
          <SurfaceCard className='px-4 py-3.5'>
            <View className='flex items-center justify-between'>
              <Text className='text-[12px] font-medium text-court-muted'>完赛球局</Text>
              <Trophy size={15} color='#9CA3AF' strokeWidth={1.8} />
            </View>
            <View className='mt-2 flex items-baseline gap-1'>
              <Text className='text-[26px] leading-none font-black text-court-ink tabular-nums tracking-tight'>
                {stats.tournamentsCompleted}
              </Text>
              <Text className='text-[12px] font-semibold text-court-muted'>场</Text>
            </View>
          </SurfaceCard>
          <SurfaceCard className='px-4 py-3.5'>
            <View className='flex items-center justify-between'>
              <Text className='text-[12px] font-medium text-court-muted'>累计对局</Text>
              <Swords size={15} color='#9CA3AF' strokeWidth={1.8} />
            </View>
            <View className='mt-2 flex items-baseline gap-1'>
              <Text className='text-[26px] leading-none font-black text-court-ink tabular-nums tracking-tight'>
                {stats.matchesPlayed}
              </Text>
              <Text className='text-[12px] font-semibold text-court-muted'>局</Text>
            </View>
          </SurfaceCard>
          <SurfaceCard className='px-4 py-3.5'>
            <View className='flex items-center justify-between'>
              <Text className='text-[12px] font-medium text-court-muted'>场均净胜</Text>
              <TrendingUp size={15} color={stats.avgPointDiff >= 0 ? '#059669' : '#E11D48'} strokeWidth={1.8} />
            </View>
            <View className='mt-2 flex items-baseline gap-1'>
              <Text
                className={`text-[26px] leading-none font-black tabular-nums tracking-tight ${
                  stats.avgPointDiff >= 0 ? 'text-brand-600' : 'text-accent-rose'
                }`}
              >
                {avgDiffLabel}
              </Text>
              <Text
                className={`text-[12px] font-semibold ${
                  stats.avgPointDiff >= 0 ? 'text-brand-600/80' : 'text-accent-rose/80'
                }`}
              >
                分
              </Text>
            </View>
          </SurfaceCard>
          <SurfaceCard className='px-4 py-3.5'>
            <View className='flex items-center justify-between'>
              <Text className='text-[12px] font-medium text-court-muted'>最高连胜</Text>
              <Flame size={15} color='#D97706' strokeWidth={1.8} />
            </View>
            <View className='mt-2 flex items-baseline gap-1'>
              <Text className='text-[26px] leading-none font-black text-court-ink tabular-nums tracking-tight'>
                {stats.bestWinStreak}
              </Text>
              <Text className='text-[12px] font-semibold text-court-muted'>连胜</Text>
            </View>
          </SurfaceCard>
        </View>

        {/* 黄金搭档 */}
        <SurfaceCard className='p-5 flex flex-col gap-4'>
          <View className='flex items-center justify-between'>
            <Text className='text-[15px] font-bold text-court-ink'>黄金搭档</Text>
            <Award size={16} color='#D97706' strokeWidth={1.85} />
          </View>
          {stats.partnerSynergy.length === 0 ? (
            <Text className='block text-[13px] text-court-muted py-1'>暂无双打合拍记录</Text>
          ) : (
            <View className='flex flex-col gap-3.5'>
              {stats.partnerSynergy.slice(0, 3).map((p, idx) => {
                const pPct = Math.round(p.winRate * 100);
                const pLow = pPct < 50;
                const pDiff = p.pointDiff > 0 ? `+${p.pointDiff}` : `${p.pointDiff}`;
                return (
                  <View key={p.partnerName} className='flex flex-col gap-2'>
                    <View className='flex items-center justify-between gap-2'>
                      <View className='flex items-center gap-2 min-w-0 flex-1'>
                        <Text className='text-[12px] font-bold text-court-muted w-[18px] tabular-nums'>
                          {idx + 1}
                        </Text>
                        <Text className='text-[14px] font-semibold text-court-ink truncate'>
                          {p.partnerName}
                        </Text>
                        <Text className='text-[11px] text-court-muted flex-shrink-0 tabular-nums'>
                          {p.matches} 局
                        </Text>
                      </View>
                      <Text className='text-[12px] font-bold tabular-nums flex-shrink-0'>
                        <Text className={pLow ? 'text-accent-gold' : 'text-brand-600'}>
                          {pPct}%
                        </Text>
                        <Text className='text-court-muted/60'> · </Text>
                        <Text
                          className={
                            p.pointDiff > 0
                              ? 'text-court-ink'
                              : p.pointDiff < 0
                              ? 'text-accent-rose'
                              : 'text-court-muted'
                          }
                        >
                          {pDiff}
                        </Text>
                      </Text>
                    </View>
                    <View className='h-[6px] rounded-full bg-court-soft overflow-hidden'>
                      <View
                        className={`h-full rounded-full ${
                          pLow ? 'bg-court-muted/50' : 'bg-brand-500'
                        }`}
                        style={{ width: `${pPct}%` }}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </SurfaceCard>

        {/* 历史完赛档案 · iOS Inset Grouped List */}
        <View className='flex flex-col gap-3'>
          <SectionHeader
            title='历史完赛档案'
            right={
              <Text className='text-[12px] font-medium text-court-muted tabular-nums'>
                {filteredHistory.length} 场
              </Text>
            }
          />
          {loading ? (
            <SkeletonCard variant='list' />
          ) : filteredHistory.length === 0 ? (
            <SurfaceCard className='p-4 flex items-center justify-between gap-3'>
              <Text className='text-[13px] text-court-muted'>
                {windowType === 'last_30_days' ? '近 30 天暂无完赛记录' : '还没有完赛球局记录'}
              </Text>
              {windowType === 'all' && (
                <Text
                  onClick={() => {
                    if (embedded) {
                      tabBarStore.triggerSwitch(1);
                    } else {
                      tabBarStore.triggerSwitch(1);
                      Taro.reLaunch({ url: '/pages/home/index' });
                    }
                  }}
                  className='px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-[12px] font-semibold whitespace-nowrap flex-shrink-0 tap-pill'
                >
                  去发起
                </Text>
              )}
            </SurfaceCard>
          ) : (
            <SurfaceCard className='overflow-hidden'>
              {filteredHistory.map((snap, idx) => (
                <View
                  key={snap.id}
                  onClick={() => openDetail(snap.id)}
                  className={`px-4 py-4 flex items-center justify-between gap-3 active:bg-court-soft/80 transition-colors ${
                    idx > 0 ? 'border-t border-court-line/60' : ''
                  }`}
                >
                  <View className='min-w-0 flex-1'>
                    <Text className='block text-[15px] font-semibold text-court-ink truncate'>
                      {snap.name}
                    </Text>
                    <View className='mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-court-muted tabular-nums'>
                      <Text className='whitespace-nowrap'>{snap.modeLabel}</Text>
                      <Text className='whitespace-nowrap'>{snap.pointsPerGame}分制</Text>
                      <Text className='whitespace-nowrap'>{snap.matches.length}局</Text>
                      <Text className='whitespace-nowrap'>{snap.updatedAtLabel}</Text>
                    </View>
                  </View>
                  <Text className='text-[12px] font-semibold text-brand-600 flex-shrink-0 whitespace-nowrap'>
                    详情 →
                  </Text>
                </View>
              ))}
            </SurfaceCard>
          )}
        </View>
        <View className='pt-1'>
          <AppButton block size='md' primaryCta onClick={handleCopyStats}>
            复制个人战绩发群
          </AppButton>
        </View>
      </View>
      {!embedded && <FloatingTabBar />}
    </View>
  );
}

export default function StatsPage() {
  useDidShow(() => {
    tabBarStore.setSelected(2);
  });
  return (
    <ErrorBoundary name='StatsPage'>
      <StatsTabView />
    </ErrorBoundary>
  );
}
