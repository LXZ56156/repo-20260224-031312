import { useMemo, useState } from 'react';
import { View, Text, Textarea, Button } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { SafeNavBar } from '@/components/SafeNavBar';
import { GenderBadge } from '@/components/GenderBadge';
import {
  cycleGender,
  parseRosterText,
  SAMPLE_WECHAT_RELAY,
  summarizeGender,
  type ParsedRosterEntry,
  type PlayerGender
} from '@/core/rosterImport';
import type { RosterPlayer } from '@/core/rotation';

const INITIAL_ROSTER: RosterPlayer[] = [
  { id: 'p1', name: '林子轩', gender: 'male' },
  { id: 'p2', name: '陈思琪', gender: 'female' },
  { id: 'p3', name: '阿杰', gender: 'male' },
  { id: 'p4', name: '小周', gender: 'female' }
];

export default function LobbyPage() {
  const [players, setPlayers] = useState<RosterPlayer[]>(INITIAL_ROSTER);
  const [importOpen, setImportOpen] = useState(true);
  const [rawText, setRawText] = useState(
    '5. 老王 男\n6. 晓敏(女)\n7. 大飞\n8. 佳佳♀'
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
    const appended: RosterPlayer[] = validEntries.map((e, i) => ({
      id: `p_${Date.now()}_${i}`,
      name: e.name,
      gender: e.gender
    }));
    setPlayers((prev) => [...prev, ...appended]);
    setRawText('');
    setGenderOverrides({});
    setImportOpen(false);
    Taro.showToast({ title: `已导入 ${appended.length} 人`, icon: 'success' });
  };

  const handleToggleRosterGender = (id: string) => {
    setPlayers((prev) =>
      prev.map((p) => (p.id === id ? { ...p, gender: cycleGender(p.gender) } : p))
    );
  };

  const handleRemovePlayer = (id: string) => {
    setPlayers((prev) => prev.filter((p) => p.id !== id));
  };

  const handleStartMatch = () => {
    if (players.length < 4) {
      Taro.showToast({ title: '至少需要 4 人才能开赛', icon: 'none' });
      return;
    }
    Taro.navigateTo({ url: '/pages/match/index' });
  };

  return (
    <View className='min-h-screen bg-court-bg pb-28'>
      <SafeNavBar title='赛事大厅' subtitle='名单管理 · 性别识别与校验' showBack />

      <View className='px-4 pt-4 space-y-4'>
        {/* 赛事概览卡 */}
        <View className='bg-white rounded-hero p-4 border border-court-line shadow-sm'>
          <View className='flex items-start justify-between gap-2'>
            <View className='min-w-0 flex-1'>
              <Text className='block text-[18px] font-extrabold text-court-ink leading-snug'>
                周六晚佛山羽协 8 人双打轮转
              </Text>
              <Text className='block mt-1 text-[12px] text-court-muted'>
                多人轮转 · 2 片场地 · 满 4 人即可开赛
              </Text>
            </View>
            <Text className='px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 flex-shrink-0'>
              待开赛
            </Text>
          </View>

          {/* 性别分布条 */}
          <View className='mt-3.5 pt-3 border-t border-court-line flex items-center justify-between'>
            <View className='flex items-center gap-2 text-[12px]'>
              <Text className='font-bold text-court-ink'>已报名 {rosterSummary.total} 人</Text>
              <Text className='text-sky-700 font-semibold'>♂ {rosterSummary.male}</Text>
              <Text className='text-rose-600 font-semibold'>♀ {rosterSummary.female}</Text>
              {rosterSummary.unknown > 0 && (
                <Text className='text-amber-700 font-semibold'>? {rosterSummary.unknown}</Text>
              )}
            </View>
            <Text
              onClick={() => setImportOpen((v) => !v)}
              className='text-[12px] font-bold text-brand-600 active:opacity-70'
            >
              {importOpen ? '收起导入' : '+ 批量导入'}
            </Text>
          </View>
        </View>

        {/* 群主批量导入 + 性别可视化预览（直击用户反馈核心） */}
        {importOpen && (
          <View className='bg-white rounded-card p-4 border border-brand-100 shadow-sm space-y-3'>
            <View className='flex items-center justify-between'>
              <View>
                <Text className='block text-[15px] font-bold text-court-ink'>
                  群主粘贴接龙 · 性别可视化导入
                </Text>
                <Text className='block text-[11px] text-court-muted mt-0.5'>
                  自动识别 男/女/♂/♀，点击下方标签可一键改性别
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

        {/* 已报名球友名单（双列网格，支持点击性别标签快速切换） */}
        <View className='space-y-2.5'>
          <View className='flex items-center justify-between px-1'>
            <Text className='text-[14px] font-bold text-court-ink'>参赛名单</Text>
            <Text className='text-[11px] text-court-muted'>点性别标签可切换</Text>
          </View>

          <View className='grid grid-cols-2 gap-2.5'>
            {players.map((p, idx) => (
              <View
                key={p.id}
                className='bg-white rounded-card p-3 border border-court-line flex items-center justify-between gap-2'
              >
                <View className='flex items-center gap-2 min-w-0 flex-1'>
                  <View
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-[13px] font-bold flex-shrink-0 ${
                      p.gender === 'female'
                        ? 'bg-rose-50 text-rose-600'
                        : p.gender === 'male'
                        ? 'bg-sky-50 text-sky-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {p.name.slice(0, 1)}
                  </View>
                  <View className='min-w-0 flex-1'>
                    <Text className='block text-[13px] font-bold text-court-ink truncate'>
                      {p.name}
                    </Text>
                    <Text className='block text-[10px] text-court-muted'>#{idx + 1}</Text>
                  </View>
                </View>

                <View className='flex items-center gap-1 flex-shrink-0'>
                  <GenderBadge
                    gender={p.gender}
                    compact
                    onClick={() => handleToggleRosterGender(p.id)}
                  />
                  <Text
                    onClick={() => handleRemovePlayer(p.id)}
                    className='text-[14px] text-slate-300 px-1 active:text-rose-500'
                  >
                    ×
                  </Text>
                </View>
              </View>
            ))}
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
            自动避重搭档 · 均衡轮休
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
