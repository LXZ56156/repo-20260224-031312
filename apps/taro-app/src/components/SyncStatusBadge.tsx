import { View, Text } from '@tarojs/components';
import type { SyncStatus } from '@/store/tournamentStore';

interface SyncStatusBadgeProps {
  status: SyncStatus;
  message?: string;
}

export function SyncStatusBadge({ status, message }: SyncStatusBadgeProps) {
  if (status === 'synced' || status === 'local') {
    const isSynced = status === 'synced';
    const label = message || (isSynced ? '云端已同步' : '本地预览');
    return (
      <View className='inline-flex items-center gap-1.5 flex-shrink-0'>
        <View
          className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
            isSynced ? 'bg-brand-500' : 'bg-slate-400'
          }`}
        />
        <Text className='text-[11px] font-medium text-court-secondary leading-none whitespace-nowrap'>
          {label}
        </Text>
      </View>
    );
  }

  const isError = status === 'error';
  const dotCls = isError ? 'bg-accent-rose' : 'bg-accent-amber live-dot';
  const wrapCls = isError
    ? 'bg-rose-50 text-accent-rose border-rose-200'
    : 'bg-amber-50 text-amber-700 border-amber-200';
  const label = message || (isError ? '同步异常·已存本地' : '同步中...');

  return (
    <View
      className={`inline-flex items-center gap-1.5 h-[24px] px-2.5 max-w-[160px] rounded-full border text-[11px] font-semibold flex-shrink-0 ${wrapCls}`}
    >
      <View className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dotCls}`} />
      <Text className='leading-none whitespace-nowrap truncate min-w-0'>{label}</Text>
    </View>
  );
}
