import { useSyncExternalStore } from 'react';

export interface TabBarSnapshot {
  selected: number;
  prevSelected: number;
  transitionId: number;
}

type Listener = () => void;

class TabBarStore {
  private snapshot: TabBarSnapshot = {
    selected: 0,
    prevSelected: 0,
    transitionId: 0
  };
  private listeners = new Set<Listener>();

  getSnapshot = (): TabBarSnapshot => this.snapshot;

  getSelected = (): number => this.snapshot.selected;

  /**
   * 页面 onShow 同步当前索引：
   * 若已是目标索引则不重置 transitionId，避免打断正在进行的液态滑动。
   */
  setSelected = (index: number): void => {
    if (this.snapshot.selected === index) return;
    this.snapshot = {
      selected: index,
      prevSelected: this.snapshot.selected,
      transitionId: this.snapshot.transitionId + 1
    };
    this.listeners.forEach((fn) => fn());
  };

  /**
   * 点击 Tab 主动发起切换：记录 prevSelected 与递增 transitionId，
   * 供微信小程序各页面独立 custom-tab-bar 实例接力完成液态玻璃滑动与果冻形变。
   */
  triggerSwitch = (index: number): void => {
    if (this.snapshot.selected === index) return;
    this.snapshot = {
      selected: index,
      prevSelected: this.snapshot.selected,
      transitionId: this.snapshot.transitionId + 1
    };
    this.listeners.forEach((fn) => fn());
  };

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
}

export const tabBarStore = new TabBarStore();

export function useTabBarState(): TabBarSnapshot {
  return useSyncExternalStore(
    tabBarStore.subscribe,
    tabBarStore.getSnapshot,
    tabBarStore.getSnapshot
  );
}

export function useTabBarSelected(): number {
  return useTabBarState().selected;
}
