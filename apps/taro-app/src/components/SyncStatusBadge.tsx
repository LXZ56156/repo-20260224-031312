import { View, Text } from '@tarojs/components';
import type { SyncStatus } from '@/store/tournamentStore';

interface SyncStatusBadgeProps {
  status: SyncStatus;
  message?: string;
}

export function SyncStatusBadge({ status, message }: SyncStatusBadgeProps) {
  const cfg =
    status === 'synced'
      ? {
          dot: 'bg-brand-500',
          cls: 'bg-brand-50 text-brand-700 border-brand-100',
          label: message || '云端已同步'
        }
      : status === 'syncing'
      ? {
          dot: 'bg-amber-400 live-dot',
          cls: 'bg-amber-50 text-amber-700 border-amber-200',
          label: message || '同步中...'
        }
      : status === 'error'
      ? {
          dot: 'bg-rose-500',
          cls: 'bg-rose-50 text-rose-600 border-rose-200',
          label: message || '同步异常·已存本地'
        }
      : {
          dot: 'bg-slate-400',
          cls: 'bg-court-soft text-court-muted border-court-line',
          label: message || '本地预览'
        };

  return (
    <View
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-semibold flex-shrink-0 ${cfg.cls}`}
    >
      <View className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      <Text className='whitespace-nowrap'>{cfg.label}</Text>
    </View>
  );
}
