import { useSyncExternalStore } from 'react';

type Listener = () => void;

class TabBarStore {
  private selected = 0;
  private listeners = new Set<Listener>();

  getSelected = (): number => this.selected;

  setSelected = (index: number): void => {
    if (this.selected === index) return;
    this.selected = index;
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

export function useTabBarSelected(): number {
  return useSyncExternalStore(
    tabBarStore.subscribe,
    tabBarStore.getSelected,
    tabBarStore.getSelected
  );
}
