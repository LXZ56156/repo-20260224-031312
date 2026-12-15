import { describe, expect, it } from 'vitest';
import { buildInviteMessage, parseInviteCode } from './shareInvite';

describe('shareInvite core', () => {
  it('builds a shareable WeChat group invite message containing a parseable token', () => {
    const msg = buildInviteMessage({
      tournamentId: 'mock_sat_01',
      name: '周六晚佛山羽协双打局',
      modeLabel: '多人轮转',
      pointsPerGame: 21,
      playerCount: 8,
      courtCount: 2
    });
    expect(msg).toContain('【羽球局:#mock_sat_01】');
    expect(msg).toContain('周六晚佛山羽协双打局');
    expect(parseInviteCode(msg)).toEqual({ ok: true, tournamentId: 'mock_sat_01' });
  });

  it('parses bare tournament IDs and hash-prefixed codes', () => {
    expect(parseInviteCode('  t_abc123  ')).toEqual({ ok: true, tournamentId: 't_abc123' });
    expect(parseInviteCode('快进房间 #room_888 一起打')).toEqual({
      ok: true,
      tournamentId: 'room_888'
    });
  });

  it('rejects empty or invalid Chinese-only strings', () => {
    expect(parseInviteCode('   ').ok).toBe(false);
    expect(parseInviteCode('今晚八点不见不散').ok).toBe(false);
  });

  it('rejects overlong tokens exceeding WeChat scene 32-char limit', () => {
    const tooLong = 'a'.repeat(40);
    expect(parseInviteCode(tooLong).ok).toBe(false);
  });
});
