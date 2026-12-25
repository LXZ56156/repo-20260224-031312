import { View, Text } from '@tarojs/components';
import type { PlayerGender } from '@/core/rosterImport';

interface GenderBadgeProps {
  gender: PlayerGender;
  compact?: boolean;
  onClick?: () => void;
}

const GENDER_STYLE: Record<PlayerGender, { dotCls: string; label: string; cls: string }> = {
  male: {
    dotCls: 'bg-accent-blue',
    label: '男',
    cls: 'bg-accent-blueSoft text-accent-blue'
  },
  female: {
    dotCls: 'bg-accent-rose',
    label: '女',
    cls: 'bg-accent-rose/10 text-accent-rose'
  },
  unknown: {
    dotCls: 'bg-accent-gold',
    label: '待定',
    cls: 'bg-accent-amber/10 text-accent-gold'
  }
};

/**
 * 使用纯几何圆点 + 居中 View 容器，彻底消灭 iOS 微信 Unicode ♂/♀ 符号基线错位。
 */
export function GenderBadge({ gender, compact = false, onClick }: GenderBadgeProps) {
  const cfg = GENDER_STYLE[gender];
  return (
    <View
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1 rounded-full font-semibold whitespace-nowrap flex-shrink-0 ${
        compact ? 'h-[20px] px-2 text-[10px]' : 'h-[22px] px-2.5 text-[11px]'
      } ${cfg.cls} ${onClick ? 'active:opacity-70' : ''}`}
    >
      <View className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${cfg.dotCls}`} />
      <Text className='leading-none'>{cfg.label}</Text>
    </View>
  );
}
