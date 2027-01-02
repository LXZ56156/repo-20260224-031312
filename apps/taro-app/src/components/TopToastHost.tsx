import { useMemo } from 'react';
import { Text, View } from '@tarojs/components';
import { getSafeWindowMetrics, isLowEndAndroidWeapp } from '@/platform/windowMetrics';
import { toastStore, useTopToast } from '@/store/toastStore';

/**
 * T1 顶部灵动轻提示（贴合 SafeNavBar 下方，不遮挡底部 Dock 与录分按钮，支持一键撤回）
 */
export function TopToastHost() {
  const toast = useTopToast();
  const topOffset = useMemo(() => getSafeWindowMetrics().totalTopHeight + 8, []);
  const useSolidFallback = useMemo(() => isLowEndAndroidWeapp(), []);

  if (!toast) return null;

  const dotCls =
    toast.tone === 'error'
      ? 'bg-accent-rose'
      : toast.tone === 'info'
      ? 'bg-accent-blue'
      : 'bg-brand-500';

  return (
    <View
      style={{ top: `${topOffset}px` }}
      className='fixed left-4 right-4 z-[90] flex justify-center pointer-events-none'
    >
      <View
        key={toast.id}
        className={`top-toast-enter pointer-events-auto max-w-[340px] px-3.5 py-2 rounded-full flex items-center gap-2 ${
          useSolidFallback ? 'bg-white border border-court-line shadow-elevated' : 'top-toast-pill'
        }`}
      >
        <View className={`w-2 h-2 rounded-full flex-shrink-0 ${dotCls}`} />
        <Text className='text-[12px] font-semibold text-court-ink truncate min-w-0'>
          {toast.message}
        </Text>
        {toast.onUndo && (
          <View
            onClick={() => toastStore.triggerUndo(toast.id)}
            className='pl-2 ml-0.5 border-l border-court-line flex items-center justify-center flex-shrink-0 tap-pill'
          >
            <Text className='text-[12px] font-bold text-brand-600 whitespace-nowrap leading-none'>
              {toast.undoLabel || '撤回'}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}
