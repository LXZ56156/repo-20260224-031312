import { useCallback, useEffect, useState } from 'react';
import { View, Text } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { Users, MapPin, Trophy, RefreshCw } from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { AppButton, PlayerAvatar, SkeletonCard, SurfaceCard } from '@/components/ui';
import { extractShareTournamentId } from '@/core/routeFallback';
import { cloudJoinTournament, fetchTournamentDetail, isH5Preview } from '@/platform/cloud';
import { profileStore, useUserProfile } from '@/store/profileStore';
import { tournamentStore, type ActiveTournamentState } from '@/store/tournamentStore';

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

  const currentOpenId = String(profile.openid || profileStore.getOpenId() || '').trim();

  const loadTournament = useCallback(async () => {
    if (!tid) {
      Taro.reLaunch({ url: '/pages/home/index' });
      return;
    }

    setLoading(true);
    setErrorText('');

    try {
      let fetched = await fetchTournamentDetail(tid);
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
        setDetail(null);
        setErrorText('未找到该球局，可能已解散或网络连接异常');
        setLoading(false);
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

      if (isUserAlreadyInRoster(fetched, currentOpenId, profile.nickName || '')) {
        tournamentStore.hydrateFromCloudDoc(fetched);
        Taro.redirectTo({ url: `/pages/lobby/index?id=${encodedId}` });
        return;
      }

      setDetail(fetched);
      setLoading(false);
    } catch {
      setDetail(null);
      setErrorText('加载球局信息失败，请检查网络后重试');
      setLoading(false);
    }
  }, [tid, currentOpenId, profile.nickName]);

  useEffect(() => {
    loadTournament();
  }, [loadTournament]);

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
    if (!detail || joining) return;
    setJoining(true);
    try {
      const res = await cloudJoinTournament({
        tournamentId: detail.id,
        nickName: profile.nickName || '',
        gender: profile.gender || 'unknown',
        avatar: profile.avatar || '',
        ...(detail.mode === 'squad_doubles' ? { squadChoice } : {})
      });

      if (res.ok) {
        Taro.showToast({ title: '已加入球局', icon: 'success' });
        Taro.redirectTo({
          url: `/pages/lobby/index?id=${encodeURIComponent(detail.id)}`
        });
        return;
      }

      if (res.code === 'PROFILE_MINIMUM_REQUIRED') {
        const modal = await Taro.showModal({
          title: '请先完善个人名片',
          content: '加入球局前需在「我的」完善昵称与头像，方便球友识别与自动排阵。',
          confirmText: '去完善',
          cancelText: '稍后再说'
        });
        if (modal.confirm) {
          Taro.navigateTo({ url: '/pages/stats/index?editProfile=1' }).catch(() => {
            Taro.reLaunch({ url: '/pages/stats/index?editProfile=1' });
          });
        }
        return;
      }

      Taro.showToast({
        title: res.error || '加入失败，请稍后重试',
        icon: 'none'
      });
    } catch {
      Taro.showToast({ title: '网络异常，请重试', icon: 'none' });
    } finally {
      setJoining(false);
    }
  };

  return (
    <View className='min-h-screen bg-court-bg safe-bottom'>
      <SafeNavBar title='受邀入局' showBack={false} />

      <View className='px-4 pt-4 pb-8 flex flex-col gap-4'>
        {loading ? (
          <View className='flex flex-col gap-3'>
            <SkeletonCard variant='hero' />
            <SkeletonCard variant='list' />
          </View>
        ) : errorText || !detail ? (
          <SurfaceCard variant='hero-dark' className='p-6 flex flex-col items-center text-center gap-4'>
            <View className='w-14 h-14 rounded-[18px] bg-brand-50 border border-brand-200/70 flex items-center justify-center'>
              <RefreshCw size={24} color='#059669' strokeWidth={1.9} />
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
              <AppButton variant='primary' block size='lg' primaryCta onClick={loadTournament}>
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
              <View className='inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-50 border border-brand-200/60'>
                <Trophy size={13} color='#059669' strokeWidth={2} />
                <Text className='text-[12px] font-semibold text-brand-700'>
                  {detail.modeLabel}
                </Text>
              </View>
              <View className='px-2.5 py-1 rounded-full bg-court-soft'>
                <Text className='text-[11px] font-semibold text-court-muted'>
                  报名中
                </Text>
              </View>
            </View>

            <View className='flex flex-col gap-2'>
              <Text className='block text-[22px] font-extrabold text-court-ink tracking-tight'>
                {detail.name}
              </Text>
              <View className='flex items-center gap-4 text-court-muted'>
                <View className='flex items-center gap-1.5'>
                  <Users size={14} color='#6B7280' strokeWidth={1.85} />
                  <Text className='text-[13px] text-court-muted tabular-nums'>
                    已报名 {detail.players.length} 人
                  </Text>
                </View>
                <View className='flex items-center gap-1.5'>
                  <MapPin size={14} color='#6B7280' strokeWidth={1.85} />
                  <Text className='text-[13px] text-court-muted tabular-nums'>
                    {detail.courtCount} 片场地 · {detail.pointsPerGame} 分制
                  </Text>
                </View>
              </View>
            </View>

            {detail.players.length > 0 && (
              <View className='rounded-control bg-court-soft/80 p-3.5 flex flex-col gap-2.5'>
                <Text className='block text-[12px] font-semibold text-court-muted'>
                  已报名球友
                </Text>
                <View className='flex flex-wrap gap-2'>
                  {detail.players.slice(0, 12).map((player) => (
                    <View
                      key={player.id}
                      className='inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-court-line/80'
                    >
                      <PlayerAvatar
                        name={player.name}
                        gender={player.gender}
                        size='xs'
                      />
                      <Text className='text-[12px] font-medium text-court-ink'>
                        {player.name}
                      </Text>
                    </View>
                  ))}
                  {detail.players.length > 12 && (
                    <View className='inline-flex items-center px-2.5 py-1 rounded-full bg-white border border-court-line/80'>
                      <Text className='text-[12px] font-medium text-court-muted tabular-nums'>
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
                    <Text className='text-[11px] text-court-muted tabular-nums'>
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
                    <Text className='text-[11px] text-court-muted tabular-nums'>
                      当前 {detail.players.filter((p) => p.squad === 'B').length} 人
                    </Text>
                  </View>
                </View>
              </View>
            )}

            <View className='flex flex-col gap-2.5 pt-1'>
              <AppButton
                variant='primary'
                block
                size='lg'
                primaryCta
                disabled={joining}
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
