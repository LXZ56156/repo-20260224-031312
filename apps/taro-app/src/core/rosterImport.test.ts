import { describe, it, expect } from 'vitest';
import {
  parseRosterText,
  cycleGender,
  summarizeGender,
  SAMPLE_WECHAT_RELAY
} from './rosterImport';

describe('v7 rosterImport (gender-aware WeChat relay parser)', () => {
  it('解析微信接龙中的多种性别标记并自动忽略接龙标题行', () => {
    const parsed = parseRosterText(SAMPLE_WECHAT_RELAY);
    expect(parsed.length).toBe(8);
    expect(parsed[0]).toMatchObject({ name: '林子轩', gender: 'male', duplicate: false });
    expect(parsed[1]).toMatchObject({ name: '陈思琪', gender: 'female', duplicate: false });
    expect(parsed[2]).toMatchObject({ name: '阿杰', gender: 'male', duplicate: false });
    expect(parsed[3]).toMatchObject({ name: '小周', gender: 'female', duplicate: false });
    expect(parsed[4]).toMatchObject({ name: '老王', gender: 'male', duplicate: false });
    expect(parsed[5]).toMatchObject({ name: '晓敏', gender: 'female', duplicate: false });
    expect(parsed[6]).toMatchObject({ name: '大飞', gender: 'unknown', duplicate: false });
    expect(parsed[7]).toMatchObject({ name: '佳佳', gender: 'female', duplicate: false });

    expect(summarizeGender(parsed)).toEqual({
      total: 8,
      male: 3,
      female: 4,
      unknown: 1
    });
  });

  it('支持逗号分隔名单并标记已存在球友为 duplicate', () => {
    const parsed = parseRosterText('张三 男，李四(女)，王五，张三 男', ['李四']);
    expect(parsed.map((p) => [p.name, p.gender, p.duplicate])).toEqual([
      ['张三', 'male', false],
      ['李四', 'female', true],
      ['王五', 'unknown', false],
      ['张三', 'male', true]
    ]);
  });

  it('cycleGender 按 male -> female -> unknown -> male 循环切换', () => {
    expect(cycleGender('male')).toBe('female');
    expect(cycleGender('female')).toBe('unknown');
    expect(cycleGender('unknown')).toBe('male');
  });
});
