import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { Users, MapPin, Trophy, RefreshCw } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import {
  AppButton,
  PillTag,
  PlayerAvatar,
  SegmentTabs,
  SkeletonCard,
  SurfaceCard
} from '@/components/ui';
import { extractShareTournamentId } from '@/core/routeFallback';
import { validateUserProfile } from '@/core/userProfile';
import {
  cloudJoinTournament,
  cloudResolveAvatarUrls,
  cloudSaveUserProfile,
  fetchTournamentDetail,
  isH5Preview
} from '@/platform/cloud';
import { profileStore, useUserProfile } from '@/store/profileStore';
import { tournamentStore, type ActiveTournamentState } from '@/store/tournamentStore';
import { COLORS, PLACEHOLDER_STYLE } from '../../theme/tokens';

type SharePlayerWithAvatar = ActiveTournamentState['players'][number] & {
  avatar?: string;
  avatarUrl?: string;
};

function getRawPlayerAvatar(player: SharePlayerWithAvatar): string {
  return String(player.avatarUrl || player.avatar || '').trim();
}

function isUserAlreadyInRoster(
  detail: ActiveTournamentState,
  openId: string,
  nickName: string
): boolean {
  const cleanOpenId = openId.trim();
  const cleanNick = nickName.trim();
  return detail.players.some((player) => {
    const rec = player as {
      id?: string;
      name?: string;
      openId?: string;
      openid?: string;
    };
    if (
      cleanOpenId &&
      (rec.id === cleanOpenId || rec.openId === cleanOpenId || rec.openid === cleanOpenId)
    ) {
      return true;
    }
    if (cleanNick && String(rec.name || '').trim() === cleanNick) {
      return true;
    }
    return false;
  });
}

