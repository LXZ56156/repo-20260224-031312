import { useEffect, useMemo, useState } from 'react';
import { View, Text, Input, Textarea } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { GenderBadge } from '@/components/GenderBadge';
import { SyncStatusBadge } from '@/components/SyncStatusBadge';
import {
  AppButton,
  PlayerAvatar,
  SectionHeader,
  StickyActionBar,
  SurfaceCard
} from '@/components/ui';
import {
  cycleGender,
  parseRosterText,
  SAMPLE_WECHAT_RELAY,
  summarizeGender,
  type ParsedRosterEntry,
  type PlayerGender
} from '@/core/rosterImport';
import { buildInviteMessage } from '@/core/shareInvite';
import { copyTextWithToast } from '@/platform/clipboard';
import {
  cloudAddPlayers,
  cloudGenerateShareCode,
  cloudManagePairTeams,
  cloudRemovePlayer,
  cloudSetPlayerSquad,
  cloudStartTournament,
  cloudUpdateSettings,
  fetchTournamentDetail,
  isH5Preview
} from '@/platform/cloud';
import { tournamentStore, useActiveTournament } from '@/store/tournamentStore';

function calcCloudMaxMatches(playerCount: number, mode: string): number {
  const n = Math.max(0, Math.floor(playerCount));
  if (n < 4) return 1;
  if (mode === 'fixed_pair_rr') {
    const teams = Math.floor(n / 2);
    return Math.max(1, Math.floor((teams * (teams - 1)) / 2));
  }
  const comb4 = (n * (n - 1) * (n - 2) * (n - 3)) / 24;
  return Math.max(1, Math.floor(comb4 * 3));
}

