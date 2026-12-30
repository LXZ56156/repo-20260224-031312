import { describe, expect, it } from 'vitest';
import {
  getProfileInitials,
  normalizeProfileAvatar,
  normalizeUserProfile,
  validateUserProfile
} from './userProfile';

describe('userProfile core', () => {
  it('normalizes nickname, gender aliases, and valid cloud/https avatars', () => {
    const p = normalizeUserProfile({
      nickname: '  林子轩  ',
      gender: '男',
      avatar: 'cloud://env-id/avatars/u1.png',
      updatedAt: 1700000000000
    });
    expect(p.nickName).toBe('林子轩');
    expect(p.gender).toBe('male');
    expect(p.avatar).toBe('cloud://env-id/avatars/u1.png');
    expect(p.updatedAt).toBe(1700000000000);
  });

  it('rejects temporary local avatar paths just like saveUserProfile cloudfunction', () => {
    expect(normalizeProfileAvatar('wxfile://tmp_123.jpg')).toBe('');
    expect(normalizeProfileAvatar('http://tmp/abc.png')).toBe('');
    expect(normalizeProfileAvatar('blob:https://example.com/123')).toBe('');
    expect(normalizeProfileAvatar('https://cdn.example.com/avatar.webp')).toBe(
      'https://cdn.example.com/avatar.webp'
    );
  });

  it('validates required nickname, gender, and avatar URL safety', () => {
    expect(validateUserProfile({ nickName: '', gender: 'male' }).ok).toBe(false);
    expect(validateUserProfile({ nickName: '阿杰', gender: 'unknown' }).ok).toBe(false);
    expect(
      validateUserProfile({
        nickName: '阿杰',
        gender: 'male',
        avatar: 'wxfile://local.png'
      }).ok
    ).toBe(false);
    expect(
      validateUserProfile({
        nickName: '陈思琪',
        gender: 'female',
        avatar: ''
      })
    ).toEqual({ ok: true });
  });

  it('computes profile initials safely and strips zero-width characters', () => {
    expect(getProfileInitials('林子轩')).toBe('林');
    expect(getProfileInitials('alex')).toBe('A');
    expect(getProfileInitials('   ')).toBe('球');
    expect(getProfileInitials('\u200b\ufeff阿杰')).toBe('阿');
    expect(getProfileInitials('\u200b\u200d\ufeff')).toBe('球');
  });

  it('counts Unicode code points rather than UTF-16 code units in validateUserProfile', () => {
    const twentyEmojis = '🏸'.repeat(20);
    const twentyOneEmojis = '🏸'.repeat(21);
    expect(twentyEmojis.length).toBe(40);
    expect(validateUserProfile({ nickName: twentyEmojis, gender: 'male' })).toEqual({ ok: true });
    expect(validateUserProfile({ nickName: twentyOneEmojis, gender: 'male' }).ok).toBe(false);
  });
});
