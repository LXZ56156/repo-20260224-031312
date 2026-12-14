import Taro from '@tarojs/taro';
import type { PlayerGender } from '@/core/rosterImport';

export interface TournamentSummary {
  id: string;
  name: string;
  mode: 'multi_rotate' | 'fixed_pair_rr' | 'squad_doubles';
  modeLabel: string;
  status: 'draft' | 'running' | 'finished';
  playerCount: number;
  finishedMatches: number;
  totalMatches: number;
  courtCount: number;
  updatedAtLabel: string;
  players: Array<{ id: string; name: string; gender: PlayerGender }>;
}

export type PreviewScenario = 'active' | 'empty' | 'large';

export interface CloudResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  offlineFallback?: boolean;
}

const MOCK_SCENARIOS: Record<PreviewScenario, TournamentSummary[]> = {
  active: [
    {
      id: 'mock_sat_01',
      name: '周六晚佛山羽协 8 人双打轮转',
      mode: 'multi_rotate',
      modeLabel: '多人轮转',
      status: 'running',
      playerCount: 8,
      finishedMatches: 9,
      totalMatches: 14,
      courtCount: 2,
      updatedAtLabel: '刚刚更新',
      players: [
        { id: 'p1', name: '林子轩', gender: 'male' },
        { id: 'p2', name: '陈思琪', gender: 'female' },
        { id: 'p3', name: '阿杰', gender: 'male' },
        { id: 'p4', name: '小周', gender: 'female' },
        { id: 'p5', name: '老王', gender: 'male' },
        { id: 'p6', name: '晓敏', gender: 'female' },
        { id: 'p7', name: '大飞', gender: 'male' },
        { id: 'p8', name: '佳佳', gender: 'female' }
      ]
    },
    {
      id: 'mock_wed_02',
      name: '周三公司固定搭档循环赛',
      mode: 'fixed_pair_rr',
      modeLabel: '固搭循环',
      status: 'draft',
      playerCount: 8,
      finishedMatches: 0,
      totalMatches: 6,
      courtCount: 2,
      updatedAtLabel: '昨天 21:30',
      players: [
        { id: 'p1', name: '张三', gender: 'male' },
        { id: 'p2', name: '李四', gender: 'male' },
        { id: 'p3', name: '王五', gender: 'male' },
        { id: 'p4', name: '赵六', gender: 'female' }
      ]
    },
    {
      id: 'mock_sun_03',
      name: '周日午后 12 人欢乐局',
      mode: 'multi_rotate',
      modeLabel: '多人轮转',
      status: 'finished',
      playerCount: 12,
      finishedMatches: 18,
      totalMatches: 18,
      courtCount: 3,
      updatedAtLabel: '12-08 已完赛',
      players: []
    }
  ],
  empty: [],
  large: [
    {
      id: 'mock_club_24',
      name: '广佛羽球俱乐部年度交流赛（超长标题压测 24 人 4 场地）',
      mode: 'squad_doubles',
      modeLabel: '小队双打',
      status: 'running',
      playerCount: 24,
      finishedMatches: 22,
      totalMatches: 36,
      courtCount: 4,
      updatedAtLabel: '2 分钟前',
      players: Array.from({ length: 16 }, (_, idx) => ({
        id: `lp_${idx + 1}`,
        name: idx === 0 ? '球场暴力杀球王阿强（超长昵称）' : `球友${idx + 1}`,
        gender: idx % 2 === 0 ? 'male' : 'female'
      }))
    }
  ]
};

export function isH5Preview(): boolean {
  return process.env.TARO_ENV === 'h5';
}

function makeClientRequestId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function initPlatformCloud(): void {
  if (isH5Preview()) return;
  try {
    if (Taro.cloud && typeof Taro.cloud.init === 'function') {
      Taro.cloud.init({
        env: 'cloud1-1ghmqjyt6428702b',
        traceUser: true
      });
    }
  } catch {
    // ignore in non-cloud test runtimes
  }
}

async function callCloudFunction<T>(
  name: string,
  data: Record<string, unknown>
): Promise<CloudResult<T>> {
  if (isH5Preview()) {
    return { ok: true, offlineFallback: true };
  }
  try {
    const res = await Taro.cloud.callFunction({
      name,
      data: {
        ...data,
        clientRequestId: data.clientRequestId || makeClientRequestId(name)
      }
    });
    const payload = (res && res.result) as
      | { ok?: boolean; data?: T; message?: string; error?: string }
      | undefined;
    if (payload && payload.ok === false) {
      return { ok: false, error: payload.message || payload.error || `${name} 调用失败` };
    }
    return { ok: true, data: (payload?.data ?? (payload as unknown as T)) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : `${name} 网络异常`
    };
  }
}

export async function fetchMyTournaments(
  scenario: PreviewScenario = 'active'
): Promise<TournamentSummary[]> {
  if (isH5Preview()) {
    return MOCK_SCENARIOS[scenario] || MOCK_SCENARIOS.active;
  }
  const res = await callCloudFunction<{ items?: TournamentSummary[] }>('getMyTournaments', {});
  return Array.isArray(res.data?.items) ? res.data.items : [];
}

export async function cloudCreateTournament(payload: {
  name: string;
  mode: 'multi_rotate' | 'fixed_pair_rr' | 'squad_doubles';
  courts: number;
  pointsPerGame: 11 | 15 | 21;
}): Promise<CloudResult<{ tournamentId?: string }>> {
  return callCloudFunction('createTournament', payload);
}

export async function cloudAddPlayers(payload: {
  tournamentId: string;
  players: Array<{ name: string; gender: PlayerGender }>;
}): Promise<CloudResult<{ addedCount?: number }>> {
  return callCloudFunction('addPlayers', payload);
}

export async function cloudStartTournament(payload: {
  tournamentId: string;
}): Promise<CloudResult> {
  return callCloudFunction('startTournament', payload);
}

export async function cloudSubmitScore(payload: {
  tournamentId: string;
  roundIndex: number;
  matchIndex: number;
  scoreA: number;
  scoreB: number;
}): Promise<CloudResult> {
  return callCloudFunction('submitScore', payload);
}