export default function LobbyPage() {
  const router = useRouter();
  const tournament = useActiveTournament();
  const players = tournament.players;
  const h5 = isH5Preview();

  const [importOpen, setImportOpen] = useState(
    h5 ? tournament.mode === 'multi_rotate' : players.length < 4
  );
  const [rawText, setRawText] = useState('');
  const [genderOverrides, setGenderOverrides] = useState<Record<string, PlayerGender>>({});
  const [quickName, setQuickName] = useState('');
  const [quickGender, setQuickGender] = useState<'male' | 'female'>('male');
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const targetId = router.params?.id ? decodeURIComponent(router.params.id) : '';
    let cancelled = false;
    if (!h5 && targetId && tournament.id !== targetId) {
      void fetchTournamentDetail(targetId).then((detail) => {
        if (!cancelled && detail) tournamentStore.hydrateFromCloudDoc(detail);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [h5, router.params?.id, tournament.id]);

  const parsedEntries: ParsedRosterEntry[] = useMemo(() => {
    const existing = players.map((p) => p.name);
    return parseRosterText(rawText, existing).map((entry) => ({
      ...entry,
      gender: genderOverrides[entry.id] ?? entry.gender
    }));
  }, [rawText, players, genderOverrides]);

  const validEntries = useMemo(
    () => parsedEntries.filter((e) => !e.duplicate),
    [parsedEntries]
  );

  const rosterSummary = useMemo(() => summarizeGender(players), [players]);
  const previewSummary = useMemo(() => summarizeGender(validEntries), [validEntries]);

  const squadCounts = useMemo(() => {
    let a = 0;
    let b = 0;
    for (const p of players) {
      if ((p.squad ?? 'A') === 'A') a += 1;
      else b += 1;
    }
    return { a, b };
  }, [players]);

  const handleTogglePreviewGender = (entry: ParsedRosterEntry) => {
    setGenderOverrides((prev) => ({
      ...prev,
      [entry.id]: cycleGender(entry.gender)
    }));
  };

  const handleBatchUnknown = (target: 'male' | 'female') => {
    setGenderOverrides((prev) => {
      const next = { ...prev };
      for (const e of validEntries) {
        if (e.gender === 'unknown') {
          next[e.id] = target;
        }
      }
      return next;
    });
  };

  const syncAddedPlayersToCloud = (
    payloadPlayers: Array<{ name: string; gender: PlayerGender }>
  ) => {
    const cloudId = tournamentStore.getState().cloudId;
    if (!cloudId || payloadPlayers.length === 0) return;
    tournamentStore.setSyncState('syncing', '同步名单中...');
    void cloudAddPlayers({ tournamentId: cloudId, players: payloadPlayers }).then(async (res) => {
      if (res.offlineFallback) {
        tournamentStore.setSyncState('local', 'H5 本地预览');
      } else if (res.ok) {
        // 回拉云端文档以对齐云端生成的真实 guest_* playerId，确保后续删人/分队生效
        const refreshed = await fetchTournamentDetail(cloudId);
        if (refreshed) {
          const currentSnap = tournamentStore.getState();
          tournamentStore.hydrateFromCloudDoc({
            ...refreshed,
            courtCount: currentSnap.courtCount,
            pointsPerGame: currentSnap.pointsPerGame,
            roundsCount: currentSnap.roundsCount,
            preferMixedDoubles: currentSnap.preferMixedDoubles
          });
        }
        tournamentStore.setSyncState('synced', '名单已同步');
      } else {
        tournamentStore.setSyncState('error', '名单同步失败·已存本地');
      }
    });
  };

  const handleQuickAddPlayer = () => {
    const clean = quickName.trim();
    if (!clean) {
      Taro.showToast({ title: '请输入球友昵称', icon: 'none' });
      return;
    }
    const payload = [{ name: clean, gender: quickGender }];
    const added = tournamentStore.appendPlayers(payload);
    if (added === 0) {
      Taro.showToast({ title: '该球友已在名单中', icon: 'none' });
      return;
    }
    setQuickName('');
    Taro.showToast({ title: `已添加 ${clean}`, icon: 'success' });
    syncAddedPlayersToCloud(payload);
  };

  const handleConfirmImport = () => {
    if (validEntries.length === 0) {
      Taro.showToast({ title: '没有可导入的新球友', icon: 'none' });
      return;
    }
    const payloadPlayers = validEntries.map((e) => ({ name: e.name, gender: e.gender }));
    const added = tournamentStore.appendPlayers(payloadPlayers);
    setRawText('');
    setGenderOverrides({});
    setImportOpen(false);
    Taro.showToast({ title: `已导入 ${added} 人`, icon: 'success' });
    if (added > 0) {
      syncAddedPlayersToCloud(payloadPlayers);
    }
  };

  const handleCopyInvite = () => {
    const shareId = tournament.cloudId || tournament.id;
    const msg = buildInviteMessage({
      tournamentId: shareId,
      name: tournament.name,
      modeLabel: tournament.modeLabel,
      pointsPerGame: tournament.pointsPerGame,
      playerCount: players.length,
      courtCount: tournament.courtCount
    });
    if (tournament.cloudId) {
      void cloudGenerateShareCode(tournament.cloudId);
    }
    copyTextWithToast(msg, '邀请口令已复制，发微信群即可入局');
  };

  const handleStartMatch = async () => {
    if (starting) return;
    if (tournament.status === 'finished') {
      Taro.navigateTo({ url: `/pages/history-detail/index?id=${encodeURIComponent(tournament.id)}` });
      return;
    }
    if (tournament.status === 'running' && tournament.matches.length > 0) {
      Taro.redirectTo({ url: `/pages/match/index?id=${encodeURIComponent(tournament.id)}` });
      return;
    }

    const snap = tournamentStore.getState();
    if (snap.players.length < 4) {
      Taro.showToast({ title: '至少需要 4 人才能开赛', icon: 'none' });
      return;
    }

    if (snap.mode === 'squad_doubles') {
      const aCount = snap.players.filter((p) => (p.squad ?? 'A') === 'A').length;
      const bCount = snap.players.filter((p) => p.squad === 'B').length;
      if (aCount < 2 || bCount < 2) {
        Taro.showToast({ title: '红队与蓝队每队至少需要 2 人', icon: 'none' });
        return;
      }
    }

    const cloudId = snap.cloudId;
    if (!h5 && cloudId) {
      setStarting(true);
      Taro.showLoading({ title: '云端生成排阵中...', mask: true });
      let errorToast = '';
      let targetMatchUrl = '';
      try {
        tournamentStore.setSyncState('syncing', '同步开赛中...');

        // 1. 若为小队对抗，确保云端所有球友都有明确 A/B 分队
        if (snap.mode === 'squad_doubles') {
          for (const p of snap.players) {
            await cloudSetPlayerSquad({
              tournamentId: cloudId,
              playerId: p.id,
              squad: p.squad === 'B' ? 'B' : 'A'
            });
          }
        }

        // 2. 若为固搭循环，同步当前两两固定搭档队伍至云端
        if (snap.mode === 'fixed_pair_rr') {
          const pairsTotal = Math.floor(snap.players.length / 2);
          for (let i = 0; i < pairsTotal; i += 1) {
            const p1 = snap.players[i * 2];
            const p2 = snap.players[i * 2 + 1];
            if (p1 && p2) {
              await cloudManagePairTeams({
                tournamentId: cloudId,
                action: 'create',
                playerIds: [p1.id, p2.id]
              });
            }
          }
        }

        // 3. 按云端最大场次上限裁剪 totalMatches，防止 4 人局报超出上限导致 SETTINGS_REQUIRED
        const maxAllowed = calcCloudMaxMatches(snap.players.length, snap.mode);
        const requestedTotal = Math.max(1, snap.roundsCount * snap.courtCount);
        const safeTotalMatches = Math.min(requestedTotal, maxAllowed);

        const settingsRes = await cloudUpdateSettings({
          tournamentId: cloudId,
          courts: snap.courtCount,
          pointsPerGame: snap.pointsPerGame,
          totalMatches: safeTotalMatches
        });
        if (!settingsRes.ok) {
          tournamentStore.setSyncState('error', settingsRes.error || '参数同步失败');
          errorToast = settingsRes.error || '赛事参数同步失败，请重试';
        } else {
          const cloudRes = await cloudStartTournament({ tournamentId: cloudId });
          if (cloudRes.ok) {
            const refreshed = await fetchTournamentDetail(cloudId);
            if (refreshed && refreshed.matches.length > 0) {
              tournamentStore.hydrateFromCloudDoc(refreshed);
            } else {
              tournamentStore.startTournament();
              tournamentStore.setSyncState('synced', '云端已开赛');
            }
            targetMatchUrl = `/pages/match/index?id=${encodeURIComponent(cloudId)}`;
          } else {
            tournamentStore.setSyncState('error', cloudRes.error || '开赛同步失败');
            errorToast = cloudRes.error || '云端开赛失败，请检查名单人数';
          }
        }
      } finally {
        Taro.hideLoading();
        setStarting(false);
      }

      if (errorToast) {
        Taro.showToast({ title: errorToast, icon: 'none' });
        return;
      }
      if (targetMatchUrl) {
        Taro.redirectTo({ url: targetMatchUrl });
      }
      return;
    }

    const res = tournamentStore.startTournament();
    if (!res.ok) {
      Taro.showToast({ title: res.error || '无法开赛', icon: 'none' });
      return;
    }
    Taro.redirectTo({ url: '/pages/match/index' });
  };

  const isSquadMode = tournament.mode === 'squad_doubles';
  const isFixedPairMode = tournament.mode === 'fixed_pair_rr';
  const pairCount = Math.floor(players.length / 2);

  const handleRemovePlayer = (playerId: string, playerName: string) => {
    const doRemove = () => {
      tournamentStore.removePlayer(playerId);
      const cloudId = tournamentStore.getState().cloudId;
      if (cloudId) {
        tournamentStore.setSyncState('syncing', '同步移除球友...');
        void cloudRemovePlayer({ tournamentId: cloudId, playerId }).then((res) => {
          if (res.offlineFallback) {
            tournamentStore.setSyncState('local', 'H5 本地预览');
          } else if (res.ok) {
            tournamentStore.setSyncState('synced', '名单已同步');
          } else {
            tournamentStore.setSyncState('error', '移除同步失败·已存本地');
          }
        });
      }
    };

    if (tournament.status === 'running') {
      Taro.showModal({
        title: '确认移除球友',
        content: `赛事已开赛，移除「${playerName}」不会更改已有对阵，是否继续？`,
        confirmText: '确认移除',
        confirmColor: '#FF3B30',
        success: (res) => {
          if (res.confirm) doRemove();
        }
      });
      return;
    }
    doRemove();
  };

  const handleTogglePlayerGender = (playerId: string, currentGender: PlayerGender) => {
    const nextGender = cycleGender(currentGender);
    tournamentStore.togglePlayerGender(playerId);
    const cloudId = tournamentStore.getState().cloudId;
    if (!h5 && cloudId) {
      void cloudUpdateSettings({
        tournamentId: cloudId,
        playerGenderPatch: { [playerId]: nextGender }
      });
    }
  };

  const handleTogglePlayerSquad = (playerId: string, nextSquad: 'A' | 'B') => {
    tournamentStore.togglePlayerSquad(playerId);
    const cloudId = tournamentStore.getState().cloudId;
    if (cloudId) {
      tournamentStore.setSyncState('syncing', '同步分队中...');
      void cloudSetPlayerSquad({ tournamentId: cloudId, playerId, squad: nextSquad }).then((res) => {
        if (res.offlineFallback) {
          tournamentStore.setSyncState('local', 'H5 本地预览');
        } else if (res.ok) {
          tournamentStore.setSyncState('synced', '分队已同步');
        } else {
          tournamentStore.setSyncState('error', '分队同步失败·已存本地');
        }
      });
    }
  };

  useShareAppMessage(() => {
    const shareId = tournament.cloudId || tournament.id;
    return {
      title: `邀请加入「${tournament.name}」(${tournament.modeLabel} · ${players.length}人)`,
      path: `/pages/home/index?shareCode=${encodeURIComponent(shareId)}`
    };
  });

  return (
    <View className='min-h-screen bg-court-bg pb-40'>
      <SafeNavBar title='赛事大厅' showBack />

      <View className='px-5 pt-3 flex flex-col gap-4'>
        {/* 浅色瓷釉玉光赛事概览卡 */}
        <SurfaceCard variant='hero-dark' className='p-5'>
          <View className='flex items-start justify-between gap-2'>
            <View className='min-w-0 flex-1'>
              <Text className='block text-[20px] font-extrabold text-court-ink leading-snug tracking-tight'>
                {tournament.name}
              </Text>
              <Text className='block mt-1 text-[12px] text-court-muted tabular-nums'>
                {tournament.modeLabel} · {tournament.pointsPerGame}分制 · {tournament.courtCount} 片场地
              </Text>
            </View>
            <View className='flex flex-col items-end gap-1.5 flex-shrink-0'>
              <Text
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                  tournament.status === 'running'
                    ? 'bg-brand-50 text-brand-600 border border-brand-200/70'
                    : tournament.status === 'finished'
                    ? 'bg-court-soft text-court-muted'
                    : 'bg-amber-50 text-accent-gold border border-amber-200/70'
                }`}
              >
                {tournament.status === 'running' ? '进行中' : tournament.status === 'finished' ? '已完赛' : '待开赛'}
              </Text>
              <SyncStatusBadge status={tournament.syncStatus} message={tournament.syncMessage} />
            </View>
          </View>

          <View className='mt-4 pt-3.5 border-t border-court-line/70 flex flex-wrap items-center justify-between gap-y-2'>
            <View className='flex items-center gap-2.5 text-[12px] tabular-nums'>
              <Text className='font-extrabold text-court-ink'>已报名 {rosterSummary.total} 人</Text>
              <View className='inline-flex items-center gap-1'>
                <View className='w-1.5 h-1.5 rounded-full bg-accent-blue' />
                <Text className='text-accent-blue font-bold'>男 {rosterSummary.male}</Text>
              </View>
              <View className='inline-flex items-center gap-1'>
                <View className='w-1.5 h-1.5 rounded-full bg-accent-rose' />
                <Text className='text-accent-rose font-bold'>女 {rosterSummary.female}</Text>
              </View>
              {rosterSummary.unknown > 0 && (
                <Text className='text-accent-gold font-bold'>待定 {rosterSummary.unknown}</Text>
              )}
            </View>
            <View className='flex items-center gap-2 flex-shrink-0'>
              <Text
                onClick={handleCopyInvite}
                className='px-3 py-1 rounded-full bg-brand-50 border border-brand-200/70 text-brand-700 text-[11px] font-bold whitespace-nowrap active:opacity-75'
              >
                邀请口令
              </Text>
              <Text
                onClick={() => setImportOpen((v) => !v)}
                className='text-[12px] font-bold text-brand-600 whitespace-nowrap active:opacity-70'
              >
                {importOpen ? '收起导入' : '+ 批量导入'}
              </Text>
            </View>
          </View>
        </SurfaceCard>

        {isSquadMode && (
          <SurfaceCard className='p-3.5 flex items-center justify-between gap-2'>
            <View className='flex items-center gap-2.5 min-w-0 tabular-nums'>
              <Text className='px-2.5 py-1 rounded-full bg-rose-50 text-accent-rose text-[12px] font-bold whitespace-nowrap'>
                红队 {squadCounts.a} 人
              </Text>
              <Text className='text-[12px] font-extrabold text-court-muted'>VS</Text>
              <Text className='px-2.5 py-1 rounded-full bg-accent-blueSoft text-accent-blue text-[12px] font-bold whitespace-nowrap'>
                蓝队 {squadCounts.b} 人
              </Text>
            </View>
            <Text
              onClick={() => tournamentStore.autoBalanceSquads()}
              className='px-3 py-1 rounded-full bg-court-soft text-[11px] font-bold text-court-ink whitespace-nowrap active:opacity-70'
            >
              一键均衡
            </Text>
          </SurfaceCard>
        )}

        {isFixedPairMode && (
          <SurfaceCard className='p-3.5 flex items-center justify-between gap-2'>
            <View className='flex items-center gap-2 min-w-0'>
              <Text className='text-[13px] font-bold text-court-ink tabular-nums whitespace-nowrap'>
                已编成 {pairCount} 组固定搭档
              </Text>
              {players.length % 2 === 1 && (
                <Text className='px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold whitespace-nowrap'>
                  1人待配对
                </Text>
              )}
            </View>
            <Text
              onClick={() => tournamentStore.rotatePairOrder()}
              className='px-3 py-1 rounded-full bg-amber-50 text-[11px] font-bold text-amber-700 whitespace-nowrap active:opacity-70 flex-shrink-0'
            >
              轮换搭档
            </Text>
          </SurfaceCard>
        )}

        {/* 群主批量导入 */}
        {importOpen && (
          <SurfaceCard className='p-4 space-y-3 sheet-up'>
            <View className='flex items-center justify-between gap-2'>
              <Text className='text-[15px] font-bold text-court-ink'>粘贴接龙导入</Text>
              <Text
                onClick={() => {
                  setRawText(SAMPLE_WECHAT_RELAY);
                  setGenderOverrides({});
                }}
                className='text-[12px] font-semibold px-3 py-1 rounded-full bg-court-soft text-brand-600 whitespace-nowrap flex-shrink-0 active:opacity-70'
              >
                填示例
              </Text>
            </View>

            <Textarea
              value={rawText}
              onInput={(e) => setRawText(e.detail.value)}
              placeholder='粘贴微信群接龙名单，自动识别性别'
              maxlength={2000}
              className='w-full h-[92px] p-3 rounded-control bg-court-soft resize-none text-[13px] text-court-ink leading-relaxed box-border'
            />

            {parsedEntries.length > 0 && (
              <View className='space-y-2.5 pt-1'>
                <View className='flex items-center justify-between gap-2 text-[12px] tabular-nums'>
                  <View className='flex items-center gap-2 min-w-0 flex-wrap'>
                    <Text className='font-bold text-court-ink'>
                      识别预览（+{validEntries.length}）
                    </Text>
                    <View className='flex items-center gap-1.5 text-[11px]'>
                      <Text className='text-accent-blue font-bold'>男 {previewSummary.male}</Text>
                      <Text className='text-accent-rose font-bold'>女 {previewSummary.female}</Text>
                      {previewSummary.unknown > 0 && (
                        <Text className='text-accent-gold font-bold'>待定 {previewSummary.unknown}</Text>
                      )}
                    </View>
                  </View>
                </View>

                <View className='flex flex-wrap gap-2'>
                  {parsedEntries.map((entry) => (
                    <View
                      key={entry.id}
                      onClick={() => !entry.duplicate && handleTogglePreviewGender(entry)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-control ${
                        entry.duplicate
                          ? 'bg-court-soft opacity-50'
                          : 'bg-court-soft active:scale-95 transition-transform'
                      }`}
                    >
                      <Text className='text-[13px] font-bold text-court-ink max-w-[110px] truncate'>
                        {entry.name}
                      </Text>
                      {entry.duplicate ? (
                        <Text className='text-[10px] text-court-muted'>已存在</Text>
                      ) : (
                        <GenderBadge gender={entry.gender} compact />
                      )}
                    </View>
                  ))}
                </View>

                {previewSummary.unknown > 0 && (
                  <View className='flex items-center gap-2 pt-0.5'>
                    <Text className='text-[11px] text-court-muted'>待定快捷设置：</Text>
                    <View
                      onClick={() => handleBatchUnknown('male')}
                      className='inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-accent-blueSoft text-accent-blue whitespace-nowrap active:opacity-70'
                    >
                      <View className='w-1.5 h-1.5 rounded-full bg-accent-blue' />
                      <Text>全设男</Text>
                    </View>
                    <View
                      onClick={() => handleBatchUnknown('female')}
                      className='inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-50 text-accent-rose whitespace-nowrap active:opacity-70'
                    >
                      <View className='w-1.5 h-1.5 rounded-full bg-accent-rose' />
                      <Text>全设女</Text>
                    </View>
                  </View>
                )}
              </View>
            )}

            <AppButton
              variant='dark'
              block
              size='md'
              disabled={validEntries.length === 0}
              onClick={handleConfirmImport}
            >
              确认导入 {validEntries.length > 0 ? `${validEntries.length} 名球友` : ''}
            </AppButton>
          </SurfaceCard>
        )}

        {/* 单人快加入口 */}
        <SurfaceCard className='px-3 py-2 flex items-center gap-2'>
          <Input
            value={quickName}
            maxlength={16}
            confirmType='done'
            onInput={(e) => setQuickName(e.detail.value)}
            onConfirm={handleQuickAddPlayer}
            placeholder='补录 1 位球友昵称'
            className='flex-1 min-w-0 h-[36px] px-2.5 rounded-control bg-court-soft text-[13px] text-court-ink'
          />
          <View
            onClick={() => setQuickGender((g) => (g === 'male' ? 'female' : 'male'))}
            className={`w-[36px] h-[36px] rounded-full flex items-center justify-center text-[12px] font-bold flex-shrink-0 active:scale-95 transition-transform ${
              quickGender === 'male'
                ? 'bg-accent-blueSoft text-accent-blue'
                : 'bg-rose-50 text-accent-rose'
            }`}
          >
            <Text className='leading-none'>{quickGender === 'male' ? '男' : '女'}</Text>
          </View>
          <View
            onClick={handleQuickAddPlayer}
            className='h-[36px] px-3.5 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center text-[12px] font-bold flex-shrink-0 whitespace-nowrap active:scale-95 transition-transform'
          >
            <Text className='leading-none'>+ 加人</Text>
          </View>
        </SurfaceCard>

        {/* 参赛名单 */}
        <View className='flex flex-col gap-3 reveal reveal-2'>
          <SectionHeader
            title='参赛名单'
            right={
              <Text className='text-[11px] text-court-muted'>
                {isSquadMode
                  ? '点红/蓝切换'
                  : isFixedPairMode
                  ? '相邻为搭档'
                  : '点性别切换'}
              </Text>
            }
          />

          <View className='grid grid-cols-2 gap-2.5'>
            {players.map((p, idx) => {
              const pairIndex = Math.floor(idx / 2) + 1;
              const isSquadA = (p.squad ?? 'A') === 'A';
              return (
                <SurfaceCard key={p.id} className='p-2.5 space-y-2'>
                  <View className='flex items-center justify-between gap-1'>
                    <View className='flex items-center gap-1.5 min-w-0 flex-1'>
                      <PlayerAvatar name={p.name} gender={p.gender} size='xs' />
                      <Text className='block text-[13px] font-extrabold text-court-ink truncate flex-1 min-w-0'>
                        {p.name}
                      </Text>
                    </View>
                    <View
                      onClick={() => handleRemovePlayer(p.id, p.name)}
                      className='w-5 h-5 rounded-full bg-court-soft flex items-center justify-center flex-shrink-0 active:bg-rose-50 active:text-accent-rose transition-colors'
                    >
                      <Text className='text-[12px] text-slate-400 leading-none'>×</Text>
                    </View>
                  </View>

                  <View className='flex items-center justify-between gap-1.5'>
                    <Text className='text-[11px] font-semibold text-court-muted tabular-nums truncate'>
                      {isFixedPairMode ? `搭档 ${pairIndex} 组` : `#${idx + 1}`}
                    </Text>
                    {isSquadMode ? (
                      <Text
                        onClick={() => handleTogglePlayerSquad(p.id, isSquadA ? 'B' : 'A')}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap active:scale-95 transition-transform ${
                          isSquadA
                            ? 'bg-rose-50 text-accent-rose'
                            : 'bg-accent-blueSoft text-accent-blue'
                        }`}
                      >
                        {isSquadA ? '红队' : '蓝队'}
                      </Text>
                    ) : (
                      <GenderBadge
                        gender={p.gender}
                        compact
                        onClick={() => handleTogglePlayerGender(p.id, p.gender)}
                      />
                    )}
                  </View>
                </SurfaceCard>
              );
            })}
          </View>
        </View>
      </View>

      <StickyActionBar>
        <View className='flex items-center gap-3'>
          <View className='flex-1 min-w-0'>
            <Text className='block text-[14px] font-bold text-court-ink tabular-nums'>
              {players.length >= 4 ? `已就绪 · ${players.length} 人` : `还差 ${4 - players.length} 人`}
            </Text>
          </View>
          <AppButton
            size='md'
            variant={
              tournament.status === 'finished' ||
              tournament.status === 'running' ||
              players.length >= 4
                ? 'primary'
                : 'muted'
            }
            primaryCta
            disabled={starting}
            className='w-[156px]'
            onClick={handleStartMatch}
          >
            {tournament.status === 'finished'
              ? '查看赛果'
              : tournament.status === 'running'
              ? '返回赛程'
              : '生成排阵开赛'}
          </AppButton>
        </View>
      </StickyActionBar>
    </View>
  );
}
