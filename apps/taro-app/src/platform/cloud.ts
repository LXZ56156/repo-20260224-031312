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

export interface RemoteUserProfile {
  nickName: string;
  gender: 'male' | 'female' | 'unknown';
  avatar: string;
}

interface CloudFunctionResponse<T> {
  ok?: boolean;
  data?: T;
  code?: string;
  message?: string;
  error?: string;
}

interface CloudErrorLike {
  errMsg?: string;
  message?: string;
  errCode?: number | string;
}

interface CloudPerformancePayload {
  tournamentsCompleted?: number;
  matchesPlayed?: number;
  wins?: number;
  losses?: number;
  winRate?: number;
  pointsFor?: number;
  pointsAgainst?: number;
  pointDiff?: number;
  last10?: {
    wins?: number;
    losses?: number;
  };
}

const OPENID_STORAGE_KEY = 'BADMINTON_CACHED_OPENID_V1';
const AVATAR_URL_CACHE_TTL_MS = 30 * 60 * 1000;
const NETWORK_RETRY_DELAY_MS = 350;

const READONLY_FUNCTIONS = new Set<string>([
  'login',
  'getMyTournaments',
  'getUserProfile',
  'getMyPerformanceStats'
]);

let cachedOpenIdMemory = '';
let lastCloudFetchError: string | null = null;
const avatarUrlCache = new Map<string, { url: string; expiresAt: number }>();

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

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function extractRawErrorMessage(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || '';
  if (typeof err === 'object') {
    const obj = err as CloudErrorLike;
    return String(obj.errMsg || obj.message || '');
  }
  return '';
}

function isNetworkOrTimeoutError(rawMessage: string): boolean {
  return /timeout|timed\s*out|etimedout|enotfound|econnreset|network|net::|request:fail|socket|abort|offline|504|502|503/i.test(
    rawMessage
  );
}

/**
 * 面向用户的云端错误信息脱敏：
 * 过滤 SDK 堆栈、函数名、路径、errCode 等技术文本，统一映射为清晰简洁的中文提示。
 */
export function sanitizeCloudError(
  rawMessage?: string,
  fallback = '服务开小差了，请稍后重试'
): string {
  const clean = String(rawMessage || '').trim();
  if (!clean) return fallback;

  if (isNetworkOrTimeoutError(clean)) {
    return '网络连接超时，请检查网络后重试';
  }
  if (/permission\s*denied|forbidden|unauthorized|not\s*authorized/i.test(clean)) {
    return '当前没有操作权限';
  }
  if (/not\s*found|does\s*not\s*exist|doc.*not.*exist/i.test(clean)) {
    return '相关数据不存在或已被删除';
  }

  const containsTechnicalArtifact =
    /cloud\.callFunction|\/var\/user|Error:|errCode|errMsg|FunctionName|\bat\s+[A-Za-z0-9_$.]+\s*\(|stack|TypeError|ReferenceError|SyntaxError|wx-server-sdk|requestId|openapi/i.test(
      clean
    );
  if (containsTechnicalArtifact) {
    return fallback;
  }

  // 若整条消息几乎全是英文/符号（无中文字符），视为技术错误回退到友好中文
  if (!/[\u4e00-\u9fa5]/.test(clean)) {
    return fallback;
  }

  return clean.length > 60 ? `${clean.slice(0, 60)}…` : clean;
}

export function getLastCloudFetchError(): string | null {
  return lastCloudFetchError;
}

export function getCachedOpenId(): string {
  if (cachedOpenIdMemory) return cachedOpenIdMemory;
  try {
    const stored = Taro.getStorageSync(OPENID_STORAGE_KEY);
    if (typeof stored === 'string' && stored.trim()) {
      cachedOpenIdMemory = stored.trim();
      return cachedOpenIdMemory;
    }
  } catch {
    // ignore storage read failure
  }
  return '';
}

function setCachedOpenId(openid: string): void {
  const clean = String(openid || '').trim();
  if (!clean) return;
  cachedOpenIdMemory = clean;
  try {
    Taro.setStorageSync(OPENID_STORAGE_KEY, clean);
  } catch {
    // ignore storage write failure
  }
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
  data: Record<string, unknown>,
  options?: { retryOnNetworkError?: boolean }
): Promise<CloudResult<T>> {
  if (isH5Preview()) {
    return { ok: true, offlineFallback: true };
  }

  const clientRequestId =
    typeof data.clientRequestId === 'string' && data.clientRequestId.trim()
      ? data.clientRequestId.trim()
      : makeClientRequestId(name);

  const requestData: Record<string, unknown> = {
    ...data,
    clientRequestId
  };

  const canRetry =
    options?.retryOnNetworkError ?? READONLY_FUNCTIONS.has(name);
  const maxAttempts = canRetry ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await Taro.cloud.callFunction({
        name,
        data: requestData
      });
      const payload = (res && res.result) as CloudFunctionResponse<T> | undefined;
      if (payload && payload.ok === false) {
        return {
          ok: false,
          code: payload.code,
          error: sanitizeCloudError(payload.message || payload.error, '操作失败，请稍后重试')
        };
      }
      return {
        ok: true,
        code: payload?.code,
        data: payload?.data ?? (payload as unknown as T)
      };
    } catch (err) {
      const rawMsg = extractRawErrorMessage(err);
      if (attempt < maxAttempts && isNetworkOrTimeoutError(rawMsg)) {
        await delay(NETWORK_RETRY_DELAY_MS);
        continue;
      }
      return {
        ok: false,
        error: sanitizeCloudError(rawMsg, '网络连接异常，请稍后重试')
      };
    }
  }

  return {
    ok: false,
    error: '网络连接异常，请稍后重试'
  };
}

