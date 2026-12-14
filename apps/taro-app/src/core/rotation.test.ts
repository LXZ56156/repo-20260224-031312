import { describe, it, expect } from 'vitest';
import { generateDoublesSchedule, computeStandings, type RosterPlayer } from './rotation';

const EIGHT_PLAYERS: RosterPlayer[] = [
  { id: 'p1', name: '林子轩', gender: 'male' },
  { id: 'p2', name: '陈思琪', gender: 'female' },
  { id: 'p3', name: '阿杰', gender: 'male' },
  { id: 'p4', name: '小周', gender: 'female' },
  { id: 'p5', name: '老王', gender: 'male' },
  { id: 'p6', name: '晓敏', gender: 'female' },
  { id: 'p7', name: '大飞', gender: 'male' },
  { id: 'p8', name: '佳佳', gender: 'female' }
];

describe('v7 rotation scheduler & standings', () => {
  it('8人2场地3轮生成6场无重复同场球友且上场次数严格均衡', () => {
    const matches = generateDoublesSchedule(EIGHT_PLAYERS, 2, 3);
    expect(matches.length).toBe(6);

    const counts = new Map<string, number>();
    for (const m of matches) {
      const ids = [...m.teamA, ...m.teamB].map((p) => p.id);
      expect(new Set(ids).size).toBe(4);
      ids.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
    }

    for (const p of EIGHT_PLAYERS) {
      expect(counts.get(p.id)).toBe(3);
    }
  });

  it('完赛后战绩榜按胜场与净胜分正确排序', () => {
    const matches = generateDoublesSchedule(EIGHT_PLAYERS, 2, 1);
    matches[0].scoreA = 21;
    matches[0].scoreB = 15;
    matches[0].status = 'finished';

    const standings = computeStandings(EIGHT_PLAYERS, matches);
    expect(standings[0].wins).toBe(1);
    expect(standings[0].pointDiff).toBe(6);
    expect(standings[1].wins).toBe(1);
    expect(standings[1].pointDiff).toBe(6);
  });

  it('开启混双性别均衡后优先生成 1男1女 vs 1男1女 对称对阵', () => {
    const matches = generateDoublesSchedule(EIGHT_PLAYERS, 2, 1, { preferMixedDoubles: true });
    expect(matches.length).toBe(2);
    for (const m of matches) {
      const malesA = m.teamA.filter((p) => p.gender === 'male').length;
      const malesB = m.teamB.filter((p) => p.gender === 'male').length;
      expect(malesA).toBe(malesB);
    }
  });
});
