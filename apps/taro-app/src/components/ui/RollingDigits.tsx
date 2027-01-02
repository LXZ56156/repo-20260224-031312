import { useRef } from 'react';
import { Text, View } from '@tarojs/components';

interface RollingDigitsProps {
  value: string | number;
  className?: string;
  direction?: 'up' | 'down';
}

function parseComparableNumber(raw: string): number {
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/**
 * A3 轻量纵移翻牌数字组件（真机 60/120fps 零卡顿版）：
 * - 单节点 <View><Text>，零 mask-image、零 setTimeout、零二次 setData
 * - 通过交替 GPU keyframe（translate3d + scale + opacity）在每次数值变化时瞬时触发流畅翻牌
 */
export function RollingDigits({ value, className = '', direction }: RollingDigitsProps) {
  const str = String(value);
  const prevRef = useRef(str);
  const animRef = useRef<{ dir: 'up' | 'down'; parity: boolean; active: boolean }>({
    dir: 'up',
    parity: false,
    active: false
  });

  if (prevRef.current !== str) {
    const nextDir: 'up' | 'down' =
      direction ??
      (parseComparableNumber(str) >= parseComparableNumber(prevRef.current) ? 'up' : 'down');
    animRef.current = {
      dir: nextDir,
      parity: !animRef.current.parity,
      active: true
    };
    prevRef.current = str;
  }

  const animCls = animRef.current.active
    ? animRef.current.dir === 'up'
      ? animRef.current.parity
        ? 'score-roll-up-a'
        : 'score-roll-up-b'
      : animRef.current.parity
      ? 'score-roll-down-a'
      : 'score-roll-down-b'
    : '';

  return (
    <View className={`inline-flex items-center justify-center ${animCls}`}>
      <Text className={`tabular-nums whitespace-nowrap ${className}`}>{str}</Text>
    </View>
  );
}