export async function cloudLogin(): Promise<
  CloudResult<{ openid: string; appid?: string; unionid?: string }>
> {
  if (isH5Preview()) {
    const previewId = getCachedOpenId() || 'h5_preview_user';
    setCachedOpenId(previewId);
    return {
      ok: true,
      offlineFallback: true,
      data: { openid: previewId }
    };
  }
  const res = await callCloudFunction<{
    openid?: string;
    appid?: string;
    unionid?: string;
  }>('login', {}, { retryOnNetworkError: true });
  if (!res.ok) {
    return {
      ok: false,
      code: res.code,
      error: res.error || '登录状态获取失败，请稍后重试'
    };
  }
  const openid = String(res.data?.openid || '').trim();
  if (openid) {
    setCachedOpenId(openid);
  }
  return {
    ok: true,
    code: res.code,
    data: {
      openid,
      appid: res.data?.appid,
      unionid: res.data?.unionid
    }
  };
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
  } catch (err) {
    lastCloudFetchError = sanitizeCloudError(
      extractRawErrorMessage(err),
      '获取赛事详情失败，请检查网络后重试'
    );
    return null;
  }
}

export interface PagedTournamentsResult {
  ok: boolean;
  items: TournamentSummary[];
  hasMore: boolean;
  nextCursor?: unknown;
  error?: string;
}

const DEFAULT_TOURNAMENT_MAX_PAGES = 10;

async function fetchAllMyTournamentSummariesRaw(
  maxPages = DEFAULT_TOURNAMENT_MAX_PAGES
): Promise<{
  ok: boolean;
  items: Array<Record<string, unknown>>;
  hasMore: boolean;
  nextCursor?: unknown;
  error?: string;
}> {
  const all: Array<Record<string, unknown>> = [];
  let cursor: unknown = undefined;
  let hasMore = false;
  for (let page = 0; page < maxPages; page += 1) {
    const res = await callCloudFunction<{
      items?: Array<Record<string, unknown>>;
      hasMore?: boolean;
      nextCursor?: unknown;
    }>('getMyTournaments', cursor ? { cursor } : {}, { retryOnNetworkError: true });
    if (!res.ok) {
      return {
        ok: page > 0,
        items: all,
        hasMore: Boolean(cursor),
        nextCursor: cursor,
        error: res.error || '加载赛事列表失败，请检查网络后重试'
      };
    }
    const items = Array.isArray(res.data?.items) ? res.data.items : [];
    all.push(...items);
    hasMore = Boolean(res.data?.hasMore && res.data?.nextCursor);
    if (!hasMore) {
      cursor = undefined;
      break;
    }
    cursor = res.data?.nextCursor;
  }
  return { ok: true, items: all, hasMore, nextCursor: cursor };
}

