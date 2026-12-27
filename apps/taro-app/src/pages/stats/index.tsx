import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, ScrollView, Text, Textarea, View } from '@tarojs/components';
import Taro, {
  useDidShow,
  useRouter,
  useShareAppMessage,
  useShareTimeline
} from '@tarojs/taro';
import {
  Award,
  ChevronRight,
  Flame,
  MessageSquare,
  Swords,
  Trash2,
  TrendingUp,
  Trophy,
  UserPen
} from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { FloatingTabBar } from '@/components/FloatingTabBar';
import { GenderBadge } from '@/components/GenderBadge';
import {
  AppButton,
  PlayerAvatar,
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
import { buildDefaultAppSharePayload } from '@/core/shareDefaults';
import { type ProfileGender } from '@/core/userProfile';
import { copyTextWithToast } from '@/platform/clipboard';
import {
  cloudFeedbackSubmit,
  cloudGetUserProfile,
  cloudResolveAvatarUrls,
  cloudSaveUserProfile,
  cloudUploadAvatar,
  fetchCompletedHistory,
  isH5Preview
} from '@/platform/cloud';
import { profileStore, useUserProfile } from '@/store/profileStore';
import { tabBarStore } from '@/store/tabBarStore';
import { tournamentStore, useActiveTournament } from '@/store/tournamentStore';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const FEEDBACK_CATEGORIES = ['功能建议', '问题反馈', '其他'] as const;
const NON_CRITICAL_CACHE_KEYS = [
  'badminton_v7_active_tournament_v1',
  'badminton_v7_completed_history_v1',
  'local_completed_tournament_map_v2'
] as const;

type ChooseAvatarEvent = {
  detail?: {
    avatarUrl?: string;
  };
};

function clearNonCriticalLocalCache(): void {
  for (const key of NON_CRITICAL_CACHE_KEYS) {
    try {
      Taro.removeStorageSync(key);
    } catch {
      // ignore individual storage key failure
    }
    try {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.removeItem(key);
      }
    } catch {
      // ignore localStorage failure
    }
  }
  tournamentStore.resetToDefault();
}

