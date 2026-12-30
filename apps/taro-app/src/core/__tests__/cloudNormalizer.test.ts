import { describe, expect, it } from 'vitest';
import {
  computeProgressPercent,
  formatRelativeTimeLabel,
  normalizeCloudDocToActiveState,
  normalizeCloudDocToCompletedSnapshot,
  normalizeCloudPlayers,
  normalizeCloudRoundsToMatches,
  normalizeMode,
  normalizeTournamentSummary,
  parseTimestampMs
} from '../cloudNormalizer';

describe('cloudNormalizer (production CloudBase contract resilience)', () => {
  it('normalizes raw getMyTournaments item without DB doc and never produces NaN or empty labels', () => {
    const now = Date.parse('2026-12-21T10:15:00+08:00');
    // Exact production payload from cloudfunctions/getMyTournaments/index.js
    const rawFromCloud = {
      id: 'tour_real_001',
      name: '多人转',
      mode: 'multi_rotate',
      status: 'running',
      updatedAt: '2026-12-21T10:13:00+08:00',
      roles: ['creator'],
      completedMatches: 4,
      totalMatches: 10
    };

    const summary = normalizeTournamentSummary(rawFromCloud, null, now);
    expect(summary.id).toBe('tour_real_001');
    expect(summary.mode).toBe('multi_rotate');
    expect(summary.modeLabel).toBe('多人轮转');
    expect(summary.status).toBe('running');
    expect(summary.finishedMatches).toBe(4);
    expect(summary.totalMatches).toBe(10);
    expect(summary.playerCount).toBe(0);
    expect(summary.courtCount).toBe(0);
    expect(summary.updatedAtLabel).toBe('刚刚更新');
    expect(computeProgressPercent(summary.finishedMatches, summary.totalMatches)).toBe(40);
  });

  it('merges raw getMyTournaments item with hydrated CloudBase tournaments document', () => {
    const now = Date.parse('2026-12-21T10:15:00+08:00');
    const rawItem = {
      id: 'tour_real_002',
      name: '8人转',
      mode: 'multi_rotate',
      status: 'running',
      updatedAt: '2026-12-21T09:50:00+08:00',
      completedMatches: 2,
      totalMatches: 10
    };
    const fullDoc = {
      _id: 'tour_real_002',
      name: '8人转',
      mode: 'multi_rotate',
      status: 'running',
      courts: 2,
      rules: { pointsPerGame: 15 },
      players: [
        { id: 'u1', name: '阿明', gender: 'male' },
        { id: 'u2', name: '小美', gender: 'female' },
        { id: 'u3', name: '老张', gender: 'male' },
        { id: 'u4', name: '小红', gender: 'female' },
        { id: 'u5', name: '大伟', gender: 'male' },
        { id: 'u6', name: '琳琳', gender: 'female' },
        { id: 'u7', name: '阿强', gender: 'male' },
        { id: 'u8', name: '思思', gender: 'female' }
      ],
      rounds: [
        {
          roundIndex: 0,
          matches: [
            {
              matchIndex: 0,
              court: 1,
              teamA: ['u1', 'u2'],
              teamB: ['u3', 'u4'],
              score: { teamA: 15, teamB: 11 },
              status: 'finished'
            },
            {
              matchIndex: 1,
              court: 2,
              teamA: ['u5', 'u6'],
              teamB: ['u7', 'u8'],
              score: { teamA: 0, teamB: 0 },
              status: 'pending'
            }
          ]
        }
      ],
      updatedAt: '2026-12-21T09:50:00+08:00'
    };

    const summary = normalizeTournamentSummary(rawItem, fullDoc, now);
    expect(summary.playerCount).toBe(8);
    expect(summary.courtCount).toBe(2);
    expect(summary.finishedMatches).toBe(1);
    expect(summary.totalMatches).toBe(2);
    expect(summary.updatedAtLabel).toBe('25 分钟前');
    expect(summary.players).toHaveLength(8);

    const active = normalizeCloudDocToActiveState(fullDoc);
    expect(active.cloudId).toBe('tour_real_002');
    expect(active.pointsPerGame).toBe(15);
    expect(active.courtCount).toBe(2);
    expect(active.matches).toHaveLength(2);
    expect(active.matches[0].cloudRoundIndex).toBe(0);
    expect(active.matches[0].cloudMatchIndex).toBe(0);
    expect(active.matches[0].teamA[0].name).toBe('阿明');
    expect(active.matches[0].teamB[1].name).toBe('小红');
    expect(active.matches[0].scoreA).toBe(15);
    expect(active.matches[0].scoreB).toBe(11);
    expect(active.matches[0].status).toBe('finished');
    expect(active.matches[1].cloudMatchIndex).toBe(1);
  });

  it('guards computeProgressPercent against undefined, NaN, and division by zero', () => {
    expect(computeProgressPercent(undefined, 10)).toBe(0);
    expect(computeProgressPercent(NaN, 10)).toBe(0);
    expect(computeProgressPercent(5, 0)).toBe(0);
    expect(computeProgressPercent(15, 10)).toBe(100);
    expect(computeProgressPercent(3, 10)).toBe(30);
  });

  it('handles singles_rr and string-only players safely without crashing', () => {
    const modeInfo = normalizeMode('singles_rr');
    expect(modeInfo.modeLabel).toBe('单打循环');
    expect(modeInfo.isSingles).toBe(true);

    const players = normalizeCloudPlayers(['openid_aaa', 'openid_bbb']);
    expect(players).toHaveLength(2);
    expect(players[0].name).toBe('球友1');

    const matches = normalizeCloudRoundsToMatches(
      [
        {
          roundIndex: 1,
          matches: [
            {
              matchIndex: 2,
              court: 1,
              teamA: ['openid_aaa'],
              teamB: ['openid_bbb'],
              scoreA: 21,
              scoreB: 18,
              status: 'finished'
            }
          ]
        }
      ],
      players,
      'finished'
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].cloudRoundIndex).toBe(1);
    expect(matches[0].cloudMatchIndex).toBe(2);
    expect(matches[0].teamA[0].name).toBe('球友1');
    expect(matches[0].teamA[1].name).toBe('');
    expect(matches[0].scoreA).toBe(21);
  });

  it('builds CompletedTournamentSnapshot from finished CloudBase document and formats timestamps', () => {
    const now = Date.parse('2026-12-21T10:15:00+08:00');
    const finishedDoc = {
      _id: 'tour_done_01',
      name: '周日完赛8人转',
      mode: 'fixed_pair_rr',
      status: 'finished',
      courts: 2,
      rules: { pointsPerGame: 21 },
      updatedAt: '2026-12-20T20:30:00+08:00',
      players: [
        { id: 'p1', name: '甲', gender: 'male' },
        { id: 'p2', name: '乙', gender: 'female' },
        { id: 'p3', name: '丙', gender: 'male' },
        { id: 'p4', name: '丁', gender: 'female' }
      ],
      rounds: [
        {
          roundIndex: 0,
          matches: [
            {
              matchIndex: 0,
              court: 1,
              teamA: ['p1', 'p2'],
              teamB: ['p3', 'p4'],
              score: { a: 21, b: 17 },
              status: 'finished'
            }
          ]
        }
      ]
    };

    const snap = normalizeCloudDocToCompletedSnapshot(finishedDoc, now);
    expect(snap).not.toBeNull();
    expect(snap!.id).toBe('tour_done_01');
    expect(snap!.modeLabel).toBe('固搭循环');
    expect(snap!.updatedAtLabel).toBe('12-20 已完赛');
    expect(snap!.matches[0].scoreA).toBe(21);
    expect(snap!.matches[0].scoreB).toBe(17);

    expect(formatRelativeTimeLabel(Date.parse('2026-12-20T20:30:00+08:00'), 'running', now)).toBe(
      '昨天 20:30'
    );
  });

  it('supports legacy score formats (empty string scoreA fallback, scores array, teamAScore1) and seconds timestamps', () => {
    const players = normalizeCloudPlayers([
      { id: 'p1', name: '甲', gender: 'male' },
      { id: 'p2', name: '乙', gender: 'female' },
      { id: 'p3', name: '丙', gender: 'male' },
      { id: 'p4', name: '丁', gender: 'female' }
    ]);

    const matches = normalizeCloudRoundsToMatches(
      [
        {
          roundIndex: 0,
          matches: [
            {
              matchIndex: 0,
              court: 1,
              teamA: ['p1', 'p2'],
              teamB: ['p3', 'p4'],
              scoreA: '',
              scoreB: '',
              score: { teamA: 21, teamB: 16 },
              status: 'finished'
            },
            {
              matchIndex: 1,
              court: 2,
              teamA: ['p1', 'p3'],
              teamB: ['p2', 'p4'],
              scores: [21, 18],
              status: 'finished'
            },
            {
              matchIndex: 2,
              court: 3,
              teamA: ['p1', 'p4'],
              teamB: ['p2', 'p3'],
              teamAScore1: 15,
              teamBScore1: 12,
              status: 'finished'
            }
          ]
        }
      ],
      players,
      'running'
    );

    expect(matches[0].scoreA).toBe(21);
    expect(matches[0].scoreB).toBe(16);
    expect(matches[1].scoreA).toBe(21);
    expect(matches[1].scoreB).toBe(18);
    expect(matches[2].scoreA).toBe(15);
    expect(matches[2].scoreB).toBe(12);

    expect(parseTimestampMs({ seconds: 1734740000 })).toBe(1734740000 * 1000);
    expect(parseTimestampMs({ _seconds: 1734740123 })).toBe(1734740123 * 1000);
  });

  it('reconstructs players from rounds when doc.players is missing', () => {
    const doc = {
      _id: 'tour_no_players_01',
      name: '历史无players字段球局',
      mode: 'multi_rotate',
      status: 'running',
      rounds: [
        {
          roundIndex: 0,
          matches: [
            {
              matchIndex: 0,
              court: 1,
              teamA: [
                { id: 'u1', name: '阿明', gender: 'male' },
                { id: 'u2', name: '小美', gender: 'female' }
              ],
              teamB: [
                { id: 'u3', name: '老张', gender: 'male' },
                { id: 'u4', name: '小红', gender: 'female' }
              ],
              scoreA: 21,
              scoreB: 19,
              status: 'finished'
            }
          ]
        }
      ]
    };

    const active = normalizeCloudDocToActiveState(doc);
    expect(active.players).toHaveLength(4);
    expect(active.players.map((p) => p.name)).toEqual(['阿明', '小美', '老张', '小红']);

    const summary = normalizeTournamentSummary({ id: 'tour_no_players_01' }, doc);
    expect(summary.playerCount).toBe(4);
    expect(summary.players).toHaveLength(4);
  });

  it('passes through creatorId, coManagers, version, isSingles, and player avatar', () => {
    const doc = {
      _id: 'tour_meta_01',
      name: '单打巡回赛',
      mode: 'singles_round_robin',
      status: 'running',
      courts: 2,
      creatorId: 'openid_creator',
      coManagers: ['openid_co_1', '  openid_co_2  ', ''],
      version: 7,
      updatedAt: { _seconds: 1734740500 },
      players: [
        { id: 'p1', name: '林丹', gender: 'male', avatar: 'cloud://env/a1.png' },
        { id: 'p2', name: '李宗伟', gender: 'male', avatarUrl: 'https://cdn.example.com/a2.png' }
      ],
      rounds: []
    };

    const active = normalizeCloudDocToActiveState(doc);
    expect(active.creatorId).toBe('openid_creator');
    expect(active.coManagers).toEqual(['openid_co_1', 'openid_co_2']);
    expect(active.version).toBe(7);
    expect(active.isSingles).toBe(true);
    expect(active.updatedAt).toBe(1734740500 * 1000);
    expect(active.players[0].avatar).toBe('cloud://env/a1.png');
    expect(active.players[1].avatar).toBe('https://cdn.example.com/a2.png');
  });

  it('assigns non-colliding stable IDs for legacy missing-ID round players across teams and rounds', () => {
    const legacyDoc = {
      _id: 'tour_legacy_noid',
      name: '   ',
      mode: 'multi_rotate',
      status: 'finished',
      updatedAtTs: 1734740800000,
      rounds: [
        {
          roundIndex: 0,
          matches: [
            {
              matchIndex: 0,
              court: 1,
              teamA: [{ name: '阿明', gender: 'male' }, { name: '小美', gender: 'female' }],
              teamB: [{ name: '老张', gender: 'male' }, { name: '小红', gender: 'female' }],
              scoreA: 21,
              scoreB: 15
            }
          ]
        },
        {
          roundIndex: 1,
          matches: [
            {
              matchIndex: 0,
              court: 1,
              teamA: [{ name: '阿明', gender: 'male' }, { name: '老张', gender: 'male' }],
              teamB: [{ name: '小美', gender: 'female' }, { name: '小红', gender: 'female' }],
              scoreA: 21,
              scoreB: 18
            }
          ]
        }
      ]
    };

    const active = normalizeCloudDocToActiveState(legacyDoc);
    expect(active.name).toBe('多人轮转');
    expect(active.updatedAt).toBe(1734740800000);
    expect(active.players).toHaveLength(4);
    const playerIds = new Set(active.players.map((p) => p.id));
    expect(playerIds.size).toBe(4);

    // teamA and teamB in match 0 must have 4 distinct IDs matching active.players
    const m0Ids = [...active.matches[0].teamA, ...active.matches[0].teamB].map((p) => p.id);
    expect(new Set(m0Ids).size).toBe(4);
    for (const id of m0Ids) expect(playerIds.has(id)).toBe(true);

    // Same player name across rounds gets identical stable ID
    expect(active.matches[0].teamA[0].id).toBe(active.matches[1].teamA[0].id);

    // Nameless objects without IDs in teamA/teamB still do not collide
    const namelessMatches = normalizeCloudRoundsToMatches(
      [
        {
          roundIndex: 0,
          matches: [
            { matchIndex: 0, teamA: [{}, {}], teamB: [{}, {}], scoreA: 0, scoreB: 0 }
          ]
        }
      ],
      [],
      'running'
    );
    const namelessIds = [...namelessMatches[0].teamA, ...namelessMatches[0].teamB].map((p) => p.id);
    expect(new Set(namelessIds).size).toBe(4);
  });

  it('respects 0-based and 1-based cloudRoundIndex including sparse indices', () => {
    const players = normalizeCloudPlayers(['p1', 'p2', 'p3', 'p4']);
    const zeroBasedSparse = normalizeCloudRoundsToMatches(
      [
        { roundIndex: 0, matches: [{ matchIndex: 0, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'] }] },
        { roundIndex: 2, matches: [{ matchIndex: 0, teamA: ['p1', 'p3'], teamB: ['p2', 'p4'] }] }
      ],
      players
    );
    expect(zeroBasedSparse.map((m) => m.round)).toEqual([1, 3]);

    const oneBasedSparse = normalizeCloudRoundsToMatches(
      [
        { roundIndex: 2, matches: [{ matchIndex: 0, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'] }] },
        { roundIndex: 4, matches: [{ matchIndex: 0, teamA: ['p1', 'p3'], teamB: ['p2', 'p4'] }] }
      ],
      players
    );
    expect(oneBasedSparse.map((m) => m.round)).toEqual([2, 4]);
  });

  it('does not misclassify scored matches without status as finished unless tournamentStatus is finished', () => {
    const players = normalizeCloudPlayers(['p1', 'p2', 'p3', 'p4']);
    const rounds = [
      {
        roundIndex: 0,
        matches: [
          { matchIndex: 0, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'], scoreA: 12, scoreB: 8 }
        ]
      }
    ];
    const runningMatches = normalizeCloudRoundsToMatches(rounds, players, 'running');
    expect(runningMatches[0].status).toBe('playing');

    const finishedMatches = normalizeCloudRoundsToMatches(rounds, players, 'finished');
    expect(finishedMatches[0].status).toBe('finished');
  });

  it('supports updatedAtTs and trims whitespace-only strings in summaries and snapshots', () => {
    const now = 1734741000000;
    const summary = normalizeTournamentSummary(
      { id: '   ', _id: 't_ws_1', name: '   ', updatedAtTs: 1734740900000 },
      { name: '   ', mode: 'squad_doubles', status: 'finished', updatedAtTs: 1734740900000 },
      now
    );
    expect(summary.id).toBe('t_ws_1');
    expect(summary.name).toBe('小队双打');
    expect(summary.updatedAtMs).toBe(1734740900000);

    const snap = normalizeCloudDocToCompletedSnapshot(
      { _id: 't_ws_1', name: '   ', mode: 'squad_doubles', status: 'finished', updatedAtTs: 1734740900000 },
      now
    );
    expect(snap).not.toBeNull();
    expect(snap!.name).toBe('小队双打');
    expect(snap!.finishedAt).toBe(1734740900000);
  });
});