export async function fetchMyTournamentsPaged(
  pageCursor?: unknown,
  pageSize?: number
): Promise<PagedTournamentsResult> {
  lastCloudFetchError = null;
  if (isH5Preview()) {
    const all = MOCK_SCENARIOS.active;
    const offset =
      typeof pageCursor === 'number' && Number.isFinite(pageCursor) && pageCursor >= 0
        ? Math.floor(pageCursor)
        : 0;
    const limit =
      typeof pageSize === 'number' && Number.isFinite(pageSize) && pageSize > 0
        ? Math.floor(pageSize)
        : all.length;
    const slice = all.slice(offset, offset + limit);
    const nextOffset = offset + slice.length;
    const hasMore = nextOffset < all.length;
    return {
      ok: true,
      items: slice,
      hasMore,
      nextCursor: hasMore ? nextOffset : undefined
    };
  }

  const reqPayload: Record<string, unknown> = {};
  if (pageCursor !== undefined && pageCursor !== null && pageCursor !== '') {
    reqPayload.cursor = pageCursor;
  }
  if (typeof pageSize === 'number' && Number.isFinite(pageSize) && pageSize > 0) {
    reqPayload.pageSize = Math.floor(pageSize);
  }

  const res = await callCloudFunction<{
    items?: Array<Record<string, unknown>>;
    hasMore?: boolean;
    nextCursor?: unknown;
  }>('getMyTournaments', reqPayload, { retryOnNetworkError: true });

  if (!res.ok) {
    const errMsg = res.error || '加载赛事列表失败，请检查网络后重试';
    lastCloudFetchError = errMsg;
    return {
      ok: false,
      items: [],
      hasMore: false,
      error: errMsg
    };
  }

  const rawItems = Array.isArray(res.data?.items) ? res.data.items : [];
  const ids = rawItems
    .map((item) => String(item.id || item._id || '').trim())
    .filter(Boolean);
  const docMap = await fetchCloudTournamentDocsByIds(ids);

  const items = rawItems
    .map((item) => {
      const id = String(item.id || item._id || '').trim();
      return normalizeTournamentSummary(item, id ? docMap.get(id) : null);
    })
    .filter((item) => Boolean(item.id));

  const hasMore = Boolean(res.data?.hasMore && res.data?.nextCursor);
  return {
    ok: true,
    items,
    hasMore,
    nextCursor: hasMore ? res.data?.nextCursor : undefined
  };
}