export function StatsTabView({
  embedded = false,
  active = true,
  refreshNonce = 0
}: {
  embedded?: boolean;
  active?: boolean;
  refreshNonce?: number;
}) {
  const router = useRouter();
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
  const [draftAvatar, setDraftAvatar] = useState(userProfile.avatar);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [resolvedAvatarMap, setResolvedAvatarMap] = useState<Record<string, string>>({});

  // 意见反馈弹窗状态
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState<string>(FEEDBACK_CATEGORIES[0]);
  const [feedbackContent, setFeedbackContent] = useState('');
  const [feedbackContact, setFeedbackContact] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const mountedRef = useRef(false);
  const prevActiveRef = useRef(active);
  const prevNonceRef = useRef(refreshNonce);
  const autoOpenedEditRef = useRef(false);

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

  // 3-Tab 保活自动刷新：切回「我的」Tab 或 refreshNonce 递增时静默刷新
  useEffect(() => {
    const becameActive = !prevActiveRef.current && active;
    const nonceChanged = mountedRef.current && prevNonceRef.current !== refreshNonce;
    prevActiveRef.current = active;
    prevNonceRef.current = refreshNonce;
    if (becameActive || nonceChanged) {
      void loadData(true);
    }
  }, [active, refreshNonce, loadData]);

  // 独立路由访问带 ?editProfile=1 时自动展开名片编辑区
  useEffect(() => {
    if (embedded || autoOpenedEditRef.current) return;
    if (router.params?.editProfile === '1') {
      autoOpenedEditRef.current = true;
      setDraftName(userProfile.nickName);
      setDraftGender(userProfile.gender === 'female' ? 'female' : 'male');
      setDraftAvatar(userProfile.avatar);
      setEditingProfile(true);
    }
  }, [embedded, router.params?.editProfile, userProfile.nickName, userProfile.gender, userProfile.avatar]);

  // 解析 cloud:// 头像临时 HTTPS 链接
  useEffect(() => {
    const pending: string[] = [];
    for (const candidate of [userProfile.avatar, draftAvatar]) {
      const clean = String(candidate || '').trim();
      if (clean.startsWith('cloud://') && !resolvedAvatarMap[clean]) {
        pending.push(clean);
      }
    }
    if (pending.length === 0) return;
    let alive = true;
    void cloudResolveAvatarUrls(pending).then((mapped) => {
      if (!alive || Object.keys(mapped).length === 0) return;
      setResolvedAvatarMap((prev) => ({ ...prev, ...mapped }));
    });
    return () => {
      alive = false;
    };
  }, [userProfile.avatar, draftAvatar, resolvedAvatarMap]);

  const resolveDisplayAvatar = useCallback(
    (raw?: string): string => {
      const clean = String(raw || '').trim();
      if (!clean) return '';
      if (/^https?:\/\//i.test(clean)) return clean;
      if (clean.startsWith('cloud://')) return resolvedAvatarMap[clean] || '';
      return '';
    },
    [resolvedAvatarMap]
  );

  const handleOpenProfileEditor = () => {
    setDraftName(userProfile.nickName);
    setDraftGender(userProfile.gender === 'female' ? 'female' : 'male');
    setDraftAvatar(userProfile.avatar);
    setEditingProfile((prev) => !prev);
  };

  const handleChooseAvatar = async (e: ChooseAvatarEvent) => {
    const tempUrl = String(e?.detail?.avatarUrl || '').trim();
    if (!tempUrl || uploadingAvatar) return;
    setUploadingAvatar(true);
    Taro.showLoading({ title: '上传头像中...' });
    try {
      const res = await cloudUploadAvatar(tempUrl);
      if (!res.ok || !res.data?.fileID) {
        Taro.showToast({ title: res.error || '头像上传失败，请重试', icon: 'none' });
        return;
      }
      setDraftAvatar(res.data.fileID);
      Taro.showToast({ title: '头像已选择，点击保存生效', icon: 'none' });
    } finally {
      Taro.hideLoading();
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    if (savingProfile || uploadingAvatar) return;
    const finalAvatar = String(draftAvatar || userProfile.avatar || '').trim();
    const localRes = profileStore.saveLocalProfile({
      nickName: draftName,
      gender: draftGender as ProfileGender,
      avatar: finalAvatar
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
      if (cloudRes.ok && !cloudRes.offlineFallback) {
        profileStore.markCloudSynced();
      }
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

  const handleSubmitFeedback = async () => {
    const content = feedbackContent.trim();
    if (!content) {
      Taro.showToast({ title: '请输入反馈内容', icon: 'none' });
      return;
    }
    if (submittingFeedback) return;
    setSubmittingFeedback(true);
    try {
      const res = await cloudFeedbackSubmit({
        category: feedbackCategory,
        content,
        contact: feedbackContact.trim()
      });
      if (!res.ok) {
        Taro.showToast({ title: res.error || '提交失败，请稍后重试', icon: 'none' });
        return;
      }
      setFeedbackOpen(false);
      setFeedbackContent('');
      setFeedbackContact('');
      Taro.showToast({ title: '感谢反馈，我们已收到', icon: 'success' });
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleClearCache = () => {
    Taro.showModal({
      title: '清理本地缓存',
      content: '将清理本地草稿与历史缓存数据，保留您的登录态与个人名片，确认清理吗？',
      confirmText: '确认清理',
      success: (modalRes) => {
        if (!modalRes.confirm) return;
        clearNonCriticalLocalCache();
        void loadData(true);
        Taro.showToast({ title: '已清理本地缓存', icon: 'success' });
      }
    });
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

  const isViewingSelf = useMemo(() => {
    const myNick = String(userProfile.nickName || '').trim().toLowerCase();
    const cur = String(selectedPlayer || '').trim().toLowerCase();
    if (!cur) return true;
    if (!myNick) return true;
    return cur === myNick;
  }, [selectedPlayer, userProfile.nickName]);

  const openid = profileStore.getOpenId();

  const stats = useMemo(
    () =>
      computePersonalPerformance(
        history,
        selectedPlayer,
        windowType,
        Date.now(),
        isViewingSelf ? openid : undefined
      ),
    [history, selectedPlayer, windowType, isViewingSelf, openid]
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

  const displayUserAvatar = resolveDisplayAvatar(userProfile.avatar);
  const displayDraftAvatar = resolveDisplayAvatar(draftAvatar || userProfile.avatar);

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
              {playerCandidates.map((name) => {
                const isSelected = selectedPlayer === name;
                return (
                  <View
                    key={name}
                    onClick={() => setSelectedPlayer(name)}
                    className={`px-3.5 py-1.5 rounded-full flex-shrink-0 tap-pill ${
                      isSelected
                        ? 'bg-brand-500 text-white shadow-card'
                        : 'ios-glass-pill text-court-body'
                    }`}
                  >
                    <Text
                      className={`text-[12px] font-semibold whitespace-nowrap ${
                        isSelected ? 'text-white' : 'text-court-body'
                      }`}
                    >
                      {name}
                    </Text>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        )}

        {/* Apple 瓷釉玉光个人战绩仪表盘 */}
        <SurfaceCard variant='hero-dark' className='p-5 rounded-hero'>
          <View className='flex items-center justify-between gap-2'>
            <View className='flex items-center gap-3 min-w-0 flex-1'>
              <PlayerAvatar
                name={selectedPlayer || userProfile.nickName || '我'}
                gender={selectedGender || userProfile.gender}
                size='md'
                avatarUrl={isViewingSelf ? displayUserAvatar : undefined}
              />
              <View className='min-w-0 flex-1'>
                <View className='flex items-center gap-1.5'>
                  <Text className='text-[18px] font-bold text-court-ink truncate'>
                    {selectedPlayer || '我的战绩'}
                  </Text>
                  {selectedGender && <GenderBadge gender={selectedGender} compact />}
                </View>
                <View className='mt-0.5 flex items-center gap-1'>
                  {stats.currentStreak.type === 'win' && (
                    <Flame size={12} color='#D97706' strokeWidth={2} />
                  )}
                  <Text className='text-[12px] font-semibold text-accent-gold tabular-nums'>
                    {stats.currentStreak.type === 'win'
                      ? `${stats.currentStreak.count} 连胜`
                      : stats.currentStreak.type === 'loss'
                      ? `连败 ${stats.currentStreak.count} 场`
                      : '等待首胜'}
                  </Text>
                </View>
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
            <View className='sheet-up mt-4 p-3.5 rounded-control bg-court-soft flex flex-col gap-3'>
              <Text className='block text-[12px] font-semibold text-court-muted'>我的球友名片</Text>

              <View className='flex items-center justify-between gap-3'>
                <View className='flex items-center gap-2.5'>
                  <PlayerAvatar
                    name={draftName || userProfile.nickName || '我'}
                    gender={draftGender}
                    size='md'
                    avatarUrl={displayDraftAvatar}
                  />
                  <Text className='text-[12px] text-court-muted'>
                    {draftAvatar || userProfile.avatar ? '已设置头像' : '未设置头像'}
                  </Text>
                </View>
                {h5 ? (
                  <View
                    onClick={() =>
                      Taro.showToast({ title: '请在微信端选择头像', icon: 'none' })
                    }
                    className='h-[36px] px-3.5 rounded-full bg-white border border-black/[0.06] inline-flex items-center justify-center active:scale-95 transition-transform'
                  >
                    <Text className='text-[12px] font-semibold text-court-ink whitespace-nowrap'>
                      选择头像
                    </Text>
                  </View>
                ) : (
                  <Button
                    openType='chooseAvatar'
                    onChooseAvatar={handleChooseAvatar}
                    className='m-0 p-0 bg-transparent border-0 after:border-none'
                    style={{ background: 'transparent', lineHeight: 'normal' }}
                  >
                    <View className='h-[36px] px-3.5 rounded-full bg-white border border-black/[0.06] inline-flex items-center justify-center'>
                      <Text className='text-[12px] font-semibold text-court-ink whitespace-nowrap'>
                        {uploadingAvatar ? '上传中...' : '选择微信头像'}
                      </Text>
                    </View>
                  </Button>
                )}
              </View>

              <Input
                value={draftName}
                maxlength={20}
                cursorSpacing={96}
                onInput={(e) => setDraftName(e.detail.value)}
                placeholder='输入球友昵称'
                className='h-[40px] px-3 rounded-control bg-white text-court-ink text-[14px]'
              />

              <View className='flex items-center justify-between gap-2 pt-0.5'>
                <View className='flex items-center gap-2'>
                  {(['male', 'female'] as const).map((g) => {
                    const isSelected = draftGender === g;
                    return (
                      <View
                        key={g}
                        onClick={() => setDraftGender(g)}
                        className={`h-[44px] px-4 rounded-full inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors active:scale-95 ${
                          isSelected
                            ? g === 'male'
                              ? 'bg-accent-blue text-white'
                              : 'bg-accent-rose text-white'
                            : 'bg-white text-court-body'
                        }`}
                      >
                        <View
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected
                              ? 'bg-white'
                              : g === 'male'
                              ? 'bg-accent-blue'
                              : 'bg-accent-rose'
                          }`}
                        />
                        <Text
                          className={`text-[13px] font-semibold ${
                            isSelected ? 'text-white' : 'text-court-body'
                          }`}
                        >
                          {g === 'male' ? '男' : '女'}
                        </Text>
                      </View>
                    );
                  })}
                </View>
                <AppButton
                  size='md'
                  disabled={savingProfile || uploadingAvatar}
                  onClick={handleSaveProfile}
                >
                  {savingProfile ? '保存中...' : '保存'}
                </AppButton>
              </View>
            </View>
          )}

          <View className='mt-6 flex items-end justify-between gap-3'>
            <View>
              <Text className='block text-[12px] font-medium text-court-muted'>综合胜率</Text>
              <View className='mt-1.5'>
                <Text
                  className={`block text-[48px] font-black tabular-nums tracking-tight ${winRateColorClass}`}
                >
                  {winPct}%
                </Text>
              </View>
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
              <Text className='text-[11px] text-court-muted'>近 10 场</Text>
              <Text className='text-[11px] tabular-nums text-court-ink font-semibold'>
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
                    className={`flex-1 h-[26px] rounded-control flex items-center justify-center ${cls}`}
                  >
                    <Text className='text-[11px] font-bold'>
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
              <Text className='text-[26px] font-black text-court-ink tabular-nums tracking-tight'>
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
              <Text className='text-[26px] font-black text-court-ink tabular-nums tracking-tight'>
                {stats.matchesPlayed}
              </Text>
              <Text className='text-[12px] font-semibold text-court-muted'>局</Text>
            </View>
          </SurfaceCard>
          <SurfaceCard className='px-4 py-3.5'>
            <View className='flex items-center justify-between'>
              <Text className='text-[12px] font-medium text-court-muted'>场均净胜</Text>
              <TrendingUp
                size={15}
                color={stats.avgPointDiff >= 0 ? '#059669' : '#E11D48'}
                strokeWidth={1.8}
              />
            </View>
            <View className='mt-2 flex items-baseline gap-1'>
              <Text
                className={`text-[26px] font-black tabular-nums tracking-tight ${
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
              <Text className='text-[26px] font-black text-court-ink tabular-nums tracking-tight'>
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
                        <View className='w-[18px] flex-shrink-0'>
                          <Text className='text-[12px] font-bold text-court-muted tabular-nums'>
                            {idx + 1}
                          </Text>
                        </View>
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
                <View
                  onClick={() => {
                    if (embedded) {
                      tabBarStore.triggerSwitch(1);
                      Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
                    } else {
                      tabBarStore.triggerSwitch(1);
                      Taro.reLaunch({ url: '/pages/home/index' });
                    }
                  }}
                  className='px-3 py-1 rounded-full bg-brand-50 flex-shrink-0 tap-pill'
                >
                  <Text className='text-brand-700 text-[12px] font-semibold whitespace-nowrap'>
                    去发起
                  </Text>
                </View>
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

        {/* 轻量基础闭环 · 极简 Inset 入口条 */}
        <SurfaceCard className='overflow-hidden'>
          <View
            onClick={() => setFeedbackOpen(true)}
            className='px-4 py-3.5 flex items-center justify-between gap-3 active:bg-court-soft/80 transition-colors'
          >
            <View className='flex items-center gap-2.5'>
              <MessageSquare size={15} color='#6B7280' strokeWidth={1.85} />
              <Text className='text-[14px] font-medium text-court-ink'>意见反馈</Text>
            </View>
            <ChevronRight size={15} color='#9CA3AF' strokeWidth={1.85} />
          </View>
          <View
            onClick={handleClearCache}
            className='px-4 py-3.5 border-t border-court-line/60 flex items-center justify-between gap-3 active:bg-court-soft/80 transition-colors'
          >
            <View className='flex items-center gap-2.5'>
              <Trash2 size={15} color='#6B7280' strokeWidth={1.85} />
              <Text className='text-[14px] font-medium text-court-ink'>清理本地缓存</Text>
            </View>
            <ChevronRight size={15} color='#9CA3AF' strokeWidth={1.85} />
          </View>
        </SurfaceCard>
      </View>

      {feedbackOpen && (
        <View
          onClick={() => setFeedbackOpen(false)}
          className='fixed inset-0 z-50 bg-black/45 flex flex-col items-center justify-center p-5'
        >
          <View
            onClick={(e) => e.stopPropagation()}
            className='sheet-up w-full max-w-[340px] bg-white rounded-hero p-5 flex flex-col gap-3.5 shadow-elevated'
          >
            <Text className='block text-[16px] font-bold text-court-ink'>意见反馈</Text>
            <View className='flex items-center gap-2'>
              {FEEDBACK_CATEGORIES.map((cat) => {
                const selected = feedbackCategory === cat;
                return (
                  <View
                    key={cat}
                    onClick={() => setFeedbackCategory(cat)}
                    className={`px-3 py-1.5 rounded-full active:scale-95 transition-transform ${
                      selected ? 'bg-brand-500 text-white' : 'bg-court-soft text-court-body'
                    }`}
                  >
                    <Text
                      className={`text-[12px] font-semibold whitespace-nowrap ${
                        selected ? 'text-white' : 'text-court-body'
                      }`}
                    >
                      {cat}
                    </Text>
                  </View>
                );
              })}
            </View>
            <Textarea
              value={feedbackContent}
              maxlength={300}
              cursorSpacing={96}
              onInput={(e) => setFeedbackContent(e.detail.value)}
              placeholder='描述你遇到的问题或希望新增的功能...'
              className='w-full h-[104px] p-3 rounded-control bg-court-soft text-[13px] text-court-ink box-border'
            />
            <Input
              value={feedbackContact}
              maxlength={60}
              cursorSpacing={96}
              onInput={(e) => setFeedbackContact(e.detail.value)}
              placeholder='微信号或邮箱（选填，便于回访）'
              className='h-[40px] px-3 rounded-control bg-court-soft text-[13px] text-court-ink'
            />
            <View className='flex items-center gap-2.5 pt-1'>
              <AppButton
                variant='ghost'
                size='md'
                className='flex-1'
                onClick={() => setFeedbackOpen(false)}
              >
                取消
              </AppButton>
              <AppButton
                size='md'
                className='flex-1'
                disabled={submittingFeedback}
                onClick={handleSubmitFeedback}
              >
                {submittingFeedback ? '提交中...' : '提交反馈'}
              </AppButton>
            </View>
          </View>
        </View>
      )}

      {!embedded && <FloatingTabBar />}
    </View>
  );
}

export default function StatsPage() {
  useDidShow(() => {
    tabBarStore.setSelected(2);
  });

  useShareAppMessage(() => {
    const payload = buildDefaultAppSharePayload(2);
    return {
      title: payload.title,
      path: payload.path
    };
  });

  useShareTimeline(() => {
    const payload = buildDefaultAppSharePayload(2);
    return {
      title: payload.title,
      query: payload.timelineQuery
    };
  });

  return (
    <ErrorBoundary name='StatsPage'>
      <StatsTabView />
    </ErrorBoundary>
  );
}
