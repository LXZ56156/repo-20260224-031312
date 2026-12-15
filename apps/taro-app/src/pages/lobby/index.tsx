import { useMemo, useState } from 'react';
import { View, Text, Textarea, Button } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { GenderBadge } from '@/components/GenderBadge';
import { SyncStatusBadge } from '@/components/SyncStatusBadge';
import {
  cycleGender,
  parseRosterText,
  SAMPLE_WECHAT_RELAY,
  summarizeGender,
  type ParsedRosterEntry,
  type PlayerGender
} from '@/core/rosterImport';
import { buildInviteMessage } from '@/core/shareInvite';
import { cloudAddPlayers, cloudGenerateShareCode, cloudStartTournament } from '@/platform/cloud';
import { tournamentStore, useActiveTournament } from '@/store/tournamentStore';

export default function LobbyPage() {
  const tournament = useActiveTournament();
  const players = tournament.players;

  const [importOpen, setImportOpen] = useState(tournament.mode === 'multi_rotate');
  const [rawText, setRawText] = useState(
    '9. 阿豪 男\n10. 梦琪(女)\n11. 小林\n12. 思思♀'
  );
  const [genderOverrides, setGenderOverrides] = useState<Record<string, PlayerGender>>({});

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

    const cloudId = tournamentStore.getState().cloudId;
    if (cloudId && added > 0) {
      tournamentStore.setSyncState('syncing', '同步名单中...');
      void cloudAddPlayers({ tournamentId: cloudId, players: payloadPlayers }).then((res) => {
        if (res.offlineFallback) {
          tournamentStore.setSyncState('local', 'H5 本地预览');
        } else if (res.ok) {
          tournamentStore.setSyncState('synced', '名单已同步');
        } else {
          tournamentStore.setSyncState('error', '名单同步失败·已存本地');
        }
      });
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
    Taro.setClipboardData({
      data: msg,
      success: () => {
        Taro.showToast({ title: '邀请口令已复制，发微信群即可入局', icon: 'none' });
      }
    });
  };

  const handleStartMatch = () => {
    const res = tournamentStore.startTournament();
    if (!res.ok) {
      Taro.showToast({ title: res.error || '无法开赛', icon: 'none' });
      return;
    }

    const cloudId = tournamentStore.getState().cloudId;
    if (cloudId) {
      tournamentStore.setSyncState('syncing', '同步开赛中...');
      void cloudStartTournament({ tournamentId: cloudId }).then((cloudRes) => {
        if (cloudRes.offlineFallback) {
          tournamentStore.setSyncState('local', 'H5 本地预览');
        } else if (cloudRes.ok) {
          tournamentStore.setSyncState('synced', '云端已开赛');
        } else {
          tournamentStore.setSyncState('error', '开赛同步失败·已存本地');
        }
      });
    }

    Taro.navigateTo({ url: '/pages/match/index' });
  };

  const isSquadMode = tournament.mode === 'squad_doubles';
  const isFixedPairMode = tournament.mode === 'fixed_pair_rr';
  const pairCount = Math.floor(players.length / 2);

  return (
    <View className='min-h-screen bg-court-bg pb-28'>
      <SafeNavBar title='赛事大厅' subtitle='名单管理 · 性别识别与编队' showBack />

      <View className='px-4 pt-4 space-y-4'>
        {/* 赛事概览卡 */}
        <View className='bg-white rounded-hero p-4 border border-court-line shadow-sm'>
          <View className='flex items-start justify-between gap-2'>
            <View className='min-w-0 flex-1'>
              <Text className='block text-[18px] font-extrabold text-court-ink leading-snug'>
                {tournament.name}
              </Text>
              <Text className='block mt-1 text-[12px] text-court-muted'>
                {tournament.modeLabel} · {tournament.pointsPerGame}分制 · {tournament.courtCount} 片场地
              </Text>
            </View>
            <View className='flex flex-col items-end gap-1.5 flex-shrink-0'>
              <Text className='px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200'>
                {tournament.status === 'running' ? '进行中' : tournament.status === 'finished' ? '已完赛' : '待开赛'}
              </Text>
              <SyncStatusBadge status={tournament.syncStatus} message={tournament.syncMessage} />
            </View>
          </View>

          {/* 性别分布条 */}
          <View className='mt-3.5 pt-3 border-t border-court-line flex flex-wrap items-center justify-between gap-y-2'>
            <View className='flex items-center gap-2 text-[12px]'>
              <Text className='font-bold text-court-ink'>已报名 {rosterSummary.total} 人</Text>
              <Text className='text-sky-700 font-semibold'>♂ {rosterSummary.male}</Text>
              <Text className='text-rose-600 font-semibold'>♀ {rosterSummary.female}</Text>
              {rosterSummary.unknown > 0 && (
                <Text className='text-amber-700 font-semibold'>? {rosterSummary.unknown}</Text>
              )}
            </View>
            <View className='flex items-center gap-2 flex-shrink-0'>
              <Text
                onClick={handleCopyInvite}
                className='px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 text-[11px] font-bold border border-brand-100 active:opacity-70'
              >
                邀请口令
              </Text>
              <Text
                onClick={() => setImportOpen((v) => !v)}
                className='text-[12px] font-bold text-brand-600 active:opacity-70'
              >
                {importOpen ? '收起导入' : '+ 批量导入'}
              </Text>
            </View>
          </View>
        </View>

        {/* 小队双打模式：红蓝分队条 */}
        {isSquadMode && (
          <View className='bg-white rounded-card p-3.5 border border-accent-blue/30 flex items-center justify-between gap-2'>
            <View className='flex items-center gap-2.5 min-w-0'>
              <Text className='px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 border border-rose-200 text-[12px] font-bold whitespace-nowrap'>
                红队 {squadCounts.a} 人
              </Text>
              <Text className='text-[12px] font-bold text-slate-400'>VS</Text>
              <Text className='px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 text-[12px] font-bold whitespace-nowrap'>
                蓝队 {squadCounts.b} 人
              </Text>
            </View>
            <Text
              onClick={() => tournamentStore.autoBalanceSquads()}
              className='px-2.5 py-1 rounded-full bg-court-bg border border-court-line text-[11px] font-bold text-court-ink whitespace-nowrap active:opacity-70'
            >
              一键均衡
            </Text>
          </View>
        )}

        {/* 固定搭档循环模式：分组提示条 */}
        {isFixedPairMode && (
          <View className='bg-white rounded-card p-3.5 border border-amber-200 flex items-center justify-between gap-2'>
            <View className='min-w-0'>
              <Text className='block text-[13px] font-bold text-court-ink'>
                已编成 {pairCount} 组固定搭档
              </Text>
              <Text className='block text-[11px] text-court-muted mt-0.5'>
                按名单顺序两两成对，循环交手不拆对
              </Text>
            </View>
            <Text
              onClick={() => tournamentStore.rotatePairOrder()}
              className='px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-700 whitespace-nowrap active:opacity-70'
            >
              轮换搭档
            </Text>
          </View>
        )}

        {/* 群主批量导入 + 性别可视化预览 */}
        {importOpen && (
          <View className='bg-white rounded-card p-4 border border-brand-100 shadow-sm space-y-3'>
            <View className='flex items-center justify-between'>
              <View>
                <Text className='block text-[15px] font-bold text-court-ink'>
                  群主粘贴接龙 · 性别可视化导入
                </Text>
                <Text className='block text-[11px] text-court-muted mt-0.5'>
                  自动识别 男/女/♂/♀，点下方标签一键改性别
                </Text>
              </View>
              <Text
                onClick={() => {
                  setRawText(SAMPLE_WECHAT_RELAY);
                  setGenderOverrides({});
                }}
                className='text-[11px] font-semibold px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 flex-shrink-0'
              >
                填示例
              </Text>
            </View>

            <View className='rounded-xl bg-court-bg border border-court-line p-3'>
              <Textarea
                value={rawText}
                onInput={(e) => setRawText(e.detail.value)}
                placeholder='直接粘贴微信群接龙，如：&#10;1. 林子轩 男&#10;2. 陈思琪(女)&#10;3. 大飞'
                maxlength={2000}
                className='w-full h-[96px] bg-transparent text-[13px] text-court-ink leading-relaxed box-border'
              />
            </View>

            {/* 实时解析预览区 */}
            {parsedEntries.length > 0 && (
              <View className='space-y-2.5 pt-1'>
                <View className='flex items-center justify-between'>
                  <Text className='text-[12px] font-bold text-court-ink'>
                    识别预览（新增 {validEntries.length} 人）
                  </Text>
                  <View className='flex items-center gap-1.5 text-[11px]'>
                    <Text className='text-sky-700 font-semibold'>男 {previewSummary.male}</Text>
                    <Text className='text-rose-600 font-semibold'>女 {previewSummary.female}</Text>
                    {previewSummary.unknown > 0 && (
                      <Text className='text-amber-700 font-semibold'>
                        待定 {previewSummary.unknown}
                      </Text>
                    )}
                  </View>
                </View>

                <View className='flex flex-wrap gap-2'>
                  {parsedEntries.map((entry) => (
                    <View
                      key={entry.id}
                      onClick={() => !entry.duplicate && handleTogglePreviewGender(entry)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border ${
                        entry.duplicate
                          ? 'bg-slate-50 border-slate-200 opacity-50'
                          : 'bg-white border-court-line active:scale-95'
                      }`}
                    >
                      <Text className='text-[13px] font-semibold text-court-ink max-w-[110px] truncate'>
                        {entry.name}
                      </Text>
                      {entry.duplicate ? (
                        <Text className='text-[10px] text-slate-500'>已存在</Text>
                      ) : (
                        <GenderBadge gender={entry.gender} compact />
                      )}
                    </View>
                  ))}
                </View>

                {previewSummary.unknown > 0 && (
                  <View className='flex items-center gap-2 pt-1'>
                    <Text className='text-[11px] text-court-muted'>待定快捷设置：</Text>
                    <Text
                      onClick={() => handleBatchUnknown('male')}
                      className='text-[11px] font-semibold px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200'
                    >
                      全设 ♂ 男
                    </Text>
                    <Text
                      onClick={() => handleBatchUnknown('female')}
                      className='text-[11px] font-semibold px-2.5 py-1 rounded-full bg-rose-50 text-rose-600 border border-rose-200'
                    >
                      全设 ♀ 女
                    </Text>
                  </View>
                )}
              </View>
            )}

            <Button
              onClick={handleConfirmImport}
              className='w-full h-[42px] leading-[42px] rounded-xl bg-brand-600 text-white text-[14px] font-bold m-0'
            >
              确认导入 {validEntries.length > 0 ? `${validEntries.length} 名球友` : ''}
            </Button>
          </View>
        )}

        {/* 已报名球友名单 */}
        <View className='space-y-2.5'>
          <View className='flex items-center justify-between px-1'>
            <Text className='text-[14px] font-bold text-court-ink'>参赛名单</Text>
            <Text className='text-[11px] text-court-muted'>
              {isSquadMode
                ? '点红/蓝切换小队'
                : isFixedPairMode
                ? '两两相邻为固定搭档'
                : '点性别标签可切换'}
            </Text>
          </View>

          <View className='grid grid-cols-2 gap-2.5'>
            {players.map((p, idx) => {
              const pairIndex = Math.floor(idx / 2) + 1;
              const isSquadA = (p.squad ?? 'A') === 'A';
              return (
                <View
                  key={p.id}
                  className='bg-white rounded-card p-2.5 border border-court-line space-y-2'
                >
                  <View className='flex items-center justify-between gap-1.5'>
                    <View className='flex items-center gap-2 min-w-0 flex-1'>
                      <View
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold flex-shrink-0 ${
                          p.gender === 'female'
                            ? 'bg-rose-50 text-rose-600'
                            : p.gender === 'male'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {p.name.slice(0, 1)}
                      </View>
                      <Text className='text-[13px] font-bold text-court-ink truncate flex-1'>
                        {p.name}
                      </Text>
                    </View>
                    <Text
                      onClick={() => tournamentStore.removePlayer(p.id)}
                      className='text-[14px] text-slate-300 px-1 flex-shrink-0 active:text-rose-500'
                    >
                      ×
                    </Text>
                  </View>

                  <View className='flex items-center justify-between gap-1.5 pl-0.5'>
                    <Text className='text-[11px] font-semibold text-court-muted truncate'>
                      {isFixedPairMode ? `搭档 ${pairIndex} 组` : `#${idx + 1}`}
                    </Text>
                    {isSquadMode ? (
                      <Text
                        onClick={() => tournamentStore.togglePlayerSquad(p.id)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                          isSquadA
                            ? 'bg-rose-50 text-rose-600 border-rose-200'
                            : 'bg-sky-50 text-sky-700 border-sky-200'
                        }`}
                      >
                        {isSquadA ? '红队' : '蓝队'}
                      </Text>
                    ) : (
                      <GenderBadge
                        gender={p.gender}
                        compact
                        onClick={() => tournamentStore.togglePlayerGender(p.id)}
                      />
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </View>

      {/* 底部吸底主操作栏 */}
      <View className='fixed bottom-0 left-0 right-0 z-20 bg-white/95 border-t border-court-line px-4 py-3 flex items-center gap-3'>
        <View className='flex-1'>
          <Text className='block text-[13px] font-bold text-court-ink'>
            {players.length >= 4 ? `已就绪（${players.length} 人）` : `还差 ${4 - players.length} 人`}
          </Text>
          <Text className='block text-[11px] text-court-muted'>
            {isSquadMode
              ? '红蓝对决 · 均衡上场'
              : isFixedPairMode
              ? '固搭循环 · 两两交手'
              : '自动避重搭档 · 均衡轮休'}
          </Text>
        </View>
        <Button
          onClick={handleStartMatch}
          className='w-[152px] h-[44px] leading-[44px] rounded-xl bg-brand-600 text-white text-[15px] font-bold m-0'
        >
          生成排阵开赛
        </Button>
      </View>
    </View>
  );
}
