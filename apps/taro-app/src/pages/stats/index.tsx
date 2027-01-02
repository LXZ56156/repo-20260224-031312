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
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flame,
  MessageSquare,
  Shield,
  Swords,
  Trash2,
  TrendingUp,
  Trophy,
  UserPen,
  Zap
} from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { FloatingTabBar } from '@/components/FloatingTabBar';
import { GenderBadge } from '@/components/GenderBadge';
import {
  AppButton,
  ModalSheet,
  PillTag,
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
import { COLORS, PLACEHOLDER_STYLE } from '../../theme/tokens';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const FEEDBACK_CATEGORIES = ['功能建议', '问题反馈', '其他'] as const;
const STATS_HISTORY_CACHE_KEY = 'badminton_v7_stats_history_cache_v1';
const ACTIVE_TOURNAMENT_CACHE_KEY = 'badminton_v7_active_tournament_v1';
const NON_CRITICAL_CACHE_KEYS = [
  'badminton_v7_completed_history_v1',
  'local_completed_tournament_map_v2',
  'badminton_v7_launch_prefs_v1',
  STATS_HISTORY_CACHE_KEY
] as const;
const NON_CRITICAL_CACHE_PREFIXES = [
  'badminton_v7_home_cloud_cache_v1',
  'badminton_v7_stats_history_cache_v1',
  'badminton_v7_water_'
] as const;
const PROTECTED_CORE_KEYS = new Set<string>([
  'badminton_v7_user_profile_v1',
  'userProfile',
  'openid',
  'BADMINTON_CACHED_OPENID_V1',
  ACTIVE_TOURNAMENT_CACHE_KEY
]);

interface StatsHistoryCachePayload {
  openid: string;
  savedAt: number;
  history: CompletedTournamentSnapshot[];
}

function resolveStatsHistoryCacheKey(openid: string): string {
  return `${STATS_HISTORY_CACHE_KEY}:${openid}`;
}

function readStatsHistoryCache(openid: string): CompletedTournamentSnapshot[] | null {
  const cleanOpenId = String(openid || '').trim();
  if (!cleanOpenId) return null;
  try {
    const raw = Taro.getStorageSync(resolveStatsHistoryCacheKey(cleanOpenId));
    if (!raw || typeof raw !== 'object') return null;
    const parsed = raw as Partial<StatsHistoryCachePayload>;
    if (parsed.openid !== cleanOpenId || !Array.isArray(parsed.history)) return null;
    return parsed.history;
  } catch {
    return null;
  }
}

function writeStatsHistoryCache(
  openid: string,
  list: CompletedTournamentSnapshot[]
): void {
  const cleanOpenId = String(openid || '').trim();
  if (!cleanOpenId) return;
  try {
    const payload: StatsHistoryCachePayload = {
      openid: cleanOpenId,
      savedAt: Date.now(),
      history: list
    };
    Taro.setStorageSync(resolveStatsHistoryCacheKey(cleanOpenId), payload);
  } catch {
    // ignore storage write error
  }
}

type ChooseAvatarEvent = {
  detail?: {
    avatarUrl?: string;
  };
};

function matchesNonCriticalPrefix(key: string): boolean {
  return NON_CRITICAL_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function removeStorageKeySafe(key: string): void {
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

function clearNonCriticalLocalCache(): void {
  const keysToClear = new Set<string>(NON_CRITICAL_CACHE_KEYS);
  const activeState = tournamentStore.getState();
  const hasActiveRunningTournament = activeState.status === 'running';

  // 非进行中的本地草稿允许清理；进行中球局与用户核心档案严格保留
  if (!hasActiveRunningTournament) {
    keysToClear.add(ACTIVE_TOURNAMENT_CACHE_KEY);
  }

  try {
    const info = Taro.getStorageInfoSync();
    if (Array.isArray(info?.keys)) {
      for (const key of info.keys) {
        if (typeof key === 'string' && matchesNonCriticalPrefix(key)) {
          keysToClear.add(key);
        }
      }
    }
  } catch {
    // ignore getStorageInfoSync failure
  }

  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      for (let i = 0; i < globalThis.localStorage.length; i += 1) {
        const key = globalThis.localStorage.key(i);
        if (key && matchesNonCriticalPrefix(key)) {
          keysToClear.add(key);
        }
      }
    }
  } catch {
    // ignore localStorage enumeration failure
  }

  for (const key of keysToClear) {
    if (PROTECTED_CORE_KEYS.has(key)) {
      if (key !== ACTIVE_TOURNAMENT_CACHE_KEY || hasActiveRunningTournament) {
        continue;
      }
    }
    removeStorageKeySafe(key);
  }

  if (!hasActiveRunningTournament) {
    tournamentStore.resetToDefault();
  }
}

export function StatsTabView({
  embedded = false,
  active = true,
  refreshNonce = 0,
  refreshSignal = 0
}: {
  embedded?: boolean;
  active?: boolean;
  refreshNonce?: number;
  refreshSignal?: number;
}) {
  const router = useRouter();
  const userProfile = useUserProfile();
  const activeTournament = useActiveTournament();
  const h5 = isH5Preview();
  const initialCachedHistory = useMemo(() => {
    if (h5) return null;
    const initialOpenId = profileStore.getOpenId();
    if (!initialOpenId) return null;
    return readStatsHistoryCache(initialOpenId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [windowType, setWindowType] = useState<PerformanceWindow>('all');
  const [history, setHistory] = useState<CompletedTournamentSnapshot[]>(
    () => initialCachedHistory || []
  );
  const [selectedPlayer, setSelectedPlayer] = useState<string>(
    () =>
      userProfile.nickName ||
      initialCachedHistory?.[0]?.players?.[0]?.name ||
      (h5 ? '林子轩' : '')
  );
  const [loading, setLoading] = useState(() => initialCachedHistory === null);
  const [recentExpanded, setRecentExpanded] = useState(false);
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

  const combinedRefreshToken = refreshNonce + refreshSignal;
  const mountedRef = useRef(false);
  const prevActiveRef = useRef(active);
  const prevRefreshRef = useRef(combinedRefreshToken);
  const autoOpenedEditRef = useRef(false);
  const manualPickedRef = useRef(false);
  const uploadingAvatarRef = useRef(false);
  const savingProfileRef = useRef(false);
  const submittingFeedbackRef = useRef(false);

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
        if (!manualPickedRef.current) {
          setSelectedPlayer(profileStore.getState().nickName || remoteRes.data.profile.nickName);
        }
      } else {
        const firstPlayer = list[0]?.players[0]?.name;
        if (firstPlayer) setSelectedPlayer((prev) => prev || firstPlayer);
      }
      if (!h5) {
        const currentOpenId = profileStore.getOpenId();
        if (currentOpenId) {
          writeStatsHistoryCache(currentOpenId, list);
        }
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [h5]);

  useEffect(() => {
    void loadData(initialCachedHistory !== null);
    mountedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  useEffect(() => {
    const becameActive = !prevActiveRef.current && active;
    const refreshChanged = mountedRef.current && prevRefreshRef.current !== combinedRefreshToken;
    prevActiveRef.current = active;
    prevRefreshRef.current = combinedRefreshToken;
    if (becameActive || refreshChanged) {
      void loadData(true);
    }
  }, [active, combinedRefreshToken, loadData]);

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
    if (!tempUrl || uploadingAvatarRef.current || uploadingAvatar) return;
    uploadingAvatarRef.current = true;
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
      uploadingAvatarRef.current = false;
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    if (savingProfileRef.current || savingProfile || uploadingAvatarRef.current || uploadingAvatar) {
      return;
    }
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
    const initialStorageError = profileStore.getLastStorageError();
    savingProfileRef.current = true;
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
      const storageError = profileStore.getLastStorageError() || initialStorageError;
      manualPickedRef.current = false;
      setSelectedPlayer(localRes.profile.nickName);
      setEditingProfile(false);
      if (storageError) {
        Taro.showToast({
          title:
            cloudRes.ok && !cloudRes.offlineFallback
              ? '已同步云端，但本地存储已满请清理缓存'
              : '本地存储空间已满，请先清理本地缓存',
          icon: 'none',
          duration: 2400
        });
      } else {
        Taro.showToast({
          title: cloudRes.offlineFallback
            ? '名片已保存（本地）'
            : cloudRes.ok
            ? '名片已同步至云端'
            : '已存本地，云端同步稍后重试',
          icon: 'none'
        });
      }
    } finally {
      savingProfileRef.current = false;
      setSavingProfile(false);
    }
  };

  const handleSubmitFeedback = async () => {
    const content = feedbackContent.trim();
    if (!content) {
      Taro.showToast({ title: '请输入反馈内容', icon: 'none' });
      return;
    }
    if (submittingFeedbackRef.current || submittingFeedback) return;
    submittingFeedbackRef.current = true;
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
      submittingFeedbackRef.current = false;
      setSubmittingFeedback(false);
    }
  };

  const handleClearCache = () => {
    Taro.showModal({
      title: '清理本地缓存',
      content: '将清理本地历史与偏好缓存，保留您的登录态、个人名片及进行中球局，确认清理吗？',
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

  // 始终将当前用户昵称置顶在第一位
  const playerCandidates = useMemo(() => {
    const myNick = String(userProfile.nickName || '').trim();
    const result: string[] = [];
    const seen = new Set<string>();
    if (myNick) {
      result.push(myNick);
      seen.add(myNick.toLowerCase());
    }
    for (const snap of history) {
      for (const p of snap.players) {
        const clean = String(p.name || '').trim();
        const key = clean.toLowerCase();
        if (clean && !seen.has(key)) {
          seen.add(key);
          result.push(clean);
        }
      }
    }
    return result;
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

  const myNickName = String(userProfile.nickName || '').trim();

  // 新设备首次从云端水合出本人昵称且用户未手动切人时，自动切回本人
  useEffect(() => {
    if (manualPickedRef.current || !myNickName) return;
    if (playerCandidates.includes(myNickName) && selectedPlayer !== myNickName) {
      setSelectedPlayer(myNickName);
    }
  }, [myNickName, playerCandidates, selectedPlayer]);

  const isViewingSelf = useMemo(() => {
    const myNick = myNickName.toLowerCase();
    const cur = String(selectedPlayer || '').trim().toLowerCase();
    if (!cur) return true;
    if (!myNick) return false;
    return cur === myNick;
  }, [selectedPlayer, myNickName]);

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

  const hasInsights = Boolean(stats.topRival || stats.clutchWins > 0);
  const recentTop10 = useMemo(() => stats.recentMatches.slice(0, 10), [stats.recentMatches]);
  const showCandidateFade = playerCandidates.length > 4;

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
            enhanced
            enableFlex
            showScrollbar={false}
            className={`w-full whitespace-nowrap no-scrollbar ${
              showCandidateFade ? 'scroll-fade-right' : ''
            }`}
          >
            <View
              className={`inline-flex items-center gap-1.5 pb-0.5 flex-shrink-0 w-max ${
                showCandidateFade ? 'pr-8' : 'pr-1'
              }`}
            >
              {playerCandidates.map((name) => (
                <PillTag
                  key={name}
                  size='sm'
                  tone='default'
                  active={selectedPlayer === name}
                  onClick={() => {
                    manualPickedRef.current = true;
                    setSelectedPlayer(name);
                    setRecentExpanded(false);
                  }}
                >
                  {name}
                </PillTag>
              ))}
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
                    <Flame size={12} color={COLORS.accent.gold} strokeWidth={2} />
                  )}
                  <Text
                    className={`text-[12px] font-semibold tabular-nums ${
                      stats.currentStreak.type === 'win'
                        ? 'text-accent-gold'
                        : 'text-court-secondary'
                    }`}
                  >
                    {stats.currentStreak.type === 'win'
                      ? `${stats.currentStreak.count} 连胜`
                      : stats.currentStreak.type === 'loss'
                      ? `${stats.currentStreak.count} 连败`
                      : '等待首胜'}
                  </Text>
                </View>
              </View>
            </View>

            <View className='flex items-center gap-1.5 flex-shrink-0'>
              {!isViewingSelf && myNickName && (
                <PillTag
                  size='sm'
                  tone='brand'
                  onClick={() => {
                    manualPickedRef.current = false;
                    setSelectedPlayer(myNickName);
                    setRecentExpanded(false);
                  }}
                >
                  回到我
                </PillTag>
              )}
              <PillTag size='sm' tone='muted' onClick={handleOpenProfileEditor}>
                <UserPen size={12} color={COLORS.court.ink} strokeWidth={1.85} />
                <Text className='leading-none text-court-ink whitespace-nowrap'>
                  {editingProfile ? '收起' : '名片'}
                </Text>
              </PillTag>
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
                    className='h-[42px] px-4 rounded-full bg-white border border-black/[0.06] inline-flex items-center justify-center tap-pill'
                  >
                    <Text className='text-[12px] font-semibold text-court-ink leading-none whitespace-nowrap'>
                      选择头像
                    </Text>
                  </View>
                ) : (
                  <Button
                    openType='chooseAvatar'
                    onChooseAvatar={handleChooseAvatar}
                    className='!m-0 !p-0 !w-auto !bg-transparent !border-0 after:!border-none'
                    style={{ background: 'transparent', lineHeight: 'normal' }}
                  >
                    <View className='h-[42px] px-4 rounded-full bg-white border border-black/[0.06] inline-flex items-center justify-center'>
                      <Text className='text-[12px] font-semibold text-court-ink leading-none whitespace-nowrap'>
                        {uploadingAvatar ? '上传中...' : '选择微信头像'}
                      </Text>
                    </View>
                  </Button>
                )}
              </View>

              <View className='input-shell bg-white h-[40px] px-3 flex items-center'>
                <Input
                  value={draftName}
                  maxlength={20}
                  cursorSpacing={96}
                  onInput={(e) => setDraftName(e.detail.value)}
                  placeholder='输入球友昵称'
                  placeholderStyle={PLACEHOLDER_STYLE}
                  className='w-full h-full text-court-ink text-[14px]'
                />
              </View>

              <View className='flex items-center justify-between gap-2 pt-0.5'>
                <View className='flex items-center gap-2'>
                  {(['male', 'female'] as const).map((g) => {
                    const isSelected = draftGender === g;
                    return (
                      <View
                        key={g}
                        onClick={() => setDraftGender(g)}
                        className={`h-[44px] px-4 rounded-full inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors tap-pill ${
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
                          className={`text-[13px] font-semibold leading-none ${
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
                  loading={savingProfile}
                  disabled={uploadingAvatar}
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
              <View className='mt-2'>
                <Text
                  className={`block text-[48px] leading-none font-black tabular-nums tracking-tight ${winRateColorClass}`}
                >
                  {winPct}%
                </Text>
              </View>
            </View>
            <View className='flex items-center gap-5 text-right pb-0.5'>
              <View>
                <Text className='block text-[12px] text-court-muted'>胜 / 负</Text>
                <Text className='block text-[17px] font-bold text-court-ink tabular-nums mt-0.5'>
                  {stats.wins} - {stats.losses}
                </Text>
              </View>
              <View>
                <Text className='block text-[12px] text-court-muted'>净胜分</Text>
                <Text
                  className={`block text-[17px] font-bold tabular-nums mt-0.5 ${
                    stats.pointDiff >= 0 ? 'text-brand-600' : 'text-court-secondary'
                  }`}
                >
                  {diffLabel}
                </Text>
              </View>
            </View>
          </View>

          {/* Apple Fitness 风格「近 10 场」可展开明细 */}
          <View className='mt-5 pt-1'>
            <View
              onClick={() => {
                if (recentTop10.length > 0) setRecentExpanded((prev) => !prev);
              }}
              className='flex items-center justify-between mb-2.5'
            >
              <Text className='text-[12px] font-medium text-court-muted'>近 10 局</Text>
              <View className='flex items-center gap-1'>
                <Text className='text-[12px] tabular-nums text-court-ink font-semibold'>
                  {stats.last10.wins}胜 {stats.last10.losses}负
                </Text>
                {recentTop10.length > 0 &&
                  (recentExpanded ? (
                    <ChevronUp size={14} color={COLORS.court.muted} strokeWidth={2} />
                  ) : (
                    <ChevronDown size={14} color={COLORS.court.muted} strokeWidth={2} />
                  ))}
              </View>
            </View>

            <View
              onClick={() => {
                if (recentTop10.length > 0) setRecentExpanded((prev) => !prev);
              }}
              className='flex items-center gap-1.5'
            >
              {Array.from({ length: 10 }, (_, idx) => {
                const res = stats.last10.results[idx];
                const isLatest = idx === 0 && res !== undefined;
                const cls =
                  res === true
                    ? isLatest
                      ? 'bg-brand-500 text-white shadow-card'
                      : 'bg-brand-500/85 text-white'
                    : res === false
                    ? isLatest
                      ? 'bg-amber-50 text-accent-gold border border-amber-200/80 shadow-card'
                      : 'bg-court-soft text-court-secondary'
                    : 'bg-court-soft text-court-muted/45';
                return (
                  <View
                    key={idx}
                    className={`flex-1 h-[24px] rounded-full flex items-center justify-center transition-transform ${cls} ${
                      isLatest ? 'scale-[1.05]' : ''
                    }`}
                  >
                    <Text className='text-[11px] font-bold leading-none'>
                      {res === true ? '胜' : res === false ? '负' : '·'}
                    </Text>
                  </View>
                );
              })}
            </View>

            {recentExpanded && recentTop10.length > 0 && (
              <View className='sheet-up mt-3 flex flex-col'>
                {recentTop10.map((m, idx) => {
                  const isClutch = m.win && m.myScore - m.oppScore <= 2;
                  const oppText = m.opponentNames.filter(Boolean).join(' / ');
                  return (
                    <View
                      key={`${m.tournamentId}_${m.matchId}_${idx}`}
                      className={`py-2 flex items-center justify-between gap-2 ${
                        idx > 0 ? 'border-t border-court-line/60' : ''
                      }`}
                    >
                      <View className='flex items-center gap-2 min-w-0 flex-1'>
                        <View
                          className={`w-2 h-2 rounded-full flex-shrink-0 ${
                            m.win ? 'bg-brand-500' : 'bg-court-placeholder'
                          }`}
                        />
                        <View className='min-w-0 flex-1'>
                          <View className='flex items-center gap-1.5'>
                            <Text className='text-[12px] font-semibold text-court-ink truncate'>
                              {m.partnerName === '单打' ? '单打' : `搭档 ${m.partnerName}`}
                            </Text>
                            {isClutch && (
                              <View className='px-1.5 py-0.5 rounded bg-amber-50 flex-shrink-0'>
                                <Text className='text-[11px] font-bold text-accent-gold leading-none'>
                                  险胜
                                </Text>
                              </View>
                            )}
                          </View>
                          <Text className='block text-[12px] text-court-muted truncate mt-0.5'>
                            vs {oppText}
                          </Text>
                        </View>
                      </View>
                      <Text
                        className={`text-[13px] font-bold tabular-nums whitespace-nowrap flex-shrink-0 ${
                          m.win ? 'text-brand-600' : 'text-court-muted'
                        }`}
                      >
                        {m.myScore} : {m.oppScore}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </SurfaceCard>

        {/* 4 格 Bento 核心指标（统一微底托图标） */}
        <View className='grid grid-cols-2 gap-3'>
          <SurfaceCard className='px-4 py-3.5'>
            <View className='flex items-center justify-between'>
              <Text className='text-[12px] font-medium text-court-muted'>完赛球局</Text>
              <View className='w-7 h-7 rounded-[9px] bg-court-soft flex items-center justify-center'>
                <Trophy size={14} color={COLORS.court.muted} strokeWidth={1.85} />
              </View>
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
              <View className='w-7 h-7 rounded-[9px] bg-court-soft flex items-center justify-center'>
                <Swords size={14} color={COLORS.court.muted} strokeWidth={1.85} />
              </View>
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
              <View className='w-7 h-7 rounded-[9px] bg-court-soft flex items-center justify-center'>
                <TrendingUp
                  size={14}
                  color={stats.avgPointDiff >= 0 ? COLORS.brand[600] : COLORS.court.secondary}
                  strokeWidth={1.85}
                />
              </View>
            </View>
            <View className='mt-2 flex items-baseline gap-1'>
              <Text
                className={`text-[26px] font-black tabular-nums tracking-tight ${
                  stats.avgPointDiff >= 0 ? 'text-brand-600' : 'text-court-secondary'
                }`}
              >
                {avgDiffLabel}
              </Text>
              <Text
                className={`text-[12px] font-semibold ${
                  stats.avgPointDiff >= 0 ? 'text-brand-600/80' : 'text-court-muted'
                }`}
              >
                分
              </Text>
            </View>
          </SurfaceCard>
          <SurfaceCard className='px-4 py-3.5'>
            <View className='flex items-center justify-between'>
              <Text className='text-[12px] font-medium text-court-muted'>最高连胜</Text>
              <View className='w-7 h-7 rounded-[9px] bg-court-soft flex items-center justify-center'>
                <Flame size={14} color={COLORS.accent.gold} strokeWidth={1.85} />
              </View>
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
            <Award size={16} color={COLORS.accent.gold} strokeWidth={1.85} />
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
                        <Text className='text-[12px] text-court-muted flex-shrink-0 tabular-nums'>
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
                              ? 'text-court-secondary'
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

        {/* 对局洞察：最难缠对手 & 险胜局（数据不足时优雅隐藏） */}
        {hasInsights && (
          <View
            className={`grid gap-3 ${
              stats.topRival && stats.clutchWins > 0 ? 'grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {stats.topRival && (
              <SurfaceCard className='px-4 py-3.5 flex flex-col gap-2'>
                <View className='flex items-center justify-between'>
                  <Text className='text-[12px] font-medium text-court-muted'>最难缠对手</Text>
                  <View className='w-7 h-7 rounded-[9px] bg-rose-50 flex items-center justify-center'>
                    <Shield size={14} color={COLORS.accent.rose} strokeWidth={1.85} />
                  </View>
                </View>
                <Text className='block text-[17px] font-bold text-court-ink truncate'>
                  {stats.topRival.name}
                </Text>
                <Text className='block text-[11px] font-semibold text-court-muted tabular-nums'>
                  交手 {stats.topRival.games} 局 · 胜率{' '}
                  {Math.round(stats.topRival.winRate * 100)}%
                </Text>
              </SurfaceCard>
            )}
            {stats.clutchWins > 0 && (
              <SurfaceCard className='px-4 py-3.5 flex flex-col gap-2'>
                <View className='flex items-center justify-between'>
                  <Text className='text-[12px] font-medium text-court-muted'>险胜局</Text>
                  <View className='w-7 h-7 rounded-[9px] bg-amber-50 flex items-center justify-center'>
                    <Zap size={14} color={COLORS.accent.gold} strokeWidth={1.85} />
                  </View>
                </View>
                <View className='flex items-baseline gap-1'>
                  <Text className='text-[22px] font-black text-court-ink tabular-nums tracking-tight'>
                    {stats.clutchWins}
                  </Text>
                  <Text className='text-[12px] font-semibold text-court-muted'>局</Text>
                </View>
                <Text className='block text-[12px] font-medium text-court-muted'>
                  2 分以内险胜
                </Text>
              </SurfaceCard>
            )}
          </View>
        )}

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
                <PillTag
                  size='sm'
                  tone='brand'
                  onClick={() => {
                    if (embedded) {
                      tabBarStore.triggerSwitch(1);
                      Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
                    } else {
                      tabBarStore.triggerSwitch(1);
                      Taro.reLaunch({ url: '/pages/home/index' });
                    }
                  }}
                >
                  去发起
                </PillTag>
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
                    <View className='mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-court-muted tabular-nums'>
                      <Text className='whitespace-nowrap'>
                        {`${snap.modeLabel} · ${snap.pointsPerGame}分制 · ${snap.matches.length}局`}
                      </Text>
                      {snap.updatedAtLabel && (
                        <Text className='whitespace-nowrap'>
                          {`· ${snap.updatedAtLabel}`}
                        </Text>
                      )}
                    </View>
                  </View>
                  <ChevronRight size={15} color={COLORS.court.placeholder} strokeWidth={2} />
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
              <MessageSquare size={15} color={COLORS.court.muted} strokeWidth={1.85} />
              <Text className='text-[14px] font-medium text-court-ink'>意见反馈</Text>
            </View>
            <ChevronRight size={15} color={COLORS.court.placeholder} strokeWidth={1.85} />
          </View>
          <View
            onClick={handleClearCache}
            className='px-4 py-3.5 border-t border-court-line/60 flex items-center justify-between gap-3 active:bg-court-soft/80 transition-colors'
          >
            <View className='flex items-center gap-2.5'>
              <Trash2 size={15} color={COLORS.court.muted} strokeWidth={1.85} />
              <Text className='text-[14px] font-medium text-court-ink'>清理本地缓存</Text>
            </View>
            <ChevronRight size={15} color={COLORS.court.placeholder} strokeWidth={1.85} />
          </View>
        </SurfaceCard>
      </View>

      <ModalSheet
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        title='意见反馈'
        position='top'
        variant='fade'
        maxWidthClass='max-w-[340px]'
      >
        <View className='flex flex-col gap-3'>
          <View className='flex items-center gap-2'>
            {FEEDBACK_CATEGORIES.map((cat) => (
              <PillTag
                key={cat}
                size='sm'
                tone='brand'
                active={feedbackCategory === cat}
                onClick={() => setFeedbackCategory(cat)}
              >
                {cat}
              </PillTag>
            ))}
          </View>
          <View className='input-shell p-3 h-[88px]'>
            <Textarea
              value={feedbackContent}
              maxlength={300}
              cursorSpacing={64}
              disableDefaultPadding
              showConfirmBar={false}
              onInput={(e) => setFeedbackContent(e.detail.value)}
              placeholder='描述你遇到的问题或希望新增的功能...'
              placeholderStyle={PLACEHOLDER_STYLE}
              className='w-full h-full text-[13px] text-court-ink box-border'
            />
          </View>
          <View className='input-shell h-[40px] px-3 flex items-center'>
            <Input
              value={feedbackContact}
              maxlength={60}
              cursorSpacing={64}
              onInput={(e) => setFeedbackContact(e.detail.value)}
              placeholder='微信号或邮箱（选填，便于回访）'
              placeholderStyle={PLACEHOLDER_STYLE}
              className='w-full h-full text-[13px] text-court-ink'
            />
          </View>
          <View className='flex items-center gap-2.5 pt-0.5'>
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
              loading={submittingFeedback}
              onClick={handleSubmitFeedback}
            >
              {submittingFeedback ? '提交中...' : '提交反馈'}
            </AppButton>
          </View>
        </View>
      </ModalSheet>

      {!embedded && <FloatingTabBar />}
    </View>
  );
}

export default function StatsPage() {
  const [refreshSignal, setRefreshSignal] = useState(0);
  const shownOnceRef = useRef(false);

  useDidShow(() => {
    tabBarStore.setSelected(2);
    if (shownOnceRef.current) {
      setRefreshSignal((n) => n + 1);
    } else {
      shownOnceRef.current = true;
    }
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
      <StatsTabView refreshSignal={refreshSignal} />
    </ErrorBoundary>
  );
}
