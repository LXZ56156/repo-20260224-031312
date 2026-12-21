import { useSyncExternalStore } from 'react';
import {
  normalizeUserProfile,
  validateUserProfile,
  type ProfileGender,
  type UserProfile
} from '@/core/userProfile';

const PROFILE_STORAGE_KEY = 'badminton_v7_user_profile_v1';

const IS_H5_ENV = process.env.TARO_ENV === 'h5';

const DEFAULT_PROFILE: UserProfile = IS_H5_ENV
  ? {
      nickName: '林子轩',
      gender: 'male',
      avatar: '',
      updatedAt: 0
    }
  : {
      nickName: '',
      gender: 'unknown',
      avatar: '',
      updatedAt: 0
    };

type StorageLike = {
  getItem?: (k: string) => string | null;
  setItem?: (k: string, v: string) => void;
};

type WxLike = {
  getStorageSync?: (k: string) => unknown;
  setStorageSync?: (k: string, v: unknown) => void;
};

function readPersistedProfile(): UserProfile {
  try {
    const g = globalThis as unknown as { localStorage?: StorageLike; wx?: WxLike };
    let raw: unknown = null;
    if (g.wx && typeof g.wx.getStorageSync === 'function') {
      raw = g.wx.getStorageSync(PROFILE_STORAGE_KEY);
    } else if (g.localStorage && typeof g.localStorage.getItem === 'function') {
      raw = g.localStorage.getItem(PROFILE_STORAGE_KEY);
    }
    if (!raw) return DEFAULT_PROFILE;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PROFILE;
    const normalized = normalizeUserProfile(parsed as Record<string, unknown>);
    return normalized.nickName ? normalized : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

function writePersistedProfile(profile: UserProfile): void {
  try {
    const g = globalThis as unknown as { localStorage?: StorageLike; wx?: WxLike };
    const serialized = JSON.stringify(profile);
    if (g.wx && typeof g.wx.setStorageSync === 'function') {
      g.wx.setStorageSync(PROFILE_STORAGE_KEY, serialized);
    } else if (g.localStorage && typeof g.localStorage.setItem === 'function') {
      g.localStorage.setItem(PROFILE_STORAGE_KEY, serialized);
    }
  } catch {
    // ignore storage quota errors
  }
}

let state: UserProfile = readPersistedProfile();
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

export const profileStore = {
  getState(): UserProfile {
    return state;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  saveLocalProfile(input: {
    nickName: string;
    gender: ProfileGender;
    avatar?: string;
  }): { ok: boolean; error?: string; profile?: UserProfile } {
    const check = validateUserProfile(input);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
    const next = normalizeUserProfile({
      nickName: input.nickName,
      gender: input.gender,
      avatar: input.avatar ?? state.avatar,
      updatedAt: Date.now()
    });
    state = next;
    writePersistedProfile(next);
    emit();
    return { ok: true, profile: next };
  },
  hydrateFromCloud(remote: { nickName?: string; gender?: string; avatar?: string } | null): void {
    if (!remote || !remote.nickName) return;
    const next = normalizeUserProfile({
      nickName: remote.nickName,
      gender: remote.gender,
      avatar: remote.avatar,
      updatedAt: Date.now()
    });
    if (!next.nickName) return;
    state = next;
    writePersistedProfile(next);
    emit();
  }
};

export function useUserProfile(): UserProfile {
  return useSyncExternalStore(
    profileStore.subscribe,
    profileStore.getState,
    profileStore.getState
  );
}
