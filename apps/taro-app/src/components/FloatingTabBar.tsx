import { useEffect, useMemo, useRef } from 'react';
import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { House, CirclePlus, User } from 'lucide-react-taro';
import { tabBarStore, useTabBarState } from '@/store/tabBarStore';
import { isLowEndAndroidWeapp } from '@/platform/windowMetrics';
import { COLORS } from '../theme/tokens';

const TAB_ITEMS = [
  {
    pagePath: '/pages/home/index',
    text: '首页',
    Icon: House
  },
  {
    pagePath: '/pages/launch/index',
    text: '发起',
    Icon: CirclePlus
  },
  {
    pagePath: '/pages/stats/index',
    text: '我的',
    Icon: User
  }
];

const tabScrollTopMap: Record<number, number> = {
  0: 0,
  1: 0,
  2: 0
};

function readH5ScrollTop(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  let taroPageTop = 0;
  const pages = document.querySelectorAll('.taro_page');
  for (let i = 0; i < pages.length; i += 1) {
    const el = pages[i];
    if (el instanceof HTMLElement && el.scrollTop > taroPageTop) {
      taroPageTop = el.scrollTop;
    }
  }
  return Math.max(
    0,
    Math.round(
      Math.max(
        window.scrollY || 0,
        document.documentElement?.scrollTop || 0,
        document.body?.scrollTop || 0,
        taroPageTop
      )
    )
  );
}

type RestoreHandle =
  | { type: 'raf'; id: number }
  | { type: 'timeout'; id: ReturnType<typeof setTimeout> };

interface FloatingTabBarProps {
  inShell?: boolean;
}

export function FloatingTabBar({ inShell = false }: FloatingTabBarProps) {
  const { selected, prevSelected, transitionId } = useTabBarState();
  const hasMoved = transitionId > 0 && prevSelected !== selected;
  const useSolidFallback = useMemo(() => isLowEndAndroidWeapp(), []);
  const switchSeqRef = useRef(0);
  const guardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoreHandleRef = useRef<RestoreHandle | null>(null);

  const cancelPendingGuard = () => {
    if (guardTimerRef.current !== null) {
      clearTimeout(guardTimerRef.current);
      guardTimerRef.current = null;
    }
  };

  const cancelPendingRestore = () => {
    const pending = restoreHandleRef.current;
    if (!pending) return;
    if (pending.type === 'raf' && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(pending.id);
    } else if (pending.type === 'timeout') {
      clearTimeout(pending.id);
    }
    restoreHandleRef.current = null;
  };

  const scheduleRestoreScrollTop = (targetTop: number, expectedSeq: number) => {
    cancelPendingRestore();
    const safeTop = Math.max(0, Math.round(targetTop));
    const applyScroll = () => {
      restoreHandleRef.current = null;
      if (expectedSeq !== switchSeqRef.current) return;
      try {
        Taro.pageScrollTo({ scrollTop: safeTop, duration: 0 });
      } catch {
        if (process.env.TARO_ENV === 'h5' && typeof window !== 'undefined') {
          window.scrollTo(0, safeTop);
        }
      }
    };

    if (process.env.TARO_ENV === 'h5' && typeof requestAnimationFrame === 'function') {
      const rafId = requestAnimationFrame(applyScroll);
      restoreHandleRef.current = { type: 'raf', id: rafId };
      return;
    }

    const timerId = setTimeout(applyScroll, 32);
    restoreHandleRef.current = { type: 'timeout', id: timerId };
  };

  useEffect(() => {
    return () => {
      switchSeqRef.current += 1;
      cancelPendingGuard();
      cancelPendingRestore();
    };
  }, []);

  const handleSwitch = (index: number) => {
    if (index === selected) return;
    const seq = ++switchSeqRef.current;
    cancelPendingGuard();
    cancelPendingRestore();

    if (!inShell) {
      tabBarStore.triggerSwitch(index);
      Taro.reLaunch({ url: '/pages/home/index' });
      return;
    }

    const fromIndex = selected;
    const savedTargetTop = tabScrollTopMap[index] ?? 0;

    if (process.env.TARO_ENV === 'h5') {
      tabScrollTopMap[fromIndex] = readH5ScrollTop();
      tabBarStore.triggerSwitch(index);
      scheduleRestoreScrollTop(savedTargetTop, seq);
      return;
    }

    // WeApp 端在切换 display 前异步读取当前视口 scrollTop，加序号与超时保护确保快切不串台不卡顿
    let switched = false;
    const commitSwitch = (capturedTop?: number) => {
      if (switched || seq !== switchSeqRef.current) return;
      switched = true;
      cancelPendingGuard();
      if (typeof capturedTop === 'number' && Number.isFinite(capturedTop)) {
        tabScrollTopMap[fromIndex] = Math.max(0, Math.round(capturedTop));
      }
      tabBarStore.triggerSwitch(index);
      scheduleRestoreScrollTop(savedTargetTop, seq);
    };

    guardTimerRef.current = setTimeout(() => commitSwitch(), 60);
    try {
      Taro.createSelectorQuery()
        .selectViewport()
        .scrollOffset((res) => {
          if (seq !== switchSeqRef.current) return;
          const scrollRes = res as { scrollTop?: number } | null;
          commitSwitch(scrollRes?.scrollTop);
        })
        .exec();
    } catch {
      commitSwitch();
    }
  };

  return (
    <View className='fixed left-0 right-0 bottom-0 z-50 px-5 pt-6 safe-bottom-bar sticky-bottom-fade pointer-events-none'>
      <View className={`liquid-dock ${useSolidFallback ? 'no-glass-fallback' : ''}`}>
        {/* 常驻单实例物理弹簧液态玻璃透镜（无动态 key 重建，事件绑定永久稳定） */}
        <View
          className='liquid-lens-track'
          style={{
            transform: `translate3d(${selected * 100}%, 0, 0)`
          }}
        >
          <View
            className={`liquid-lens-body ${hasMoved ? 'liquid-lens-morph' : ''} ${
              useSolidFallback ? 'no-glass-fallback' : ''
            }`}
          >
            <View className={`liquid-lens-sheen ${hasMoved ? 'liquid-lens-sheen-run' : ''}`} />
          </View>
        </View>

        {TAB_ITEMS.map((item, idx) => {
          const active = selected === idx;
          const IconComp = item.Icon;
          return (
            <View
              key={item.pagePath}
              onClick={() => handleSwitch(idx)}
              className={`liquid-dock-item ${active ? 'liquid-dock-item-active' : ''}`}
            >
              <View className={`liquid-dock-icon-wrap ${active ? 'liquid-dock-icon-active' : ''}`}>
                <IconComp
                  size={21}
                  color={active ? COLORS.brand[600] : COLORS.court.secondary}
                  strokeWidth={active ? 2.15 : 1.75}
                />
              </View>
              <Text className={`liquid-dock-label ${active ? 'liquid-dock-label-active' : ''}`}>
                {item.text}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
