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

  it('整行跳过请假/鸽了/取消与手机号/日期时间/纯数字/群公告行，保留括号内逗号与 Emoji ID 安全', () => {
    const messy = [
      '时间：周六晚 19:00-21:00',
      '地点：佛山羽协球馆',
      '场地：3号、4号场',
      '费用：40元/人',
      '13812345678',
      '2026-12-30',
      '19:00-21:00',
      '12345',
      '1. 张三（男，晚到）',
      '2. 李四 请假',
      '3. 王五 鸽了',
      '4. 赵六 取消',
      '5. 小明 鸽',
      '6. 林\u200b子轩 男',
      '7. 林子轩',
      '8. 🏸🔥飞侠小队冲冲冲'
    ].join('\n');

    const parsed = parseRosterText(messy);
    expect(parsed.map((p) => p.name)).toEqual([
      '张三（晚到）',
      '林子轩',
      '林子轩',
      '🏸🔥飞侠小队冲冲冲'
    ]);
    expect(parsed[0].gender).toBe('male');
    // Zero-width cleaned before deduplication
    expect(parsed[1].duplicate).toBe(false);
    expect(parsed[2].duplicate).toBe(true);
    // Emoji slug uses code points (Array.from) without splitting surrogate pairs
    const emojiId = parsed[3].id;
    expect(emojiId).toContain('🏸🔥飞侠小队');
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(emojiId)).toBe(false);
  });
});
