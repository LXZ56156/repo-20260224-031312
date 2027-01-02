import { useEffect, useRef, useState } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro, { useDidShow, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import {
  ArrowUpRight,
  Droplets,
  Receipt,
  SlidersHorizontal
} from 'lucide-react-taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { FloatingTabBar } from '@/components/FloatingTabBar';
import {
  AppButton,
  PillTag,
  SegmentTabs,
  SurfaceCard,
  ToggleSwitch
} from '@/components/ui';
import { buildDefaultAppSharePayload } from '@/core/shareDefaults';
import { cloudCreateTournament, fetchTournamentDetail, isH5Preview } from '@/platform/cloud';
import { useUserProfile } from '@/store/profileStore';
import { tabBarStore } from '@/store/tabBarStore';
import { MODE_LABELS, tournamentStore, type MatchMode } from '@/store/tournamentStore';
import { COLORS, PLACEHOLDER_STYLE } from '../../theme/tokens';

const LAUNCH_PREFS_KEY = 'badminton_v7_launch_prefs_v1';

interface LaunchPrefs {
  mode: MatchMode;
  courtCount: number;
  roundsCount: number;
  pointsPerGame: 11 | 15 | 21;
}

const DEFAULT_PREFS: LaunchPrefs = {
  mode: 'multi_rotate',
  courtCount: 2,
  roundsCount: 4,
  pointsPerGame: 21
};

function readLaunchPrefs(): LaunchPrefs {
  try {
    const raw = Taro.getStorageSync(LAUNCH_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PREFS;
    const rec = parsed as Partial<LaunchPrefs>;
    const mode: MatchMode =
      rec.mode === 'multi_rotate' || rec.mode === 'fixed_pair_rr' || rec.mode === 'squad_doubles'
        ? rec.mode
        : DEFAULT_PREFS.mode;
    const courtCount =
      typeof rec.courtCount === 'number' && rec.courtCount >= 1 && rec.courtCount <= 4
        ? rec.courtCount
        : DEFAULT_PREFS.courtCount;
    const roundsCount =
      typeof rec.roundsCount === 'number' && rec.roundsCount >= 3 && rec.roundsCount <= 6
        ? rec.roundsCount
        : DEFAULT_PREFS.roundsCount;
    const pointsPerGame: 11 | 15 | 21 =
      rec.pointsPerGame === 11 || rec.pointsPerGame === 15 || rec.pointsPerGame === 21
        ? rec.pointsPerGame
        : DEFAULT_PREFS.pointsPerGame;
    return { mode, courtCount, roundsCount, pointsPerGame };
  } catch {
    return DEFAULT_PREFS;
  }
}

function writeLaunchPrefs(prefs: LaunchPrefs): void {
  try {
    Taro.setStorageSync(LAUNCH_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

const MODE_OPTIONS: Array<{ key: MatchMode; label: string }> = [
  { key: 'multi_rotate', label: '多人轮转' },
  { key: 'fixed_pair_rr', label: '固定搭档' },
  { key: 'squad_doubles', label: '小队对抗' }
];

const ROTATE_PRESETS: Array<{
  label: string;
  name: string;
  courts: number;
  rounds: number;
  mode: MatchMode;
}> = [
  { label: '6人转', name: '6人转双打局', courts: 1, rounds: 5, mode: 'multi_rotate' },
  { label: '7人转', name: '7人转双打局', courts: 1, rounds: 6, mode: 'multi_rotate' },
  { label: '8人转', name: '8人转双打局', courts: 2, rounds: 4, mode: 'multi_rotate' }
];

export function LaunchTabView({ embedded = false }: { embedded?: boolean }) {
  const userProfile = useUserProfile();
  const [initialPrefs] = useState<LaunchPrefs>(() => readLaunchPrefs());
  const [mode, setMode] = useState<MatchMode>(initialPrefs.mode);
  const [title, setTitle] = useState('');
  const [courtCount, setCourtCount] = useState(initialPrefs.courtCount);
  const [roundsCount, setRoundsCount] = useState(initialPrefs.roundsCount);
  const [pointsPerGame, setPointsPerGame] = useState<11 | 15 | 21>(initialPrefs.pointsPerGame);
  const [preferMixedDoubles, setPreferMixedDoubles] = useState(true);
  const [showMoreConfig, setShowMoreConfig] = useState(false);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);

  useEffect(() => {
    writeLaunchPrefs({ mode, courtCount, roundsCount, pointsPerGame });
  }, [mode, courtCount, roundsCount, pointsPerGame]);

  const handleApplyPreset = (preset: (typeof ROTATE_PRESETS)[number]) => {
    setMode(preset.mode);
    setCourtCount(preset.courts);
    setRoundsCount(preset.rounds);
    setTitle(preset.name);
  };

  const handleCreate = async (selectedMode: MatchMode) => {
    if (creatingRef.current || creating) return;
    creatingRef.current = true;
    const resolvedName = title.trim() || `${MODE_LABELS[selectedMode]} · ${courtCount}片场地`;
    try {
      writeLaunchPrefs({ mode: selectedMode, courtCount, roundsCount, pointsPerGame });

      if (isH5Preview()) {
        tournamentStore.createDraftTournament({
          name: resolvedName,
          mode: selectedMode,
          courtCount,
          roundsCount,
          pointsPerGame,
          preferMixedDoubles
        });
        tournamentStore.setSyncState('local', 'H5 本地预览');
        setTitle('');
        setShowMoreConfig(false);
        Taro.navigateTo({ url: '/pages/lobby/index' });
        return;
      }
    } finally {
      if (isH5Preview()) creatingRef.current = false;
    }

    setCreating(true);
    Taro.showLoading({ title: '正在建局...', mask: true });
    let offlineError = '';
    let targetUrl = '/pages/lobby/index';
    try {
      const creatorName = userProfile.nickName?.trim() || '球员1';
      const creatorSeed = [
        {
          id: `creator_${Date.now()}`,
          name: creatorName,
          gender: userProfile.gender || 'unknown',
          squad: 'A' as const
        }
      ];

      const res = await cloudCreateTournament({
        name: resolvedName,
        mode: selectedMode,
        courts: courtCount,
        pointsPerGame,
        nickname: creatorName,
        creatorGender: userProfile.gender || 'unknown',
        avatar: userProfile.avatar || ''
      });

      if (res.ok && res.data?.tournamentId) {
        const cloudId = res.data.tournamentId;
        const detail = await fetchTournamentDetail(cloudId);
        if (detail) {
          tournamentStore.hydrateFromCloudDoc({
            ...detail,
            courtCount,
            roundsCount,
            pointsPerGame,
            preferMixedDoubles
          });
        } else {
          tournamentStore.createDraftTournament({
            name: resolvedName,
            mode: selectedMode,
            courtCount,
            roundsCount,
            pointsPerGame,
            preferMixedDoubles,
            seedPlayers: creatorSeed,
            cloudId
          });
        }
        targetUrl = `/pages/lobby/index?id=${encodeURIComponent(cloudId)}`;
      } else {
        tournamentStore.createDraftTournament({
          name: resolvedName,
          mode: selectedMode,
          courtCount,
          roundsCount,
          pointsPerGame,
          preferMixedDoubles,
          seedPlayers: creatorSeed
        });
        tournamentStore.setSyncState('error', '离线建局·已存本地');
        offlineError = res.error || '离线建局·已存本地';
      }
    } finally {
      Taro.hideLoading();
      creatingRef.current = false;
      setCreating(false);
    }

    if (offlineError) {
      Taro.showToast({ title: offlineError, icon: 'none' });
    }
    setTitle('');
    setShowMoreConfig(false);
    Taro.navigateTo({ url: targetUrl });
  };

  const suggestedPlayers = courtCount * 4;
  const summaryText = `${courtCount}片场地 · ${roundsCount}轮 · 建议${suggestedPlayers}人以上`;

  return (
    <View className='min-h-screen bg-court-bg pb-40'>
      <SafeNavBar title='发起' />

      <View className='px-5 pt-2 flex flex-col gap-3 tab-page-fade'>
        {/* 紧凑双列辅助工具卡（default 瓷釉，不抢主流程焦点） */}
        <View className='grid grid-cols-2 gap-2.5'>
          <SurfaceCard
            variant='default'
            onClick={() => Taro.navigateTo({ url: '/pages/water/index' })}
            className='px-3 py-2 flex flex-col gap-1.5'
          >
            <View className='flex items-center justify-between gap-2'>
              <View className='w-7 h-7 rounded-[9px] bg-brand-50 border border-brand-200/60 flex items-center justify-center flex-shrink-0'>
                <Droplets size={15} color={COLORS.brand[600]} strokeWidth={1.9} />
              </View>
              <View className='flex-shrink-0 flex items-center justify-center'>
                <ArrowUpRight size={14} color={COLORS.court.placeholder} strokeWidth={1.85} />
              </View>
            </View>
            <View className='min-w-0'>
              <Text className='block text-[14px] font-bold text-court-ink tracking-tight leading-snug truncate'>
                快速打水
              </Text>
              <Text className='block mt-0.5 text-[12px] font-medium text-court-muted leading-none truncate'>
                记一局
              </Text>
            </View>
          </SurfaceCard>

          <SurfaceCard
            variant='default'
            onClick={() => Taro.navigateTo({ url: '/pages/aa-calc/index' })}
            className='px-3 py-2 flex flex-col gap-1.5'
          >
            <View className='flex items-center justify-between gap-2'>
              <View className='w-7 h-7 rounded-[9px] bg-accent-blueSoft flex items-center justify-center flex-shrink-0'>
                <Receipt size={15} color={COLORS.accent.blue} strokeWidth={1.9} />
              </View>
              <View className='flex-shrink-0 flex items-center justify-center'>
                <ArrowUpRight size={14} color={COLORS.court.placeholder} strokeWidth={1.85} />
              </View>
            </View>
            <View className='min-w-0'>
              <Text className='block text-[14px] font-bold text-court-ink tracking-tight leading-snug truncate'>
                费用 AA
              </Text>
              <Text className='block mt-0.5 text-[12px] font-medium text-court-muted leading-none truncate'>
                场租 · 用球
              </Text>
            </View>
          </SurfaceCard>
        </View>

        {/* 首屏主流程旗舰 hero-dark 焦点卡（10 秒快建） */}
        <SurfaceCard variant='hero-dark' className='p-3.5 flex flex-col gap-2.5'>
          {/* 高频快捷预设芯片 + 更多设置切换 */}
          <View className='flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1.5'>
            <View className='flex items-center gap-1 flex-nowrap min-w-0'>
              {ROTATE_PRESETS.map((preset) => {
                const active =
                  mode === preset.mode &&
                  courtCount === preset.courts &&
                  roundsCount === preset.rounds &&
                  title.trim() === preset.name;
                return (
                  <PillTag
                    key={preset.label}
                    size='sm'
                    active={active}
                    tone={active ? 'brand' : 'muted'}
                    className='!px-2 !text-[11px]'
                    onClick={() => handleApplyPreset(preset)}
                  >
                    {preset.label}
                  </PillTag>
                );
              })}
            </View>
            <View
              onClick={() => setShowMoreConfig((v) => !v)}
              className='flex items-center gap-1 flex-shrink-0 active:opacity-70'
            >
              <SlidersHorizontal size={12} color={COLORS.court.secondary} strokeWidth={2} />
              <Text className='text-[11px] font-semibold text-court-body whitespace-nowrap'>
                {showMoreConfig ? '收起' : '更多设置'}
              </Text>
            </View>
          </View>

          {/* 赛制切换 */}
          <SegmentTabs
            size='md'
            value={mode}
            onChange={setMode}
            options={MODE_OPTIONS}
          />

          {/* 核心参数：场地 / 分制 / 轮数 */}
          <View className='flex flex-col gap-2.5'>
            <View className='py-1 flex items-center justify-between gap-3'>
              <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>场地</Text>
              <SegmentTabs
                size='sm'
                className='flex-1 max-w-[216px] min-w-0'
                value={String(courtCount)}
                onChange={(v) => setCourtCount(Number(v))}
                options={[1, 2, 3, 4].map((c) => ({ key: String(c), label: `${c}片` }))}
              />
            </View>

            <View className='py-1 flex items-center justify-between gap-3'>
              <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>分制</Text>
              <SegmentTabs
                size='sm'
                className='flex-1 max-w-[216px] min-w-0'
                value={String(pointsPerGame)}
                onChange={(v) => setPointsPerGame(Number(v) as 11 | 15 | 21)}
                options={([11, 15, 21] as const).map((pts) => ({
                  key: String(pts),
                  label: `${pts}分`
                }))}
              />
            </View>

            <View className='py-1 flex items-center justify-between gap-3'>
              <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>轮数</Text>
              <SegmentTabs
                size='sm'
                className='flex-1 max-w-[216px] min-w-0'
                value={String(roundsCount)}
                onChange={(v) => setRoundsCount(Number(v))}
                options={[3, 4, 5, 6].map((r) => ({ key: String(r), label: `${r}轮` }))}
              />
            </View>

            {showMoreConfig && (
              <>
                <View className='py-1 flex items-center justify-between gap-3'>
                  <Text className='text-[14px] font-medium text-court-ink flex-shrink-0'>名称</Text>
                  <View className='input-shell flex-1 min-w-0 h-[36px] px-3 flex items-center'>
                    <Input
                      value={title}
                      maxlength={24}
                      confirmType='done'
                      cursorSpacing={132}
                      placeholderStyle={PLACEHOLDER_STYLE}
                      onInput={(e) => setTitle(e.detail.value)}
                      placeholder='赛事名称（选填）'
                      className='w-full h-full text-right text-[13px] text-court-ink'
                    />
                  </View>
                </View>

                <View className='py-1 flex items-center justify-between gap-3'>
                  <Text className='text-[14px] font-medium text-court-ink'>混双均衡</Text>
                  <ToggleSwitch checked={preferMixedDoubles} onChange={setPreferMixedDoubles} />
                </View>
              </>
            )}
          </View>

          {/* 实时规模摘要 */}
          <View className='px-3.5 py-2.5 rounded-control bg-court-soft/80 flex items-center justify-between gap-2'>
            <Text className='text-[12px] font-semibold text-court-body tabular-nums'>
              {summaryText}
            </Text>
            <Text className='text-[12px] font-medium text-brand-600 whitespace-nowrap'>
              {MODE_LABELS[mode]}
            </Text>
          </View>

          {/* 唯一主 CTA */}
          <AppButton
            variant='primary'
            size='lg'
            block
            primaryCta
            loading={creating}
            onClick={() => void handleCreate(mode)}
          >
            创建球局
          </AppButton>
        </SurfaceCard>
      </View>
      {!embedded && <FloatingTabBar />}
    </View>
  );
}

export default function LaunchPage() {
  useDidShow(() => {
    tabBarStore.setSelected(1);
  });

  useShareAppMessage(() => {
    const payload = buildDefaultAppSharePayload(1);
    return {
      title: payload.title,
      path: payload.path
    };
  });

  useShareTimeline(() => {
    const payload = buildDefaultAppSharePayload(1);
    return {
      title: payload.title,
      query: payload.timelineQuery
    };
  });

  return <LaunchTabView />;
}