export default function ShareEntryPage() {
  const router = useRouter();
  const profile = useUserProfile();
  const tid = extractShareTournamentId(router.params);

  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [detail, setDetail] = useState<ActiveTournamentState | null>(null);
  const [squadChoice, setSquadChoice] = useState<'A' | 'B'>('A');
  const [quickNick, setQuickNick] = useState('');
  const [quickGender, setQuickGender] = useState<'male' | 'female'>(
    profile.gender === 'female' ? 'female' : 'male'
  );
  const [quickNickError, setQuickNickError] = useState('');
  const [avatarUrlMap, setAvatarUrlMap] = useState<Record<string, string>>({});

  const currentOpenId = String(profile.openid || profileStore.getOpenId() || '').trim();
  const currentOpenIdRef = useRef(currentOpenId);
  currentOpenIdRef.current = currentOpenId;
  const needsQuickProfile = !String(profile.nickName || '').trim();
  const profileNickRef = useRef(String(profile.nickName || '').trim());
  profileNickRef.current = String(profile.nickName || '').trim();
  const joiningRef = useRef(false);
  const detailRef = useRef<ActiveTournamentState | null>(null);
  const loadedTidRef = useRef('');
  const canGoBack = (() => {
    try {
      return Taro.getCurrentPages().length > 1;
    } catch {
      return false;
    }
  })();

  const loadTournament = useCallback(
    async (silent = false) => {
      if (joiningRef.current) return;
      if (!tid) {
        Taro.reLaunch({ url: '/pages/home/index' });
        return;
      }

      const hasLoadedCurrent = Boolean(detailRef.current && loadedTidRef.current === tid);
      if (!silent || !hasLoadedCurrent) {
        setLoading(true);
      }
      if (!silent) {
        setErrorText('');
      }

      try {
        let fetched = await fetchTournamentDetail(tid);
        if (joiningRef.current) return;
        if (!fetched && isH5Preview()) {
          const local = tournamentStore.getState();
          fetched = {
            ...local,
            id: tid,
            cloudId: tid,
            status: 'draft',
            players: local.players.slice(0, 6)
          };
        }
        if (!fetched) {
          if (!silent || !hasLoadedCurrent) {
            detailRef.current = null;
            loadedTidRef.current = '';
            setDetail(null);
            setErrorText('未找到该球局，可能已解散或网络连接异常');
            setLoading(false);
          }
          return;
        }

        const encodedId = encodeURIComponent(fetched.id);

        if (fetched.status === 'finished') {
          Taro.redirectTo({ url: `/pages/history-detail/index?id=${encodedId}` });
          return;
        }

        if (fetched.status === 'running') {
          tournamentStore.hydrateFromCloudDoc(fetched);
          Taro.redirectTo({ url: `/pages/match/index?id=${encodedId}` });
          return;
        }

        if (isUserAlreadyInRoster(fetched, currentOpenIdRef.current, profileNickRef.current)) {
          tournamentStore.hydrateFromCloudDoc(fetched);
          Taro.redirectTo({ url: `/pages/lobby/index?id=${encodedId}` });
          return;
        }

        detailRef.current = fetched;
        loadedTidRef.current = tid;
        setDetail(fetched);
        setErrorText('');
        setLoading(false);
      } catch {
        if (joiningRef.current) return;
        if (!silent || !hasLoadedCurrent) {
          detailRef.current = null;
          loadedTidRef.current = '';
          setDetail(null);
          setErrorText('加载球局信息失败，请检查网络后重试');
          setLoading(false);
        }
      }
    },
    [tid]
  );

  useEffect(() => {
    void loadTournament(false);
  }, [loadTournament]);

  useEffect(() => {
    if (!currentOpenId || joiningRef.current) return;
    const loaded = detailRef.current;
    if (!loaded || loadedTidRef.current !== tid) return;
    if (isUserAlreadyInRoster(loaded, currentOpenId, profileNickRef.current)) {
      tournamentStore.hydrateFromCloudDoc(loaded);
      const lobbyUrl = `/pages/lobby/index?id=${encodeURIComponent(loaded.id)}`;
      void Taro.redirectTo({ url: lobbyUrl }).catch(() => {
        void Taro.navigateTo({ url: lobbyUrl });
      });
      return;
    }
    void loadTournament(true);
  }, [currentOpenId, tid, loadTournament]);

  useEffect(() => {
    const players = (detail?.players || []) as SharePlayerWithAvatar[];
    const rawAvatars = players.map(getRawPlayerAvatar).filter(Boolean);
    if (rawAvatars.length === 0) return;
    let cancelled = false;
    void cloudResolveAvatarUrls(rawAvatars).then((resolved) => {
      if (!cancelled && Object.keys(resolved).length > 0) {
        setAvatarUrlMap((prev) => ({ ...prev, ...resolved }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [detail?.players]);

  useShareAppMessage(() => ({
    title: detail ? `邀你加入「${detail.name}」` : '邀你加入羽球双打局',
    path: tid ? `/pages/share-entry/index?tournamentId=${encodeURIComponent(tid)}` : '/pages/home/index'
  }));

  useShareTimeline(() => ({
    title: detail ? `邀你加入「${detail.name}」` : '邀你加入羽球双打局',
    query: tid ? `tournamentId=${encodeURIComponent(tid)}` : ''
  }));

  const handleGoHome = () => {
    Taro.reLaunch({ url: '/pages/home/index' });
  };

  const handleConfirmJoin = async () => {
    if (!detail || joining || joiningRef.current) return;

    let effectiveNick = String(profile.nickName || '').trim();
    let effectiveGender: 'male' | 'female' | 'unknown' = profile.gender || 'unknown';

    if (needsQuickProfile) {
      const cleanNick = quickNick.trim();
      if (!cleanNick) {
        setQuickNickError('请先填写球场昵称');
        return;
      }
      const check = validateUserProfile({
        nickName: cleanNick,
        gender: quickGender,
        avatar: profile.avatar || ''
      });
      if (!check.ok) {
        setQuickNickError(check.error || '昵称格式无效');
        return;
      }
      setQuickNickError('');
      effectiveNick = cleanNick;
      effectiveGender = quickGender;
    }

    joiningRef.current = true;
    setJoining(true);
    let navigated = false;
    try {
      let cloudProfileSynced = false;
      if (needsQuickProfile && !isH5Preview()) {
        const cloudSaved = await cloudSaveUserProfile({
          nickName: effectiveNick,
          gender: quickGender,
          avatar: profile.avatar || ''
        });
        if (cloudSaved.ok) {
          cloudProfileSynced = true;
        }
      }

      const res = await cloudJoinTournament({
        tournamentId: detail.id,
        nickName: effectiveNick,
        gender: effectiveGender,
        avatar: profile.avatar || '',
        ...(detail.mode === 'squad_doubles' ? { squadChoice } : {})
      });

      if (res.ok) {
        if (needsQuickProfile) {
          profileStore.updateProfile({
            nickName: effectiveNick,
            gender: quickGender,
            avatar: profile.avatar || ''
          });
          if (cloudProfileSynced) {
            profileStore.markCloudSynced();
          }
        }
        Taro.showToast({ title: '已加入球局', icon: 'success' });
        const lobbyUrl = `/pages/lobby/index?id=${encodeURIComponent(detail.id)}`;
        try {
          await Taro.redirectTo({ url: lobbyUrl });
          navigated = true;
        } catch {
          try {
            await Taro.navigateTo({ url: lobbyUrl });
            navigated = true;
          } catch {
            Taro.showToast({ title: '已加入，请点击重试进入大厅', icon: 'none' });
          }
        }
        return;
      }

      if (res.code === 'PROFILE_MINIMUM_REQUIRED') {
        setQuickNickError('请先填写球场昵称');
        return;
      }

      Taro.showToast({
        title: res.error || '加入失败，请稍后重试',
        icon: 'none'
      });
    } catch {
      Taro.showToast({ title: '网络异常，请重试', icon: 'none' });
    } finally {
      if (!navigated) {
        joiningRef.current = false;
        setJoining(false);
      }
    }
  };

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar title='受邀入局' showBack={canGoBack} />

      <View className='px-5 pt-4 pb-8 flex flex-col gap-4'>
        {loading ? (
          <View className='flex flex-col gap-3'>
            <SkeletonCard variant='hero' />
            <SkeletonCard variant='list' />
          </View>
        ) : errorText || !detail ? (
          <SurfaceCard variant='hero-dark' className='p-6 flex flex-col items-center text-center gap-4'>
            <View className='w-14 h-14 rounded-[18px] bg-brand-50 border border-brand-200/70 flex items-center justify-center'>
              <RefreshCw size={24} color={COLORS.brand[600]} strokeWidth={1.9} />
            </View>
            <View className='flex flex-col gap-1.5'>
              <Text className='block text-[18px] font-bold text-court-ink'>
                无法打开球局邀请
              </Text>
              <Text className='block text-[13px] text-court-muted'>
                {errorText || '球局信息暂不可用，请重试'}
              </Text>
            </View>
            <View className='w-full flex flex-col gap-2.5 pt-1'>
              <AppButton
                variant='primary'
                block
                size='lg'
                primaryCta
                onClick={() => void loadTournament(false)}
              >
                重新加载
              </AppButton>
              <AppButton variant='secondary' block size='md' onClick={handleGoHome}>
                返回首页
              </AppButton>
            </View>
          </SurfaceCard>
        ) : (
          <SurfaceCard variant='hero-dark' className='p-5 flex flex-col gap-5 reveal'>
            <View className='flex items-center justify-between gap-2'>
              <PillTag size='sm' tone='brand'>
                <Trophy size={12} color={COLORS.brand[600]} strokeWidth={2} />
                <Text className='text-[12px] font-semibold text-brand-700 leading-none whitespace-nowrap'>
                  {detail.modeLabel}
                </Text>
              </PillTag>
              <PillTag size='sm' tone='muted'>
                报名中
              </PillTag>
            </View>

            <View className='flex flex-col gap-2'>
              <Text className='block text-[22px] font-extrabold text-court-ink tracking-tight'>
                {detail.name}
              </Text>
              <View className='flex items-center gap-4 text-court-muted'>
                <View className='flex items-center gap-1.5'>
                  <Users size={14} color={COLORS.court.muted} strokeWidth={1.85} />
                  <Text className='text-[13px] text-court-muted tabular-nums'>
                    已报名 {detail.players.length} 人
                  </Text>
                </View>
                <View className='flex items-center gap-1.5'>
                  <MapPin size={14} color={COLORS.court.muted} strokeWidth={1.85} />
                  <Text className='text-[13px] text-court-muted tabular-nums'>
                    {`${detail.courtCount}片场地 · ${detail.pointsPerGame}分制`}
                  </Text>
                </View>
              </View>
            </View>

            {detail.players.length > 0 && (
              <View className='rounded-control bg-court-soft/80 p-3.5 flex flex-col gap-2.5'>
                <View className='flex items-center justify-between'>
                  <Text className='block text-[12px] font-semibold text-court-muted'>
                    已报名球友
                  </Text>
                  <Text className='block text-[12px] font-semibold text-court-muted tabular-nums'>
                    {detail.players.length} 人
                  </Text>
                </View>
                <View className='flex flex-wrap gap-1.5'>
                  {detail.players.slice(0, 12).map((player) => {
                    const rawAvatar = getRawPlayerAvatar(player as SharePlayerWithAvatar);
                    const resolvedAvatar = rawAvatar
                      ? avatarUrlMap[rawAvatar] || rawAvatar
                      : undefined;
                    return (
                      <View
                        key={player.id}
                        className='inline-flex items-center gap-1.5 pl-1 pr-2.5 h-[32px] max-w-full rounded-full bg-white shadow-card'
                      >
                        <PlayerAvatar
                          name={player.name}
                          gender={player.gender}
                          size='xs'
                          avatarUrl={resolvedAvatar}
                        />
                        <Text className='text-[12px] font-semibold text-court-ink leading-none whitespace-nowrap truncate min-w-0'>
                          {player.name}
                        </Text>
                      </View>
                    );
                  })}
                  {detail.players.length > 12 && (
                    <View className='inline-flex items-center px-3 h-[32px] rounded-full bg-white shadow-card'>
                      <Text className='text-[12px] font-semibold text-court-muted tabular-nums leading-none whitespace-nowrap'>
                        +{detail.players.length - 12} 人
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            )}

            {detail.mode === 'squad_doubles' && (
              <View className='flex flex-col gap-2'>
                <Text className='block text-[13px] font-semibold text-court-ink'>
                  选择加入阵营
                </Text>
                <View className='grid grid-cols-2 gap-2.5'>
                  <View
                    onClick={() => setSquadChoice('A')}
                    className={`rounded-control px-3.5 py-3 border flex flex-col items-center gap-1 tap-card ${
                      squadChoice === 'A'
                        ? 'bg-rose-50 border-accent-rose'
                        : 'bg-court-soft border-transparent'
                    }`}
                  >
                    <Text
                      className={`text-[15px] font-bold ${
                        squadChoice === 'A' ? 'text-accent-rose' : 'text-court-ink'
                      }`}
                    >
                      红队 · A 队
                    </Text>
                    <Text className='text-[12px] text-court-muted tabular-nums'>
                      当前 {detail.players.filter((p) => p.squad !== 'B').length} 人
                    </Text>
                  </View>
                  <View
                    onClick={() => setSquadChoice('B')}
                    className={`rounded-control px-3.5 py-3 border flex flex-col items-center gap-1 tap-card ${
                      squadChoice === 'B'
                        ? 'bg-accent-blueSoft border-accent-blue'
                        : 'bg-court-soft border-transparent'
                    }`}
                  >
                    <Text
                      className={`text-[15px] font-bold ${
                        squadChoice === 'B' ? 'text-accent-blue' : 'text-court-ink'
                      }`}
                    >
                      蓝队 · B 队
                    </Text>
                    <Text className='text-[12px] text-court-muted tabular-nums'>
                      当前 {detail.players.filter((p) => p.squad === 'B').length} 人
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {needsQuickProfile && (
              <View className='rounded-control bg-brand-50/75 border border-brand-200/60 p-3.5 flex flex-col gap-3'>
                <View className='flex items-center justify-between gap-2'>
                  <Text className='text-[13px] font-bold text-court-ink'>
                    球场名片
                  </Text>
                  <SegmentTabs
                    size='sm'
                    className='w-[116px]'
                    value={quickGender}
                    onChange={setQuickGender}
                    options={[
                      { key: 'male', label: '男' },
                      { key: 'female', label: '女' }
                    ]}
                  />
                </View>
                <View
                  className={`input-shell h-[42px] px-3.5 flex items-center ${
                    quickNickError ? 'input-shell-error' : ''
                  }`}
                >
                  <Input
                    value={quickNick}
                    maxlength={16}
                    cursorSpacing={96}
                    onInput={(e) => {
                      setQuickNick(e.detail.value);
                      if (quickNickError) setQuickNickError('');
                    }}
                    placeholder='输入你的球场昵称'
                    placeholderStyle={PLACEHOLDER_STYLE}
                    className='w-full h-full text-[14px] text-court-ink'
                  />
                </View>
                {quickNickError ? (
                  <Text className='block text-[12px] font-medium text-accent-rose'>
                    {quickNickError}
                  </Text>
                ) : null}
              </View>
            )}

            <View className='flex flex-col gap-2.5 pt-1'>
              <AppButton
                variant='primary'
                block
                size='lg'
                primaryCta
                loading={joining}
                onClick={handleConfirmJoin}
              >
                {joining ? '正在加入...' : '确认加入'}
              </AppButton>
              <AppButton variant='secondary' block size='md' onClick={handleGoHome}>
                先逛逛
              </AppButton>
            </View>
          </SurfaceCard>
        )}
      </View>
    </View>
  );
}
