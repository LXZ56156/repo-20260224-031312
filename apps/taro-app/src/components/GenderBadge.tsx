import { Text } from '@tarojs/components';
import type { PlayerGender } from '@/core/rosterImport';

interface GenderBadgeProps {
  gender: PlayerGender;
  compact?: boolean;
  onClick?: () => void;
}

const GENDER_STYLE: Record<PlayerGender, { symbol: string; label: string; cls: string }> = {
  male: {
    symbol: '♂',
    label: '男',
    cls: 'bg-sky-50 text-sky-700 border-sky-200'
  },
  female: {
    symbol: '♀',
    label: '女',
    cls: 'bg-rose-50 text-rose-600 border-rose-200'
  },
  unknown: {
    symbol: '?',
    label: '待定',
    cls: 'bg-amber-50 text-amber-700 border-amber-200'
  }
};

export function GenderBadge({ gender, compact = false, onClick }: GenderBadgeProps) {
  const cfg = GENDER_STYLE[gender];
  return (
    <Text
      onClick={onClick}
      className={`inline-flex items-center justify-center rounded-full border font-semibold flex-shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${cfg.cls} ${onClick ? 'active:opacity-70' : ''}`}
    >
      {cfg.symbol} {cfg.label}
    </Text>
  );
}
