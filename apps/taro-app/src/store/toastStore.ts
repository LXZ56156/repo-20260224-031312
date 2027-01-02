import { useSyncExternalStore } from 'react';

export type ToastTone = 'success' | 'info' | 'error';

export interface TopToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  undoLabel?: string;
  onUndo?: () => void;
}

export interface ShowTopToastOptions {
  message: string;
  tone?: ToastTone;
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
}

let seq = 0;
let current: TopToastItem | null = null;
let dismissTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

function clearDismissTimer() {
  if (dismissTimer !== null) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }
}

export const toastStore = {
  getState(): TopToastItem | null {
    return current;
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  show(options: ShowTopToastOptions): number {
    clearDismissTimer();
    const id = ++seq;
    const message = String(options.message || '').trim();
    if (!message) return id;
    current = {
      id,
      message,
      tone: options.tone ?? 'success',
      undoLabel: options.undoLabel,
      onUndo: options.onUndo
    };
    emit();

    const ms = options.durationMs ?? (options.onUndo ? 3600 : 2400);
    dismissTimer = setTimeout(() => {
      if (current?.id === id) {
        current = null;
        emit();
      }
      dismissTimer = null;
    }, ms);
    return id;
  },

  dismiss(id?: number): void {
    if (id !== undefined && current?.id !== id) return;
    clearDismissTimer();
    if (current !== null) {
      current = null;
      emit();
    }
  },

  triggerUndo(id: number): void {
    if (!current || current.id !== id) return;
    const action = current.onUndo;
    this.dismiss(id);
    if (action) action();
  }
};

export function useTopToast(): TopToastItem | null {
  return useSyncExternalStore(toastStore.subscribe, toastStore.getState, toastStore.getState);
}