export async function fetchMyTournaments(
  scenario: PreviewScenario = 'active'
): Promise<TournamentSummary[]> {
  lastCloudFetchError = null;
  if (isH5Preview()) {
    return MOCK_SCENARIOS[scenario] || MOCK_SCENARIOS.active;
  }
  const fetched = await fetchAllMyTournamentSummariesRaw();
  if (!fetched.ok) {
    lastCloudFetchError = fetched.error || '加载赛事列表失败，请检查网络后重试';
    return [];
  }
  const rawItems = fetched.items;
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

export async function cloudCloneTournament(
  sourceTournamentId: string,
  name?: string
): Promise<CloudResult<{ tournamentId?: string }>> {
  const cleanId = String(sourceTournamentId || '').trim();
  if (!cleanId) {
    return { ok: false, code: 'SOURCE_TOURNAMENT_ID_REQUIRED', error: '缺少源赛事标识' };
  }
  if (isH5Preview()) {
    return {
      ok: true,
      offlineFallback: true,
      data: { tournamentId: `mock_clone_${Date.now()}` }
    };
  }
  return callCloudFunction('cloneTournament', {
    sourceTournamentId: cleanId,
    ...(name ? { name } : {})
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
  return callCloudFunction('scoreLock', payload, { retryOnNetworkError: false });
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
    const isOccupied =
      lockRes.code === 'LOCK_OCCUPIED' || lockRes.data?.state === 'occupied';
    if (isOccupied) {
      const ownerName = lockRes.data?.ownerName;
      return {
        ok: false,
        code: 'LOCK_OCCUPIED',
        error: ownerName
          ? `${ownerName} 正在录分，请稍后再试`
          : '其他球友正在录分，请稍后再试'
      };
    }
    return {
      ok: false,
      code: lockRes.code,
      error: lockRes.error || '获取录分锁失败，请重试'
    };
  }

  const effectiveSessionId = lockRes.data?.lockSessionId || lockSessionId;
  let submittedOk = false;
  try {
    const submitRes = await callCloudFunction('submitScore', {
      ...payload,
      lockSessionId: effectiveSessionId
    });
    if (submitRes.ok) {
      submittedOk = true;
      return submitRes;
    }
    if (submitRes.code === 'LOCK_OCCUPIED') {
      return {
        ok: false,
        code: 'LOCK_OCCUPIED',
        error: submitRes.error || '其他球友正在录分，请稍后再试'
      };
    }
    return submitRes;
  } finally {
    if (!submittedOk) {
      cloudScoreLock({
        tournamentId: payload.tournamentId,
        roundIndex: payload.roundIndex,
        matchIndex: payload.matchIndex,
        action: 'release',
        lockSessionId: effectiveSessionId
      }).catch(() => undefined);
    }
  }
}

export async function cloudManagePairTeams(payload: {
  tournamentId: string;
  action: 'create' | 'update' | 'delete' | 'reorder' | 'auto_generate';
  playerIds?: string[];
  teamId?: string;
  name?: string;
  teamOrder?: string[];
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
  lastCloudFetchError = null;
  const local = tournamentStore.getCompletedHistory();
  if (isH5Preview()) {
    const mocks = buildMockCompletedHistory();
    const seen = new Set(local.map((item) => item.id));
    return [...local, ...mocks.filter((item) => !seen.has(item.id))];
  }
  try {
    const fetched = await fetchAllMyTournamentSummariesRaw();
    if (!fetched.ok) {
      lastCloudFetchError = fetched.error || '获取历史战绩失败，请检查网络后重试';
      return local;
    }
    const rawItems = fetched.items;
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
  } catch (err) {
    lastCloudFetchError = sanitizeCloudError(
      extractRawErrorMessage(err),
      '获取历史战绩失败，请检查网络后重试'
    );
    return local;
  }
}

export async function fetchCompletedTournamentById(
  id: string
): Promise<CompletedTournamentSnapshot | null> {
  const cleanId = String(id || '').trim();
  if (!cleanId) return null;
  if (!isH5Preview()) {
    try {
      const rawDoc = await getCloudDocById(cleanId);
      if (rawDoc) {
        const snap = normalizeCloudDocToCompletedSnapshot(rawDoc);
        if (snap) return snap;
      }
    } catch (err) {
      lastCloudFetchError = sanitizeCloudError(
        extractRawErrorMessage(err),
        '获取战绩详情失败，请检查网络后重试'
      );
    }
  }
  const all = await fetchCompletedHistory();
  return all.find((item) => item.id === cleanId) || null;
}

function mergeCloudPerformanceStats(
  localStats: PerformanceStats,
  cloud: CloudPerformancePayload | undefined
): PerformanceStats {
  if (!cloud || typeof cloud !== 'object') return localStats;
  const cloudMatches = Number(cloud.matchesPlayed);
  if (!Number.isFinite(cloudMatches) || cloudMatches <= localStats.matchesPlayed) {
    return localStats;
  }

  const wins = Number.isFinite(Number(cloud.wins)) ? Number(cloud.wins) : localStats.wins;
  const losses = Number.isFinite(Number(cloud.losses))
    ? Number(cloud.losses)
    : Math.max(0, cloudMatches - wins);
  const pointsFor = Number.isFinite(Number(cloud.pointsFor))
    ? Number(cloud.pointsFor)
    : localStats.pointsFor;
  const pointsAgainst = Number.isFinite(Number(cloud.pointsAgainst))
    ? Number(cloud.pointsAgainst)
    : localStats.pointsAgainst;
  const pointDiff = Number.isFinite(Number(cloud.pointDiff))
    ? Number(cloud.pointDiff)
    : pointsFor - pointsAgainst;
  const rawWinRate = Number(cloud.winRate);
  const winRate =
    Number.isFinite(rawWinRate) && rawWinRate >= 0
      ? rawWinRate > 1
        ? Number((rawWinRate / 100).toFixed(4))
        : Number(rawWinRate.toFixed(4))
      : cloudMatches > 0
      ? Number((wins / cloudMatches).toFixed(4))
      : 0;
  const tournamentsCompleted = Number.isFinite(Number(cloud.tournamentsCompleted))
    ? Math.max(localStats.tournamentsCompleted, Number(cloud.tournamentsCompleted))
    : localStats.tournamentsCompleted;
  const last10Wins = Number.isFinite(Number(cloud.last10?.wins))
    ? Number(cloud.last10?.wins)
    : localStats.last10.wins;
  const last10Losses = Number.isFinite(Number(cloud.last10?.losses))
    ? Number(cloud.last10?.losses)
    : localStats.last10.losses;

  return {
    ...localStats,
    tournamentsCompleted,
    matchesPlayed: cloudMatches,
    wins,
    losses,
    winRate,
    pointsFor,
    pointsAgainst,
    pointDiff,
    avgPointDiff: cloudMatches > 0 ? Number((pointDiff / cloudMatches).toFixed(1)) : 0,
    last10: {
      wins: last10Wins,
      losses: last10Losses,
      results: localStats.last10.results
    }
  };
}

export async function fetchMyPerformanceStats(
  playerName: string,
  window: PerformanceWindow = 'all'
): Promise<PerformanceStats> {
  const history = await fetchCompletedHistory();
  const localStats = computePersonalPerformance(history, playerName, window);
  if (isH5Preview()) {
    return localStats;
  }
  const cloudRes = await callCloudFunction<CloudPerformancePayload>(
    'getMyPerformanceStats',
    { window },
    { retryOnNetworkError: true }
  );
  if (!cloudRes.ok) {
    return localStats;
  }
  return mergeCloudPerformanceStats(localStats, cloudRes.data);
}

export async function cloudGetUserProfile(): Promise<
  CloudResult<{ profile: RemoteUserProfile | null }>
> {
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
  if (!joinRes.ok) {
    return {
      ok: false,
      code: joinRes.code,
      error: joinRes.error
    };
  }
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

export async function cloudFeedbackSubmit(payload: {
  category: string;
  content: string;
  contact?: string;
}): Promise<CloudResult<{ feedbackId?: string }>> {
  if (isH5Preview()) {
    return {
      ok: true,
      offlineFallback: true,
      data: { feedbackId: `mock_fb_${Date.now()}` }
    };
  }
  return callCloudFunction('feedbackSubmit', {
    category: payload.category,
    content: payload.content,
    contact: payload.contact || ''
  });
}

export async function cloudWaterSession<T = Record<string, unknown>>(
  action: string,
  payload?: Record<string, unknown>
): Promise<CloudResult<T>> {
  const cleanAction = String(action || '').trim();
  if (!cleanAction) {
    return { ok: false, code: 'ACTION_REQUIRED', error: '缺少打水操作类型' };
  }
  if (isH5Preview()) {
    return { ok: true, offlineFallback: true, data: {} as T };
  }
  return callCloudFunction<T>('waterSession', {
    action: cleanAction,
    ...(payload || {})
  });
}

export async function cloudUploadAvatar(
  tempFilePath: string
): Promise<CloudResult<{ fileID: string }>> {
  const cleanPath = String(tempFilePath || '').trim();
  if (!cleanPath) {
    return { ok: false, code: 'PROFILE_AVATAR_INVALID', error: '请先选择头像图片' };
  }
  if (isH5Preview()) {
    return {
      ok: true,
      offlineFallback: true,
      data: { fileID: cleanPath }
    };
  }
  try {
    if (!Taro.cloud || typeof Taro.cloud.uploadFile !== 'function') {
      return { ok: false, error: '当前环境暂不支持上传头像' };
    }
    const extMatch = cleanPath.match(/\.([a-zA-Z0-9]{2,5})(?:\?|$)/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
    const userTag = (getCachedOpenId() || 'user').replace(/[^a-zA-Z0-9_-]/g, '').slice(-12);
    const cloudPath = `avatars/${userTag}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const res = await Taro.cloud.uploadFile({
      cloudPath,
      filePath: cleanPath
    });
    const fileID = String(res?.fileID || '').trim();
    if (!fileID) {
      return { ok: false, error: '头像上传失败，请重新选择' };
    }
    return { ok: true, data: { fileID } };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeCloudError(extractRawErrorMessage(err), '头像上传失败，请稍后重试')
    };
  }
}

export async function cloudResolveAvatarUrls(
  fileIds: string[]
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const uniqueIds = Array.from(
    new Set((fileIds || []).map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return result;

  const now = Date.now();
  const pendingCloudIds: string[] = [];

  for (const id of uniqueIds) {
    if (/^https?:\/\//i.test(id)) {
      result[id] = id;
      continue;
    }
    if (!id.startsWith('cloud://')) {
      continue;
    }
    const cached = avatarUrlCache.get(id);
    if (cached && cached.expiresAt > now) {
      result[id] = cached.url;
      continue;
    }
    pendingCloudIds.push(id);
  }

  if (pendingCloudIds.length === 0 || isH5Preview()) {
    return result;
  }

  try {
    if (!Taro.cloud || typeof Taro.cloud.getTempFileURL !== 'function') {
      return result;
    }
    // CloudBase getTempFileURL 单次上限 50 条
    for (let i = 0; i < pendingCloudIds.length; i += 50) {
      const batch = pendingCloudIds.slice(i, i + 50);
      const res = await Taro.cloud.getTempFileURL({ fileList: batch });
      const list = Array.isArray(res?.fileList) ? res.fileList : [];
      for (const item of list) {
        const fid = String(item?.fileID || '').trim();
        const url = String(item?.tempFileURL || '').trim();
        if (fid && url) {
          avatarUrlCache.set(fid, { url, expiresAt: now + AVATAR_URL_CACHE_TTL_MS });
          result[fid] = url;
        }
      }
    }
  } catch {
    // 批量换链失败时不阻断页面渲染
  }

  return result;
}
