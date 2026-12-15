import { describe, expect, it } from 'vitest';
import { profileStore } from './profileStore';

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

  it('hydrates from cloud profile while ignoring empty/null payloads', () => {
    const before = profileStore.getState();
    profileStore.hydrateFromCloud(null);
    expect(profileStore.getState().nickName).toBe(before.nickName);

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
});
