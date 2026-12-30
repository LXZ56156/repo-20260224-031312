import { useSyncExternalStore } from 'react';
import {
  normalizeProfileAvatar,
  normalizeUserProfile,
  validateUserProfile,
  type ProfileGender,
  type UserProfile
} from '@/core/userProfile';

export interface StoredUserProfile extends UserProfile {
  pendingSync?: boolean;
  openid?: string;
}

const PROFILE_STORAGE_KEY = 'badminton_v7_user_profile_v1';
const LEGACY_PROFILE_KEY = 'userProfile';
const LEGACY_OPENID_KEY = 'openid';

const IS_H5_ENV = process.env.TARO_ENV === 'h5';

const DEFAULT_PROFILE: StoredUserProfile = IS_H5_ENV
  ? {
      nickName: '林子轩',
      gender: 'male',
      avatar: '',
      updatedAt: 0,
      pendingSync: false,
      openid: ''
    }
  : {
      nickName: '',
      gender: 'unknown',
      avatar: '',
      updatedAt: 0,
      pendingSync: false,
      openid: ''
    };

type StorageLike = {
  getItem?: (k: string) => string | null;
  setItem?: (k: string, v: string) => void;
};

type WxLike = {
  getStorageSync?: (k: string) => unknown;
  setStorageSync?: (k: string, v: unknown) => void;
};

function readRawKey(key: string): unknown {
  try {
    const g = globalThis as unknown as { localStorage?: StorageLike; wx?: WxLike };
    if (g.wx && typeof g.wx.getStorageSync === 'function') {
      return g.wx.getStorageSync(key);
    }
    if (g.localStorage && typeof g.localStorage.getItem === 'function') {
      return g.localStorage.getItem(key);
    }
  } catch {
    // ignore storage read errors
  }
  return null;
}

function readLegacyOpenId(): string {
  const raw = readRawKey(LEGACY_OPENID_KEY);
  if (typeof raw === 'string') return raw.trim();
  return '';
}

function readPersistedProfile(): StoredUserProfile {
  const legacyOpenId = readLegacyOpenId();
  try {
    const raw = readRawKey(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (parsed && typeof parsed === 'object') {
        const rec = parsed as Record<string, unknown>;
        const normalized = normalizeUserProfile(rec);
        const openid =
          typeof rec.openid === 'string' && rec.openid.trim()
            ? rec.openid.trim()
            : legacyOpenId;
        const pendingSync = Boolean(rec.pendingSync);
        if (normalized.nickName || openid) {
          return {
            ...normalized,
            pendingSync,
            openid
          };
        }
      }
    }

    // 兼容迁移旧版 userProfile 与 openid
    const legacyRaw = readRawKey(LEGACY_PROFILE_KEY);
    if (legacyRaw) {
      const parsed = typeof legacyRaw === 'string' ? JSON.parse(legacyRaw) : legacyRaw;
      if (parsed && typeof parsed === 'object') {
        const rec = parsed as Record<string, unknown>;
        const normalized = normalizeUserProfile({
          nickName: rec.nickName ?? rec.nickname ?? rec.name,
          gender: rec.gender,
          avatar: rec.avatar ?? rec.avatarUrl,
          updatedAt: rec.updatedAt
        });
        const openid =
          typeof rec.openid === 'string' && rec.openid.trim()
            ? rec.openid.trim()
            : legacyOpenId;
        if (normalized.nickName || openid) {
          const migrated: StoredUserProfile = {
            ...normalized,
            pendingSync: false,
            openid
          };
          writePersistedProfile(migrated);
          return migrated;
        }
      }
    }

    if (legacyOpenId) {
      return {
        ...DEFAULT_PROFILE,
        openid: legacyOpenId
      };
    }
    return DEFAULT_PROFILE;
  } catch {
    return legacyOpenId ? { ...DEFAULT_PROFILE, openid: legacyOpenId } : DEFAULT_PROFILE;
  }
}

let lastStorageError: string | null = null;

function writePersistedProfile(profile: StoredUserProfile): void {
  try {
    const g = globalThis as unknown as { localStorage?: StorageLike; wx?: WxLike };
    const serialized = JSON.stringify(profile);
    if (g.wx && typeof g.wx.setStorageSync === 'function') {
      g.wx.setStorageSync(PROFILE_STORAGE_KEY, serialized);
      lastStorageError = null;
    } else if (g.localStorage && typeof g.localStorage.setItem === 'function') {
      g.localStorage.setItem(PROFILE_STORAGE_KEY, serialized);
      lastStorageError = null;
    }
  } catch (err) {
    lastStorageError =
      err instanceof Error && err.message ? err.message : String(err || 'storage_write_failed');
  }
}

export function getLastStorageError(): string | null {
  return lastStorageError;
}

let state: StoredUserProfile = readPersistedProfile();
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

