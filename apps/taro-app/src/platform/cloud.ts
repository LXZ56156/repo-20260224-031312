import Taro from '@tarojs/taro';
import type { PlayerGender } from '@/core/rosterImport';
import {
  normalizeCloudDocToActiveState,
  normalizeCloudDocToCompletedSnapshot,
  normalizeTournamentSummary
} from '@/core/cloudNormalizer';
import {
  computePersonalPerformance,
  type CompletedTournamentSnapshot,
  type PerformanceStats,
  type PerformanceWindow
} from '@/core/performanceStats';
import { tournamentStore, type ActiveTournamentState } from '@/store/tournamentStore';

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
  code?: string;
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
        { id: 'p4', name: '赵六', gender: 'female' },
        { id: 'p5', name: '周七', gender: 'male' },
        { id: 'p6', name: '吴八', gender: 'female' },
        { id: 'p7', name: '郑九', gender: 'male' },
        { id: 'p8', name: '林十', gender: 'female' }
      ]
    },
    {
      id: 'mock_sun_03',
      name: '周日午后 8 人欢乐局',
      mode: 'multi_rotate',
      modeLabel: '多人轮转',
      status: 'finished',
      playerCount: 8,
      finishedMatches: 6,
      totalMatches: 6,
      courtCount: 2,
      updatedAtLabel: '12-08 已完赛',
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
      players: Array.from({ length: 24 }, (_, idx) => ({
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
      | { ok?: boolean; data?: T; code?: string; message?: string; error?: string }
      | undefined;
    if (payload && payload.ok === false) {
      return {
        ok: false,
        code: payload.code,
        error: payload.message || payload.error || `${name} 调用失败`
      };
    }
    return { ok: true, code: payload?.code, data: (payload?.data ?? (payload as unknown as T)) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : `${name} 网络异常`
    };
  }
}

async function fetchCloudTournamentDocsByIds(
  ids: string[]
): Promise<Map<string, Record<string, unknown>>> {
  const docMap = new Map<string, Record<string, unknown>>();
  if (isH5Preview() || ids.length === 0) return docMap;
  try {
    if (!Taro.cloud || typeof Taro.cloud.database !== 'function') return docMap;
    const db = Taro.cloud.database();
    const _ = db.command;
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return docMap;
    // CloudBase 单次 where(_.in) 上限 20 条，按 20 条分批查询避免静默截断
    for (let i = 0; i < uniqueIds.length; i += 20) {
      const chunk = uniqueIds.slice(i, i + 20);
      const res = await db
        .collection('tournaments')
        .where({ _id: _.in(chunk) })
        .limit(20)
        .get();
      const rows = Array.isArray(res?.data) ? res.data : [];
      for (const row of rows) {
        if (row && typeof row === 'object') {
          const rec = row as Record<string, unknown>;
          const id = String(rec._id || rec.id || '').trim();
          if (id) docMap.set(id, rec);
        }
      }
    }
  } catch {
    // Graceful fallback: summary normalizer still works cleanly without full DB docs
  }
  return docMap;
}

async function getCloudDocById(
  cleanId: string
): Promise<Record<string, unknown> | null> {
  if (!cleanId || isH5Preview()) return null;
  if (!Taro.cloud || typeof Taro.cloud.database !== 'function') return null;
  const db = Taro.cloud.database();
  const docRef = db.collection('tournaments').doc(cleanId) as unknown as {
    get: () => Promise<{ data?: Record<string, unknown> }>;
  };
  const res = await docRef.get();
  const rawDoc = res?.data;
  return rawDoc && typeof rawDoc === 'object' ? rawDoc : null;
}

export async function fetchTournamentDetail(
  id: string
): Promise<ActiveTournamentState | null> {
  const cleanId = String(id || '').trim();
  if (!cleanId || isH5Preview()) return null;
  try {
    const rawDoc = await getCloudDocById(cleanId);
    if (!rawDoc) return null;
    return normalizeCloudDocToActiveState(rawDoc);
  } catch {
    return null;
  }
}

async function fetchAllMyTournamentSummariesRaw(
  maxPages = 3
): Promise<Array<Record<string, unknown>>> {
  const all: Array<Record<string, unknown>> = [];
  let cursor: unknown = undefined;
  for (let page = 0; page < maxPages; page += 1) {
    const res = await callCloudFunction<{
      items?: Array<Record<string, unknown>>;
      hasMore?: boolean;
      nextCursor?: unknown;
    }>('getMyTournaments', cursor ? { cursor } : {});
    if (!res.ok) break;
    const items = Array.isArray(res.data?.items) ? res.data.items : [];
    all.push(...items);
    if (!res.data?.hasMore || !res.data?.nextCursor) break;
    cursor = res.data.nextCursor;
  }
  return all;
}

export async function fetchMyTournaments(
  scenario: PreviewScenario = 'active'
): Promise<TournamentSummary[]> {
  if (isH5Preview()) {
    return MOCK_SCENARIOS[scenario] || MOCK_SCENARIOS.active;
  }
  const rawItems = await fetchAllMyTournamentSummariesRaw(3);
  if (rawItems.length === 0) return [];

  const ids = rawItems
    .map((item) => String(item.id || item._id || '').trim())
    .filter(Boolean);
  const docMap = await fetchCloudTournamentDocsByIds(ids);

  return rawItems
    .map((item) => {
      const id = String(item.id || item._id || '').trim();
      return normalizeTournamentSummary(item, id ? docMap.get(id) : null);
    })
    .filter((item) => Boolean(item.id));
}

export async function cloudCreateTournament(payload: {
  name: string;
  mode: 'multi_rotate' | 'fixed_pair_rr' | 'squad_doubles';
  courts: number;
  pointsPerGame: 11 | 15 | 21;
  nickname?: string;
  creatorGender?: PlayerGender;
  avatar?: string;
}): Promise<CloudResult<{ tournamentId?: string }>> {
  return callCloudFunction('createTournament', {
    name: payload.name,
    mode: payload.mode,
    courts: payload.courts,
    pointsPerGame: payload.pointsPerGame,
    nickname: payload.nickname || '',
    creatorGender: payload.creatorGender || 'unknown',
    avatar: payload.avatar || ''
  });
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

export async function cloudScoreLock(payload: {
  tournamentId: string;
  roundIndex: number;
  matchIndex: number;
  action: 'acquire' | 'heartbeat' | 'release' | 'status';
  lockSessionId?: string;
  force?: boolean;
}): Promise<CloudResult<{ state?: string; lockSessionId?: string; ownerName?: string }>> {
  return callCloudFunction('scoreLock', payload);
}

export async function cloudSubmitScore(payload: {
  tournamentId: string;
  roundIndex: number;
  matchIndex: number;
  scoreA: number;
  scoreB: number;
}): Promise<CloudResult> {
  if (isH5Preview()) {
    return { ok: true, offlineFallback: true };
  }
  // 线上 submitScore 事务强制校验 score_locks，先获取录分锁再提交
  const lockSessionId = makeClientRequestId('lock');
  const lockRes = await cloudScoreLock({
    tournamentId: payload.tournamentId,
    roundIndex: payload.roundIndex,
    matchIndex: payload.matchIndex,
    action: 'acquire',
    lockSessionId
  });
  if (!lockRes.ok) {
    return {
      ok: false,
      code: lockRes.code,
      error: lockRes.error || '获取录分锁失败，请重试'
    };
  }
  const effectiveSessionId = lockRes.data?.lockSessionId || lockSessionId;
  return callCloudFunction('submitScore', {
    ...payload,
    lockSessionId: effectiveSessionId
  });
}

export async function cloudManagePairTeams(payload: {
  tournamentId: string;
  action: 'create' | 'update' | 'delete' | 'reorder' | 'auto_generate';
  playerIds?: string[];
  teamId?: string;
  name?: string;
}): Promise<CloudResult<{ pairTeams?: Array<{ id: string; playerIds: string[]; name?: string }> }>> {
  return callCloudFunction('managePairTeams', payload);
}

const DAY_MS = 24 * 60 * 60 * 1000;

function buildMockCompletedHistory(): CompletedTournamentSnapshot[] {
  const now = Date.now();
  const basePlayers = [
    { id: 'p1', name: '林子轩', gender: 'male' as const, squad: 'A' as const },
    { id: 'p2', name: '陈思琪', gender: 'female' as const, squad: 'A' as const },
    { id: 'p3', name: '阿杰', gender: 'male' as const, squad: 'A' as const },
    { id: 'p4', name: '小周', gender: 'female' as const, squad: 'A' as const },
    { id: 'p5', name: '老王', gender: 'male' as const, squad: 'B' as const },
    { id: 'p6', name: '晓敏', gender: 'female' as const, squad: 'B' as const },
    { id: 'p7', name: '大飞', gender: 'male' as const, squad: 'B' as const },
    { id: 'p8', name: '佳佳', gender: 'female' as const, squad: 'B' as const }
  ];

  return [
    {
      id: 'mock_sun_03',
      name: '周日午后 8 人欢乐局',
      mode: 'multi_rotate',
      modeLabel: '多人轮转',
      courtCount: 2,
      pointsPerGame: 21,
      finishedAt: now - 3 * DAY_MS,
      updatedAtLabel: '12-08 已完赛',
      players: basePlayers,
      matches: [
        {
          id: 'h1_m1',
          round: 1,
          court: 1,
          teamA: [basePlayers[0], basePlayers[1]],
          teamB: [basePlayers[4], basePlayers[5]],
          scoreA: 21,
          scoreB: 16,
          status: 'finished'
        },
        {
          id: 'h1_m2',
          round: 1,
          court: 2,
          teamA: [basePlayers[2], basePlayers[3]],
          teamB: [basePlayers[6], basePlayers[7]],
          scoreA: 19,
          scoreB: 21,
          status: 'finished'
        },
        {
          id: 'h1_m3',
          round: 2,
          court: 1,
          teamA: [basePlayers[0], basePlayers[3]],
          teamB: [basePlayers[2], basePlayers[5]],
          scoreA: 21,
          scoreB: 18,
          status: 'finished'
        },
        {
          id: 'h1_m4',
          round: 2,
          court: 2,
          teamA: [basePlayers[1], basePlayers[6]],
          teamB: [basePlayers[4], basePlayers[7]],
          scoreA: 21,
          scoreB: 14,
          status: 'finished'
        },
        {
          id: 'h1_m5',
          round: 3,
          court: 1,
          teamA: [basePlayers[0], basePlayers[1]],
          teamB: [basePlayers[2], basePlayers[6]],
          scoreA: 21,
          scoreB: 19,
          status: 'finished'
        },
        {
          id: 'h1_m6',
          round: 3,
          court: 2,
          teamA: [basePlayers[3], basePlayers[4]],
          teamB: [basePlayers[5], basePlayers[7]],
          scoreA: 17,
          scoreB: 21,
          status: 'finished'
        }
      ]
    },
    {
      id: 'mock_fri_squad',
      name: '周五晚红蓝小队双打对抗',
      mode: 'squad_doubles',
      modeLabel: '小队双打',
      courtCount: 2,
      pointsPerGame: 15,
      finishedAt: now - 11 * DAY_MS,
      updatedAtLabel: '12-03 已完赛',
      players: basePlayers,
      matches: [
        {
          id: 'h2_m1',
          round: 1,
          court: 1,
          teamA: [basePlayers[0], basePlayers[1]],
          teamB: [basePlayers[4], basePlayers[5]],
          scoreA: 15,
          scoreB: 11,
          status: 'finished'
        },
        {
          id: 'h2_m2',
          round: 1,
          court: 2,
          teamA: [basePlayers[2], basePlayers[3]],
          teamB: [basePlayers[6], basePlayers[7]],
          scoreA: 13,
          scoreB: 15,
          status: 'finished'
        },
        {
          id: 'h2_m3',
          round: 2,
          court: 1,
          teamA: [basePlayers[0], basePlayers[2]],
          teamB: [basePlayers[4], basePlayers[6]],
          scoreA: 12,
          scoreB: 15,
          status: 'finished'
        },
        {
          id: 'h2_m4',
          round: 2,
          court: 2,
          teamA: [basePlayers[1], basePlayers[3]],
          teamB: [basePlayers[5], basePlayers[7]],
          scoreA: 15,
          scoreB: 9,
          status: 'finished'
        }
      ]
    },
    {
      id: 'mock_nov_pair',
      name: '11 月秋日固搭循环赛',
      mode: 'fixed_pair_rr',
      modeLabel: '固搭循环',
      courtCount: 2,
      pointsPerGame: 21,
      finishedAt: now - 42 * DAY_MS,
      updatedAtLabel: '11-02 已完赛',
      players: basePlayers.slice(0, 6),
      matches: [
        {
          id: 'h3_m1',
          round: 1,
          court: 1,
          teamA: [basePlayers[0], basePlayers[1]],
          teamB: [basePlayers[2], basePlayers[3]],
          scoreA: 21,
          scoreB: 15,
          status: 'finished'
        },
        {
          id: 'h3_m2',
          round: 2,
          court: 1,
          teamA: [basePlayers[0], basePlayers[1]],
          teamB: [basePlayers[4], basePlayers[5]],
          scoreA: 18,
          scoreB: 21,
          status: 'finished'
        }
      ]
    }
  ];
}

export async function fetchCompletedHistory(): Promise<CompletedTournamentSnapshot[]> {
  const local = tournamentStore.getCompletedHistory();
  if (isH5Preview()) {
    const mocks = buildMockCompletedHistory();
    const seen = new Set(local.map((item) => item.id));
    return [...local, ...mocks.filter((item) => !seen.has(item.id))];
  }
  try {
    const rawItems = await fetchAllMyTournamentSummariesRaw(3);
    const finishedIds = rawItems
      .filter((item) => String(item.status || '').trim().toLowerCase() === 'finished')
      .map((item) => String(item.id || item._id || '').trim())
      .filter(Boolean);
    if (finishedIds.length === 0) return local;

    const docMap = await fetchCloudTournamentDocsByIds(finishedIds);
    const cloudSnaps: CompletedTournamentSnapshot[] = [];
    for (const id of finishedIds) {
      const doc = docMap.get(id);
      if (!doc) continue;
      const snap = normalizeCloudDocToCompletedSnapshot(doc);
      if (snap) cloudSnaps.push(snap);
    }
    const seen = new Set(cloudSnaps.map((s) => s.id));
    const merged = [...cloudSnaps, ...local.filter((item) => !seen.has(item.id))];
    merged.sort((a, b) => b.finishedAt - a.finishedAt);
    return merged;
  } catch {
    return local;
  }
}

export async function fetchCompletedTournamentById(
  id: string
): Promise<CompletedTournamentSnapshot | null> {
  const cleanId = String(id || '').trim();
  if (!isH5Preview() && cleanId) {
    try {
      const rawDoc = await getCloudDocById(cleanId);
      if (rawDoc) {
        const snap = normalizeCloudDocToCompletedSnapshot(rawDoc);
        if (snap) return snap;
      }
    } catch {
      // fall through to history lookup
    }
  }
  const all = await fetchCompletedHistory();
  if (!cleanId) return all[0] || null;
  return all.find((item) => item.id === cleanId) || null;
}

export async function fetchMyPerformanceStats(
  playerName: string,
  window: PerformanceWindow = 'all'
): Promise<PerformanceStats> {
  const history = await fetchCompletedHistory();
  if (!isH5Preview()) {
    await callCloudFunction('getMyPerformanceStats', { window });
  }
  return computePersonalPerformance(history, playerName, window);
}

export interface RemoteUserProfile {
  nickName: string;
  gender: 'male' | 'female' | 'unknown';
  avatar: string;
}

export async function cloudGetUserProfile(): Promise<CloudResult<{ profile: RemoteUserProfile | null }>> {
  if (isH5Preview()) {
    return { ok: true, offlineFallback: true, data: { profile: null } };
  }
  return callCloudFunction<{ profile: RemoteUserProfile | null }>('getUserProfile', {});
}

export async function cloudSaveUserProfile(payload: {
  nickName: string;
  gender: 'male' | 'female';
  avatar?: string;
}): Promise<CloudResult<{ profileId?: string; syncedTournamentCount?: number }>> {
  return callCloudFunction('saveUserProfile', {
    nickName: payload.nickName,
    nickname: payload.nickName,
    gender: payload.gender,
    avatar: payload.avatar || ''
  });
}

export async function cloudGenerateShareCode(
  tournamentId: string,
  envVersion: 'release' | 'trial' | 'develop' = 'release'
): Promise<CloudResult<{ fileID?: string; shareCodeUrl?: string }>> {
  if (isH5Preview()) {
    return { ok: true, offlineFallback: true, data: {} };
  }
  return callCloudFunction('generateShareCode', { tournamentId, envVersion });
}

export async function cloudJoinTournament(payload: {
  tournamentId: string;
  nickName: string;
  gender: 'male' | 'female' | 'unknown';
  avatar?: string;
  squadChoice?: 'A' | 'B';
}): Promise<CloudResult<{ tournament?: TournamentSummary }>> {
  if (isH5Preview()) {
    const all = [...MOCK_SCENARIOS.active, ...MOCK_SCENARIOS.large];
    const matched = all.find((t) => t.id === payload.tournamentId) || MOCK_SCENARIOS.active[0];
    return {
      ok: true,
      offlineFallback: true,
      data: { tournament: matched }
    };
  }
  const joinRes = await callCloudFunction<Record<string, unknown>>('joinTournament', {
    tournamentId: payload.tournamentId,
    nickName: payload.nickName,
    nickname: payload.nickName,
    gender: payload.gender,
    avatar: payload.avatar || '',
    ...(payload.squadChoice ? { squadChoice: payload.squadChoice } : {})
  });
  if (!joinRes.ok) return { ok: false, error: joinRes.error };
  const detail = await fetchTournamentDetail(payload.tournamentId);
  if (detail) {
    tournamentStore.hydrateFromCloudDoc(detail);
    return {
      ok: true,
      data: {
        tournament: {
          id: detail.id,
          name: detail.name,
          mode: detail.mode,
          modeLabel: detail.modeLabel,
          status: detail.status,
          playerCount: detail.players.length,
          finishedMatches: detail.matches.filter((m) => m.status === 'finished').length,
          totalMatches: detail.matches.length,
          courtCount: detail.courtCount,
          updatedAtLabel: '刚刚更新',
          players: detail.players.map((p) => ({ id: p.id, name: p.name, gender: p.gender }))
        }
      }
    };
  }
  return { ok: true, data: {} };
}

export async function cloudFinishTournament(payload: {
  tournamentId: string;
}): Promise<CloudResult<{ finished?: boolean }>> {
  return callCloudFunction('finishTournament', payload);
}

export async function cloudRemovePlayer(payload: {
  tournamentId: string;
  playerId: string;
}): Promise<CloudResult> {
  return callCloudFunction('removePlayer', payload);
}

export async function cloudSetPlayerSquad(payload: {
  tournamentId: string;
  playerId: string;
  squad: 'A' | 'B';
}): Promise<CloudResult> {
  return callCloudFunction('setPlayerSquad', payload);
}

export async function cloudUpdateSettings(payload: {
  tournamentId: string;
  name?: string;
  courts?: number;
  pointsPerGame?: 11 | 15 | 21;
  totalMatches?: number;
  playerGenderPatch?: Record<string, PlayerGender>;
}): Promise<CloudResult> {
  return callCloudFunction('updateSettings', payload);
}

export async function cloudDeleteTournament(payload: {
  tournamentId: string;
}): Promise<CloudResult> {
  return callCloudFunction('deleteTournament', payload);
}
