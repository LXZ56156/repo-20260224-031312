import { useEffect, useRef, useState } from 'react';
import { Text, View } from '@tarojs/components';

interface RollingDigitsProps {
  value: string | number;
  className?: string;
  /** 数字变化方向；若不传则自动比较前后数值 */
  direction?: 'up' | 'down';
}

interface RollState {
  prev: string;
  next: string;
  dir: 'up' | 'down';
  seq: number;
}

function parseComparableNumber(raw: string): number {
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/**
 * A3 混搭机械滚轮数字组件（纯 CSS 双格 delta 滚动，零外部依赖）：
 * - 静止态仅渲染单个干净 <Text>（WXML 节点最少，textContent 纯净无重复数字）
 * - 数值变动瞬间挂载 320ms 纵向翻牌覆盖层，兼容微信小程序 <CustomWrapper> 与 Playwright getByText
 */
export function RollingDigits({ value, className = '', direction }: RollingDigitsProps) {
  const str = String(value);
  const prevRef = useRef(str);
  const seqRef = useRef(0);
  const [roll, setRoll] = useState<RollState | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    if (prev === str) return;
    prevRef.current = str;

    const dir: 'up' | 'down' =
      direction ??
      (parseComparableNumber(str) >= parseComparableNumber(prev) ? 'up' : 'down');
    const nextSeq = ++seqRef.current;
    setRoll({ prev, next: str, dir, seq: nextSeq });

    const timer = setTimeout(() => {
      if (seqRef.current === nextSeq) {
        setRoll(null);
      }
    }, 340);
    return () => clearTimeout(timer);
  }, [str, direction]);

  const isRolling = roll !== null && roll.next === str;
  const maxLen = isRolling ? Math.max(roll.prev.length, roll.next.length) : 0;
  const prevPadded = isRolling ? roll.prev.padStart(maxLen, ' ') : '';
  const nextPadded = isRolling ? roll.next.padStart(maxLen, ' ') : '';

  return (
    <View className='relative inline-flex items-center justify-center'>
      <Text
        className={`tabular-nums whitespace-nowrap ${className}`}
        style={isRolling ? { opacity: 0 } : undefined}
      >
        {str}
      </Text>

      {isRolling && (
        <View
          key={roll.seq}
          className='absolute inset-0 flex items-center justify-center pointer-events-none digit-reel-mask'
        >
          <View className='inline-flex items-baseline'>
            {Array.from(nextPadded).map((ch, idx) => {
              const oldCh = prevPadded[idx] ?? ' ';
              const changed = oldCh !== ch;
              const isDigit = /[0-9]/.test(ch) || /[0-9]/.test(oldCh);
              if (!changed || !isDigit) {
                return (
                  <Text key={`s_${idx}`} className={`tabular-nums ${className}`}>
                    {ch === ' ' ? '' : ch}
                  </Text>
                );
              }
              const topChar = roll.dir === 'up' ? (oldCh === ' ' ? '0' : oldCh) : ch;
              const botChar = roll.dir === 'up' ? ch : (oldCh === ' ' ? '0' : oldCh);
              return (
                <View key={`d_${idx}`} className='digit-reel-cell'>
                  <View
                    className={`digit-reel-strip ${
                      roll.dir === 'up' ? 'digit-roll-up' : 'digit-roll-down'
                    }`}
                  >
                    <View className='flex items-center justify-center'>
                      <Text className={`tabular-nums ${className}`}>{topChar}</Text>
                    </View>
                    <View className='flex items-center justify-center'>
                      <Text className={`tabular-nums ${className}`}>{botChar}</Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}