function applyLocalProfileUpdate(input: {
  nickName: string;
  gender: ProfileGender;
  avatar?: string;
}): { ok: boolean; error?: string; profile?: StoredUserProfile } {
  const effectiveAvatar = input.avatar === undefined ? state.avatar : input.avatar;
  const check = validateUserProfile({
    nickName: input.nickName,
    gender: input.gender,
    avatar: effectiveAvatar
  });
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  const normalized = normalizeUserProfile({
    nickName: input.nickName,
    gender: input.gender,
    avatar: effectiveAvatar,
    updatedAt: Date.now()
  });
  const next: StoredUserProfile = {
    ...normalized,
    pendingSync: true,
    openid: state.openid || ''
  };
  state = next;
  writePersistedProfile(next);
  emit();
  return { ok: true, profile: next };
}

export const profileStore = {
  getState(): StoredUserProfile {
    return state;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getLastStorageError(): string | null {
    return lastStorageError;
  },
  getOpenId(): string {
    return String(state.openid || '').trim();
  },
  setOpenId(openid: string): void {
    const clean = String(openid || '').trim();
    if (!clean || state.openid === clean) return;
    if (state.openid && state.openid !== clean) {
      state = {
        ...DEFAULT_PROFILE,
        openid: clean,
        pendingSync: false
      };
    } else {
      state = {
        ...state,
        openid: clean
      };
    }
    writePersistedProfile(state);
    emit();
  },
  saveLocalProfile(input: {
    nickName: string;
    gender: ProfileGender;
    avatar?: string;
  }): { ok: boolean; error?: string; profile?: StoredUserProfile } {
    return applyLocalProfileUpdate(input);
  },
  updateProfile(input: {
    nickName: string;
    gender: ProfileGender;
    avatar?: string;
  }): { ok: boolean; error?: string; profile?: StoredUserProfile } {
    return applyLocalProfileUpdate(input);
  },
  markCloudSynced(): void {
    if (!state.pendingSync) return;
    state = {
      ...state,
      pendingSync: false
    };
    writePersistedProfile(state);
    emit();
  },
  hydrateFromCloud(
    remote: { nickName?: string; gender?: string; avatar?: string; openid?: string } | null
  ): void {
    if (!remote) return;
    const remoteOpenId = typeof remote.openid === 'string' ? remote.openid.trim() : '';
    const remoteAvatar = normalizeProfileAvatar(remote.avatar);

    // 切换账号：远端 openid 与当前已绑定 openid 不同时，先重置为 DEFAULT_PROFILE 再合并远端数据
    if (state.openid && remoteOpenId && remoteOpenId !== state.openid) {
      const normalized = normalizeUserProfile({
        nickName: remote.nickName,
        gender: remote.gender,
        avatar: remote.avatar ?? '',
        updatedAt: Date.now()
      });
      state = normalized.nickName
        ? {
            ...normalized,
            pendingSync: false,
            openid: remoteOpenId
          }
        : {
            ...DEFAULT_PROFILE,
            avatar: remoteAvatar,
            pendingSync: false,
            openid: remoteOpenId
          };
      writePersistedProfile(state);
      emit();
      return;
    }

    const mergedOpenId = remoteOpenId || state.openid || '';

    if (state.pendingSync) {
      // 本地存在未同步修改，不覆盖；仅在本地缺昵称或本地缺头像且云端有头像时安全补齐
      let changed = false;
      const patched: StoredUserProfile = { ...state, openid: mergedOpenId };
      if (mergedOpenId !== (state.openid || '')) {
        changed = true;
      }
      if (!state.nickName && remote.nickName) {
        const normalized = normalizeUserProfile({
          nickName: remote.nickName,
          gender: remote.gender,
          avatar: remoteAvatar || state.avatar,
          updatedAt: Date.now()
        });
        if (normalized.nickName) {
          patched.nickName = normalized.nickName;
          patched.gender = normalized.gender;
          patched.avatar = normalized.avatar;
          patched.updatedAt = normalized.updatedAt;
          patched.pendingSync = false;
          changed = true;
        }
      } else if (!state.avatar && remoteAvatar) {
        patched.avatar = remoteAvatar;
        changed = true;
      }
      if (changed) {
        state = patched;
        writePersistedProfile(state);
        emit();
      }
      return;
    }

    if (!remote.nickName) {
      if (mergedOpenId !== (state.openid || '')) {
        state = { ...state, openid: mergedOpenId };
        writePersistedProfile(state);
        emit();
      }
      return;
    }

    const nextNormalized = normalizeUserProfile({
      nickName: remote.nickName,
      gender: remote.gender,
      avatar: remote.avatar === undefined ? state.avatar : remote.avatar,
      updatedAt: Date.now()
    });
    if (!nextNormalized.nickName) return;
    state = {
      ...nextNormalized,
      pendingSync: false,
      openid: mergedOpenId
    };
    writePersistedProfile(state);
    emit();
  }
};

export function useUserProfile(): StoredUserProfile {
  return useSyncExternalStore(
    profileStore.subscribe,
    profileStore.getState,
    profileStore.getState
  );
}
