export type ProfileGender = 'male' | 'female' | 'unknown';

export interface UserProfile {
  nickName: string;
  gender: ProfileGender;
  avatar: string;
  updatedAt: number;
}

export interface ProfileValidationResult {
  ok: boolean;
  error?: string;
}

const MAX_NICKNAME_LEN = 20;

export function normalizeProfileGender(raw: unknown): ProfileGender {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'male' || v === 'm' || v === '男') return 'male';
  if (v === 'female' || v === 'f' || v === '女') return 'female';
  return 'unknown';
}

export function normalizeProfileAvatar(raw: unknown): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (/^(?:wxfile:\/\/|file:\/\/|blob:|https?:\/\/tmp(?:\/|$)|\/?tmp\/)/i.test(value)) {
    return '';
  }
  if (value.startsWith('cloud://') || /^https?:\/\//i.test(value)) {
    return value;
  }
  return '';
}

export function normalizeUserProfile(input: {
  nickName?: unknown;
  nickname?: unknown;
  gender?: unknown;
  avatar?: unknown;
  updatedAt?: unknown;
}): UserProfile {
  const rawName = Array.from(
    String(input.nickName ?? input.nickname ?? '').replace(/[\u200b-\u200f\ufeff]/g, '').trim()
  )
    .slice(0, MAX_NICKNAME_LEN)
    .join('');
  const gender = normalizeProfileGender(input.gender);
  const avatar = normalizeProfileAvatar(input.avatar);
  const updatedAt = typeof input.updatedAt === 'number' && Number.isFinite(input.updatedAt)
    ? input.updatedAt
    : Date.now();
  return {
    nickName: rawName,
    gender,
    avatar,
    updatedAt
  };
}

export function validateUserProfile(input: {
  nickName?: unknown;
  gender?: unknown;
  avatar?: unknown;
}): ProfileValidationResult {
  const nickName = String(input.nickName || '').replace(/[\u200b-\u200f\ufeff]/g, '').trim();
  if (!nickName) {
    return { ok: false, error: '请输入球友昵称' };
  }
  if (Array.from(nickName).length > MAX_NICKNAME_LEN) {
    return { ok: false, error: `昵称最多 ${MAX_NICKNAME_LEN} 个字` };
  }
  const gender = normalizeProfileGender(input.gender);
  if (gender === 'unknown') {
    return { ok: false, error: '请选择性别（用于混双均衡排阵）' };
  }
  const rawAvatar = String(input.avatar || '').trim();
  if (rawAvatar && !normalizeProfileAvatar(rawAvatar)) {
    return { ok: false, error: '头像地址无效，请使用云端或 HTTPS 链接' };
  }
  return { ok: true };
}

export function getProfileInitials(nickName: string): string {
  const clean = String(nickName || '').replace(/[\u200b-\u200f\ufeff]/g, '').trim();
  if (!clean) return '球';
  return (Array.from(clean)[0] || '球').toUpperCase();
}
