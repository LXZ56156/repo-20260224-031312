import { describe, expect, it } from 'vitest';
import { getLastStorageError, profileStore } from './profileStore';

describe('profileStore', () => {
  it('saves valid local profile and rejects invalid inputs', () => {
    const badName = profileStore.saveLocalProfile({ nickName: '   ', gender: 'male' });
    expect(badName.ok).toBe(false);

    const badGender = profileStore.saveLocalProfile({ nickName: '阿杰', gender: 'unknown' });
    expect(badGender.ok).toBe(false);

    const saved = profileStore.saveLocalProfile({
      nickName: '  陈思琪 ',
      gender: 'female',
      avatar: 'https://cdn.example.com/u2.png'
    });
    expect(saved.ok).toBe(true);
    expect(profileStore.getState()).toMatchObject({
      nickName: '陈思琪',
      gender: 'female',
      avatar: 'https://cdn.example.com/u2.png'
    });
  });

  it('preserves existing avatar when undefined is passed and supports setOpenId/getOpenId', () => {
    profileStore.saveLocalProfile({
      nickName: '陈思琪',
      gender: 'female',
      avatar: 'https://cdn.example.com/keep.png'
    });
    profileStore.updateProfile({
      nickName: '陈思琪改名',
      gender: 'female'
    });
    expect(profileStore.getState().avatar).toBe('https://cdn.example.com/keep.png');

    profileStore.setOpenId('  openid_user_001  ');
    expect(profileStore.getOpenId()).toBe('openid_user_001');
    profileStore.setOpenId('   ');
    expect(profileStore.getOpenId()).toBe('openid_user_001');
  });

  it('protects unsynced local edits via pendingSync until markCloudSynced is called', () => {
    profileStore.saveLocalProfile({
      nickName: '本地新昵称',
      gender: 'male',
      avatar: 'https://cdn.example.com/local.png'
    });
    expect(profileStore.getState().pendingSync).toBe(true);

    // pendingSync=true 时，云端水合不得覆盖本地未同步修改
    profileStore.hydrateFromCloud({
      nickName: '旧云端昵称',
      gender: 'female',
      avatar: 'cloud://env/avatars/old.png'
    });
    expect(profileStore.getState()).toMatchObject({
      nickName: '本地新昵称',
      gender: 'male',
      avatar: 'https://cdn.example.com/local.png',
      pendingSync: true
    });

    // 标记已同步后，云端水合正常生效；忽略 null 且 avatar=undefined 不清空现有头像
    profileStore.markCloudSynced();
    expect(profileStore.getState().pendingSync).toBe(false);

    profileStore.hydrateFromCloud(null);
    expect(profileStore.getState().nickName).toBe('本地新昵称');

    profileStore.hydrateFromCloud({
      nickName: '林子轩',
      gender: 'male'
    });
    expect(profileStore.getState()).toMatchObject({
      nickName: '林子轩',
      gender: 'male',
      avatar: 'https://cdn.example.com/local.png',
      pendingSync: false
    });

    profileStore.hydrateFromCloud({
      nickName: '林子轩',
      gender: 'male',
      avatar: 'cloud://env/avatars/u1.png'
    });
    expect(profileStore.getState()).toMatchObject({
      nickName: '林子轩',
      gender: 'male',
      avatar: 'cloud://env/avatars/u1.png'
    });
  });

  it('resets old account state when hydrateFromCloud detects a different openid', () => {
    profileStore.setOpenId('openid_user_A');
    profileStore.saveLocalProfile({
      nickName: '旧号昵称',
      gender: 'male',
      avatar: 'https://cdn.example.com/old_a.png'
    });
    expect(profileStore.getState().pendingSync).toBe(true);

    // 切换到新账号 openid_user_B：必须重置旧昵称/旧头像/pendingSync，不串号
    profileStore.hydrateFromCloud({
      openid: 'openid_user_B',
      nickName: '新号球友',
      gender: 'female'
    });
    expect(profileStore.getState()).toMatchObject({
      openid: 'openid_user_B',
      nickName: '新号球友',
      gender: 'female',
      avatar: '',
      pendingSync: false
    });

    // 切换到空资料新号 openid_user_C：清空旧号昵称与头像
    profileStore.hydrateFromCloud({
      openid: 'openid_user_C'
    });
    expect(profileStore.getState().openid).toBe('openid_user_C');
    expect(profileStore.getState().nickName).not.toBe('新号球友');
    expect(profileStore.getState().avatar).toBe('');
    expect(profileStore.getState().pendingSync).toBe(false);
  });

  it('records lastStorageError when storage quota throws and clears on recovery', () => {
    const g = globalThis as unknown as {
      localStorage?: { getItem?: (k: string) => string | null; setItem?: (k: string, v: string) => void };
    };
    const prevStorage = g.localStorage;
    try {
      g.localStorage = {
        getItem: () => null,
        setItem: () => {
          throw new Error('QuotaExceededError');
        }
      };
      profileStore.saveLocalProfile({ nickName: '配额测试', gender: 'male' });
      expect(getLastStorageError()).toContain('QuotaExceededError');
      expect(profileStore.getLastStorageError()).toContain('QuotaExceededError');

      g.localStorage = {
        getItem: () => null,
        setItem: () => {
          // success
        }
      };
      profileStore.saveLocalProfile({ nickName: '配额恢复', gender: 'male' });
      expect(getLastStorageError()).toBeNull();
    } finally {
      g.localStorage = prevStorage;
    }
  });
});
