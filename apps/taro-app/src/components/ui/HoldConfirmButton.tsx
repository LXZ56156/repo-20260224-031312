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
 * D1 长按圆环确认按钮（纯 CSS conic-gradient 进度环 + 水平填充条）：
 * - 兼容 WeApp 原生 onTouchStart/End/Cancel 与 H5 鼠标 onMouseDown/Up/Leave
 * - 松手立即归零，防球馆单手误触解散/删除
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
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startRef = useRef(0);
  const triggeredRef = useRef(false);
  const hostRef = useRef<HTMLElement | null>(null);

  const stopHold = () => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setHolding(false);
    setProgress(0);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearInterval(timerRef.current);
    };
  }, []);

  const beginHold = () => {
    if (disabled || loading || timerRef.current !== null) return;
    triggeredRef.current = false;
    startRef.current = Date.now();
    setHolding(true);
    setProgress(2);

    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - startRef.current;
      const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
      setProgress(pct);
      if (pct >= 100 && !triggeredRef.current) {
        triggeredRef.current = true;
        stopHold();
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
      }
    }, 24);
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
  const trackRgba = isDanger ? 'rgba(225, 29, 72, 0.22)' : 'rgba(5, 150, 105, 0.22)';
  const baseBgCls = isDanger ? 'bg-accent-roseSoft' : 'bg-brand-50';
  const textCls = isDanger ? 'text-accent-rose' : 'text-brand-700';
  const fillBg = isDanger ? 'rgba(225, 29, 72, 0.14)' : 'rgba(16, 185, 107, 0.16)';
  const deg = Math.round(progress * 3.6);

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
        className='absolute top-0 bottom-0 left-0 pointer-events-none'
        style={{
          width: `${progress}%`,
          backgroundColor: fillBg
        }}
      />

      <View
        className='relative z-10 w-[18px] h-[18px] rounded-full flex items-center justify-center flex-shrink-0'
        style={{
          background: `conic-gradient(${accentHex} ${deg}deg, ${trackRgba} ${deg}deg 360deg)`
        }}
      >
        <View className={`w-[12px] h-[12px] rounded-full ${isDanger ? 'bg-accent-roseSoft' : 'bg-brand-50'}`} />
      </View>

      <Text className={`relative z-10 text-[12px] font-bold whitespace-nowrap leading-none ${textCls}`}>
        {loading ? '处理中…' : holding ? holdingLabel : label}
      </Text>
    </View>
  );
}
