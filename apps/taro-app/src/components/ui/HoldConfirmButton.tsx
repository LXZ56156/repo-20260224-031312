import { useEffect, useRef, useState } from 'react';
import { Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { isH5Preview } from '@/platform/cloud';
import { COLORS } from '../../theme/tokens';

interface HoldConfirmButtonProps {
  label: string;
  holdingLabel?: string;
  onConfirm: () => void;
  variant?: 'danger' | 'brand';
  durationMs?: number;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
}

/**
 * D1 长按圆环确认按钮（真机 60/120fps 纯 GPU 合成版）：
 * - 按住期间仅切换 1 次 boolean（零 setInterval、零高频 setData、零 conic-gradient 重绘）
 * - 填充条使用 scaleX、进度环使用双半圆 transform rotate 顺时针 0→360°
 */
export function HoldConfirmButton({
  label,
  holdingLabel = '继续按住…',
  onConfirm,
  variant = 'danger',
  durationMs = 950,
  disabled = false,
  loading = false,
  className = ''
}: HoldConfirmButtonProps) {
  const [holding, setHolding] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hostRef = useRef<HTMLElement | null>(null);

  const stopHold = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setHolding(false);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  const beginHold = () => {
    if (disabled || loading || timerRef.current !== null) return;
    setHolding(true);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setHolding(false);
      if (!isH5Preview()) {
        try {
          if (typeof Taro.vibrateShort === 'function') {
            void Taro.vibrateShort({ type: 'medium' });
          }
        } catch {
          // ignore
        }
      }
      onConfirm();
    }, durationMs);
  };

  const beginHoldRef = useRef(beginHold);
  const stopHoldRef = useRef(stopHold);
  beginHoldRef.current = beginHold;
  stopHoldRef.current = stopHold;

  useEffect(() => {
    if (process.env.TARO_ENV !== 'h5' || typeof document === 'undefined') return;
    const node = hostRef.current;
    if (!node || typeof node.addEventListener !== 'function') return;
    const handleDown = () => beginHoldRef.current();
    const handleUp = () => stopHoldRef.current();
    node.addEventListener('mousedown', handleDown);
    node.addEventListener('mouseup', handleUp);
    node.addEventListener('mouseleave', handleUp);
    return () => {
      node.removeEventListener('mousedown', handleDown);
      node.removeEventListener('mouseup', handleUp);
      node.removeEventListener('mouseleave', handleUp);
    };
  }, []);

  const isDanger = variant === 'danger';
  const accentHex = isDanger ? COLORS.accent.rose : COLORS.brand[600];
  const baseBgCls = isDanger ? 'bg-accent-roseSoft' : 'bg-brand-50';
  const textCls = isDanger ? 'text-accent-rose' : 'text-brand-700';
  const fillBg = isDanger ? 'rgba(225, 29, 72, 0.14)' : 'rgba(16, 185, 107, 0.16)';
  const trackBorder = isDanger ? 'rgba(225, 29, 72, 0.22)' : 'rgba(5, 150, 105, 0.22)';

  return (
    <View
      ref={hostRef}
      onTouchStart={beginHold}
      onTouchEnd={stopHold}
      onTouchCancel={stopHold}
      className={`relative h-[40px] px-3.5 rounded-full overflow-hidden inline-flex items-center justify-center gap-1.5 flex-shrink-0 select-none ${baseBgCls} ${
        disabled || loading ? 'opacity-50 pointer-events-none' : 'tap-pill'
      } ${className}`}
    >
      <View
        className={`hold-fill-bar ${holding ? 'hold-fill-bar-active' : ''}`}
        style={{ backgroundColor: fillBg }}
      />

      <View className='relative z-10 hold-ring-wrap'>
        <View
          className='absolute inset-0 rounded-full'
          style={{ border: `2.5px solid ${trackBorder}`, boxSizing: 'border-box' }}
        />
        <View className='hold-ring-half hold-ring-right'>
          <View
            className={`hold-ring-disc hold-ring-disc-right ${
              holding ? 'hold-ring-disc-right-active' : ''
            }`}
            style={{ borderTopColor: accentHex, borderRightColor: accentHex }}
          />
        </View>
        <View className='hold-ring-half hold-ring-left'>
          <View
            className={`hold-ring-disc hold-ring-disc-left ${
              holding ? 'hold-ring-disc-left-active' : ''
            }`}
            style={{ borderBottomColor: accentHex, borderLeftColor: accentHex }}
          />
        </View>
      </View>

      <Text className={`relative z-10 text-[12px] font-bold whitespace-nowrap leading-none ${textCls}`}>
        {loading ? '处理中…' : holding ? holdingLabel : label}
      </Text>
    </View>
  );
}
