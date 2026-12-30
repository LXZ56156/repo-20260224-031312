import type { PlayerGender } from './rosterImport';
import type { DoublesMatch, PlayerSquad, RosterPlayer, ScheduleMode } from './rotation';
import type { CompletedTournamentSnapshot } from './performanceStats';

export type NormalizedModeInfo = {
  mode: ScheduleMode;
  modeLabel: string;
  isSingles: boolean;
};

export interface NormalizedTournamentSummary {
  id: string;
  name: string;
  mode: ScheduleMode;
  modeLabel: string;
  status: 'draft' | 'running' | 'finished';
  playerCount: number;
  finishedMatches: number;
  totalMatches: number;
  courtCount: number;
  updatedAtMs: number;
  updatedAtLabel: string;
  players: Array<{ id: string; name: string; gender: PlayerGender }>;
}

export interface NormalizedRosterPlayer extends RosterPlayer {
  avatar?: string;
}

export interface NormalizedActiveTournament {
  id: string;
  cloudId: string;
  name: string;
  mode: ScheduleMode;
  modeLabel: string;
  courtCount: number;
  roundsCount: number;
  pointsPerGame: 11 | 15 | 21;
  preferMixedDoubles: boolean;
  status: 'draft' | 'running' | 'finished';
  syncStatus: 'synced';
  syncMessage: string;
  players: NormalizedRosterPlayer[];
  matches: DoublesMatch[];
  updatedAt: number;
  creatorId?: string;
  coManagers?: string[];
  playerIds?: string[];
  version?: number;
  isSingles?: boolean;
}

const MODE_LABEL_MAP: Record<string, NormalizedModeInfo> = {
  multi_rotate: { mode: 'multi_rotate', modeLabel: '多人轮转', isSingles: false },
  rotate: { mode: 'multi_rotate', modeLabel: '多人轮转', isSingles: false },
  fixed_pair_rr: { mode: 'fixed_pair_rr', modeLabel: '固搭循环', isSingles: false },
  fixed_pair: { mode: 'fixed_pair_rr', modeLabel: '固搭循环', isSingles: false },
  squad_doubles: { mode: 'squad_doubles', modeLabel: '小队双打', isSingles: false },
  squad: { mode: 'squad_doubles', modeLabel: '小队双打', isSingles: false },
  singles_round_robin: { mode: 'multi_rotate', modeLabel: '单打循环', isSingles: true },
  singles_rr: { mode: 'multi_rotate', modeLabel: '单打循环', isSingles: true },
  singles: { mode: 'multi_rotate', modeLabel: '单打循环', isSingles: true }
};

export function normalizeMode(rawMode: unknown): NormalizedModeInfo {
  const key = String(rawMode || '').trim().toLowerCase();
  return MODE_LABEL_MAP[key] || { mode: 'multi_rotate', modeLabel: '多人轮转', isSingles: false };
}

export function normalizeStatus(rawStatus: unknown): 'draft' | 'running' | 'finished' {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'running' || s === 'ongoing' || s === 'active') return 'running';
  if (s === 'finished' || s === 'completed' || s === 'done' || s === 'ended') return 'finished';
  return 'draft';
}

export function normalizePointsPerGame(raw: unknown): 11 | 15 | 21 {
  const n = Number(raw);
  if (n === 11) return 11;
  if (n === 15) return 15;
  return 21;
}

export function toSafeNonNegInt(raw: unknown, fallback = 0): number {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

export function computeProgressPercent(finished: unknown, total: unknown): number {
  const done = toSafeNonNegInt(finished, 0);
  const all = toSafeNonNegInt(total, 0);
  if (all <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((done / all) * 100)));
}

export function parseTimestampMs(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return raw < 1e12 ? Math.floor(raw * 1000) : Math.floor(raw);
  }
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof raw === 'object' && raw !== null) {
    const rec = raw as Record<string, unknown>;
    if ('$date' in rec) return parseTimestampMs(rec.$date);
    if ('time' in rec) return parseTimestampMs(rec.time);
    if ('seconds' in rec) return parseTimestampMs(rec.seconds);
    if ('_seconds' in rec) return parseTimestampMs(rec._seconds);
    return 0;
  }
  const str = String(raw).trim();
  if (!str) return 0;
  if (/^\d+(?:\.\d+)?$/.test(str)) return parseTimestampMs(Number(str));
  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) return parsed;
  const safariParsed = Date.parse(str.replace(/-/g, '/'));
  return Number.isFinite(safariParsed) ? safariParsed : 0;
}

export function formatRelativeTimeLabel(
  timestampMs: number,
  status: 'draft' | 'running' | 'finished',
  nowMs: number = Date.now()
): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) {
    return status === 'finished' ? '已完赛' : '近期更新';
  }
  const diffMs = nowMs - timestampMs;
  const d = new Date(timestampMs);
  if (!Number.isFinite(d.getTime())) {
    return status === 'finished' ? '已完赛' : '近期更新';
  }
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');

  if (status === 'finished') {
    return `${mm}-${dd} 已完赛`;
  }
  if (diffMs >= 0 && diffMs < 5 * 60 * 1000) {
    return '刚刚更新';
  }
  if (diffMs >= 0 && diffMs < 60 * 60 * 1000) {
    return `${Math.max(1, Math.floor(diffMs / 60000))} 分钟前`;
  }

  const nowDate = new Date(nowMs);
  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

  if (timestampMs >= startOfToday) {
    return `今天 ${hh}:${mi}`;
  }
  if (timestampMs >= startOfYesterday) {
    return `昨天 ${hh}:${mi}`;
  }
  return `${mm}-${dd} ${hh}:${mi}`;
}

function pickNonEmpty(...vals: unknown[]): string {
  for (const val of vals) {
    if (val === null || val === undefined) continue;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed) return trimmed;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
  }
  return '';
}

function normalizeNameKey(name: string): string {
  return name.trim().toLowerCase();
}

function buildLegacyNameId(nameKey: string): string {
  return `legacy_p_${nameKey}`;
}

function isPlaceholderPlayerId(id: string): boolean {
  return (
    id.startsWith('__empty_slot') ||
    id.startsWith('__slot_') ||
    id.endsWith('__single_pad')
  );
}

function normalizeGender(raw: unknown): PlayerGender {
  const g = String(raw || '').trim().toLowerCase();
  if (g === 'male' || g === 'm' || g === '男') return 'male';
  if (g === 'female' || g === 'f' || g === '女') return 'female';
  return 'unknown';
}

function normalizeSquad(raw: unknown, fallbackIdx: number): PlayerSquad {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'A' || s === 'RED' || s === '红' || s === '红队') return 'A';
  if (s === 'B' || s === 'BLUE' || s === '蓝' || s === '蓝队') return 'B';
  return fallbackIdx % 2 === 0 ? 'A' : 'B';
}

function safePlayerName(raw: Record<string, unknown>, fallbackIdx: number): string {
  const candidate = pickNonEmpty(raw.name, raw.nickName, raw.nickname, raw.displayName);
  if (candidate) return candidate;
  return `球友${fallbackIdx + 1}`;
}

function safePlayerAvatar(raw: Record<string, unknown>): string | undefined {
  const candidate = pickNonEmpty(raw.avatar, raw.avatarUrl);
  return candidate || undefined;
}

export function normalizeCloudPlayers(rawPlayers: unknown): NormalizedRosterPlayer[] {
  if (!Array.isArray(rawPlayers)) return [];
  const result: NormalizedRosterPlayer[] = [];
  const seenIds = new Set<string>();

  rawPlayers.forEach((item, idx) => {
    if (typeof item === 'string') {
      const id = item.trim();
      if (!id || seenIds.has(id)) return;
      seenIds.add(id);
      result.push({
        id,
        name: `球友${result.length + 1}`,
        gender: 'unknown',
        squad: idx % 2 === 0 ? 'A' : 'B'
      });
      return;
    }
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const explicitId = pickNonEmpty(rec.id, rec.playerId, rec._id);
    const id = explicitId || `p_${idx + 1}`;
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    const avatar = safePlayerAvatar(rec);
    const player: NormalizedRosterPlayer = {
      id,
      name: safePlayerName(rec, result.length),
      gender: normalizeGender(rec.gender),
      squad: normalizeSquad(rec.squad, result.length)
    };
    if (avatar) {
      player.avatar = avatar;
    }
    result.push(player);
  });

  return result;
}

function extractPlayersFromRounds(rawRounds: unknown): NormalizedRosterPlayer[] {
  if (!Array.isArray(rawRounds)) return [];
  const result: NormalizedRosterPlayer[] = [];
  const seenIds = new Set<string>();
  const seenNameToId = new Map<string, string>();
  let fallbackSeq = 0;

  const consumeEntry = (entry: unknown): void => {
    if (typeof entry === 'string') {
      const id = entry.trim();
      if (!id || isPlaceholderPlayerId(id) || seenIds.has(id)) return;
      seenIds.add(id);
      result.push({
        id,
        name: `球友${result.length + 1}`,
        gender: 'unknown',
        squad: result.length % 2 === 0 ? 'A' : 'B'
      });
      return;
    }
    if (!entry || typeof entry !== 'object') return;
    const rec = entry as Record<string, unknown>;
    const explicitId = pickNonEmpty(rec.id, rec.playerId, rec._id);
    const rawName = pickNonEmpty(rec.name, rec.nickName, rec.nickname, rec.displayName);
    const nameKey = rawName ? normalizeNameKey(rawName) : '';

    let id = '';
    if (explicitId) {
      if (isPlaceholderPlayerId(explicitId) || seenIds.has(explicitId)) return;
      id = explicitId;
    } else if (nameKey) {
      if (seenNameToId.has(nameKey)) return;
      id = buildLegacyNameId(nameKey);
      if (seenIds.has(id)) return;
    } else {
      do {
        fallbackSeq += 1;
        id = `tp_${fallbackSeq}`;
      } while (seenIds.has(id));
    }

    seenIds.add(id);
    if (nameKey && !seenNameToId.has(nameKey)) {
      seenNameToId.set(nameKey, id);
    }

    const avatar = safePlayerAvatar(rec);
    const player: NormalizedRosterPlayer = {
      id,
      name: rawName || `球友${result.length + 1}`,
      gender: normalizeGender(rec.gender),
      squad: normalizeSquad(rec.squad, result.length)
    };
    if (avatar) {
      player.avatar = avatar;
    }
    result.push(player);
  };

  for (const rawRound of rawRounds) {
    if (!rawRound || typeof rawRound !== 'object') continue;
    const roundMatches = (rawRound as Record<string, unknown>).matches;
    if (!Array.isArray(roundMatches)) continue;
    for (const rawMatch of roundMatches) {
      if (!rawMatch || typeof rawMatch !== 'object') continue;
      const mRec = rawMatch as Record<string, unknown>;
      if (Array.isArray(mRec.teamA)) {
        for (const entry of mRec.teamA) consumeEntry(entry);
      }
      if (Array.isArray(mRec.teamB)) {
        for (const entry of mRec.teamB) consumeEntry(entry);
      }
    }
  }

  return result;
}

function resolveDocPlayers(
  doc: Record<string, unknown>,
  fallbackPlayers?: unknown
): NormalizedRosterPlayer[] {
  const primary = normalizeCloudPlayers(doc.players ?? fallbackPlayers);
  if (primary.length > 0) return primary;
  const fromRounds = extractPlayersFromRounds(doc.rounds);
  if (fromRounds.length > 0) return fromRounds;
  if (Array.isArray(doc.playerIds) && doc.playerIds.length > 0) {
    return normalizeCloudPlayers(doc.playerIds);
  }
  return [];
}

function resolveTeamPlayers(
  rawTeam: unknown,
  playerMap: Map<string, RosterPlayer>,
  playerByNameMap: Map<string, RosterPlayer>,
  fallbackSeq: { value: number },
  syntheticByName: Map<string, RosterPlayer>
): RosterPlayer[] {
  if (!Array.isArray(rawTeam)) return [];
  const resolved: RosterPlayer[] = [];

  rawTeam.forEach((entry, idx) => {
    if (typeof entry === 'string') {
      const id = entry.trim();
      if (!id) return;
      const found = playerMap.get(id);
      if (found) {
        resolved.push(found);
      } else {
        const created: RosterPlayer = {
          id,
          name: `球友${idx + 1}`,
          gender: 'unknown',
          squad: 'A'
        };
        playerMap.set(id, created);
        resolved.push(created);
      }
      return;
    }
    if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>;
      const explicitId = pickNonEmpty(rec.id, rec.playerId, rec._id);
      const rawName = pickNonEmpty(rec.name, rec.nickName, rec.nickname, rec.displayName);
      const nameKey = rawName ? normalizeNameKey(rawName) : '';

      if (explicitId) {
        const found = playerMap.get(explicitId);
        if (found) {
          resolved.push(found);
          return;
        }
        const created: RosterPlayer = {
          id: explicitId,
          name: rawName || `球友${idx + 1}`,
          gender: normalizeGender(rec.gender),
          squad: normalizeSquad(rec.squad, idx)
        };
        playerMap.set(explicitId, created);
        if (nameKey && !playerByNameMap.has(nameKey)) {
          playerByNameMap.set(nameKey, created);
        }
        resolved.push(created);
        return;
      }

      if (nameKey) {
        const byName = playerByNameMap.get(nameKey) || syntheticByName.get(nameKey);
        if (byName) {
          resolved.push(byName);
          return;
        }
        let synthId = buildLegacyNameId(nameKey);
        if (playerMap.has(synthId)) {
          let suffix = 2;
          while (playerMap.has(`${synthId}_${suffix}`)) {
            suffix += 1;
          }
          synthId = `${synthId}_${suffix}`;
        }
        const created: RosterPlayer = {
          id: synthId,
          name: rawName,
          gender: normalizeGender(rec.gender),
          squad: normalizeSquad(rec.squad, fallbackSeq.value)
        };
        playerMap.set(synthId, created);
        playerByNameMap.set(nameKey, created);
        syntheticByName.set(nameKey, created);
        resolved.push(created);
        return;
      }

      let synthId = '';
      do {
        fallbackSeq.value += 1;
        synthId = `tp_${fallbackSeq.value}`;
      } while (playerMap.has(synthId));
      const created: RosterPlayer = {
        id: synthId,
        name: `球友${fallbackSeq.value}`,
        gender: normalizeGender(rec.gender),
        squad: normalizeSquad(rec.squad, fallbackSeq.value - 1)
      };
      playerMap.set(synthId, created);
      resolved.push(created);
    }
  });

  return resolved;
}

const EMPTY_SLOT_PLAYER: RosterPlayer = {
  id: '__empty_slot__',
  name: '',
  gender: 'unknown',
  squad: 'A'
};

function toPlayerPair(list: RosterPlayer[]): [RosterPlayer, RosterPlayer] {
  const first = list[0] || { ...EMPTY_SLOT_PLAYER, id: '__slot_0__' };
  const second = list[1] || { ...EMPTY_SLOT_PLAYER, id: `${first.id}__single_pad` };
  return [first, second];
}

function pickDefinedScore(...candidates: unknown[]): number {
  for (const val of candidates) {
    if (val === null || val === undefined) continue;
    if (typeof val === 'string' && val.trim() === '') continue;
    const n = Number(val);
    if (Number.isFinite(n) && n >= 0) {
      return Math.floor(n);
    }
  }
  return 0;
}

function extractMatchScores(match: Record<string, unknown>): { scoreA: number; scoreB: number } {
  const scoreObj =
    match.score && typeof match.score === 'object' && !Array.isArray(match.score)
      ? (match.score as Record<string, unknown>)
      : null;
  const scoresArr = Array.isArray(match.scores) ? match.scores : null;

  const scoreA = pickDefinedScore(
    match.scoreA,
    scoreObj?.teamA,
    scoreObj?.a,
    scoreObj?.left,
    match.teamAScore,
    match.teamAScore1,
    scoresArr ? scoresArr[0] : undefined,
    match.a,
    match.left
  );
  const scoreB = pickDefinedScore(
    match.scoreB,
    scoreObj?.teamB,
    scoreObj?.b,
    scoreObj?.right,
    match.teamBScore,
    match.teamBScore1,
    scoresArr ? scoresArr[1] : undefined,
    match.b,
    match.right
  );

  return { scoreA, scoreB };
}

function parseExplicitRoundIndex(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) return null;
  return n;
}

export function normalizeCloudRoundsToMatches(
  rawRounds: unknown,
  players: RosterPlayer[],
  tournamentStatus: 'draft' | 'running' | 'finished' = 'running'
): DoublesMatch[] {
  if (!Array.isArray(rawRounds)) return [];
  const playerMap = new Map<string, RosterPlayer>();
  const playerByNameMap = new Map<string, RosterPlayer>();
  for (const p of players) {
    playerMap.set(p.id, p);
    const nameKey = normalizeNameKey(p.name);
    if (nameKey && !playerByNameMap.has(nameKey)) {
      playerByNameMap.set(nameKey, p);
    }
  }
  const fallbackSeq = { value: 0 };
  const syntheticByName = new Map<string, RosterPlayer>();

  const explicitIndices: number[] = [];
  for (const rawRound of rawRounds) {
    if (!rawRound || typeof rawRound !== 'object') continue;
    const parsed = parseExplicitRoundIndex((rawRound as Record<string, unknown>).roundIndex);
    if (parsed !== null) explicitIndices.push(parsed);
  }
  const isZeroBased = explicitIndices.length === 0 || Math.min(...explicitIndices) === 0;

  const matches: DoublesMatch[] = [];

  rawRounds.forEach((rawRound, rIdx) => {
    if (!rawRound || typeof rawRound !== 'object') return;
    const roundRec = rawRound as Record<string, unknown>;
    const explicitRoundIndex = parseExplicitRoundIndex(roundRec.roundIndex);
    const cloudRoundIndex =
      explicitRoundIndex !== null ? explicitRoundIndex : isZeroBased ? rIdx : rIdx + 1;
    const displayRound = isZeroBased ? cloudRoundIndex + 1 : Math.max(1, cloudRoundIndex);
    const roundMatches = Array.isArray(roundRec.matches) ? roundRec.matches : [];

    roundMatches.forEach((rawMatch, mIdx) => {
      if (!rawMatch || typeof rawMatch !== 'object') return;
      const mRec = rawMatch as Record<string, unknown>;
      const explicitMatchIndex = parseExplicitRoundIndex(mRec.matchIndex);
      const cloudMatchIndex = explicitMatchIndex !== null ? explicitMatchIndex : mIdx;
      const court = Math.max(1, toSafeNonNegInt(mRec.court ?? mRec.courtNo, mIdx + 1));
      const { scoreA, scoreB } = extractMatchScores(mRec);
      const rawStatus = String(mRec.status || '').trim().toLowerCase();

      let status: 'pending' | 'playing' | 'finished' | 'canceled' = 'pending';
      if (rawStatus === 'canceled' || rawStatus === 'cancelled') {
        status = 'canceled';
      } else if (rawStatus === 'finished' || rawStatus === 'completed' || rawStatus === 'done') {
        status = 'finished';
      } else if (rawStatus === 'playing' || rawStatus === 'ongoing') {
        status = 'playing';
      } else if (scoreA > 0 || scoreB > 0) {
        status = tournamentStatus === 'finished' ? 'finished' : 'playing';
      }

      const teamAList = resolveTeamPlayers(
        mRec.teamA,
        playerMap,
        playerByNameMap,
        fallbackSeq,
        syntheticByName
      );
      const teamBList = resolveTeamPlayers(
        mRec.teamB,
        playerMap,
        playerByNameMap,
        fallbackSeq,
        syntheticByName
      );

      matches.push({
        id: pickNonEmpty(mRec.id) || `cloud_r${cloudRoundIndex}_m${cloudMatchIndex}`,
        round: displayRound,
        court,
        cloudRoundIndex,
        cloudMatchIndex,
        teamA: toPlayerPair(teamAList),
        teamB: toPlayerPair(teamBList),
        scoreA,
        scoreB,
        status
      });
    });
  });

  return matches;
}

export function normalizeTournamentSummary(
  rawItem: Record<string, unknown>,
  fullDoc?: Record<string, unknown> | null,
  nowMs: number = Date.now()
): NormalizedTournamentSummary {
  const doc = fullDoc || {};
  const id = pickNonEmpty(rawItem.id, rawItem._id, doc._id, doc.id);
  const modeInfo = normalizeMode(doc.mode ?? rawItem.mode);
  const status = normalizeStatus(doc.status ?? rawItem.status);
  const name = pickNonEmpty(doc.name, rawItem.name, modeInfo.modeLabel, '羽球赛事');

  const players = resolveDocPlayers(doc, rawItem.players);
  const docMatches = normalizeCloudRoundsToMatches(doc.rounds, players, status);

  const playerCount =
    players.length > 0
      ? players.length
      : toSafeNonNegInt(rawItem.playerCount ?? doc.playerCount ?? (Array.isArray(doc.playerIds) ? doc.playerIds.length : 0), 0);

  const finishedFromRounds = docMatches.filter((m) => m.status === 'finished').length;
  const totalFromRounds = docMatches.length;

  const finishedMatches =
    totalFromRounds > 0
      ? finishedFromRounds
      : toSafeNonNegInt(rawItem.finishedMatches ?? rawItem.completedMatches ?? doc.completedMatches, 0);

  const totalMatches =
    totalFromRounds > 0
      ? totalFromRounds
      : toSafeNonNegInt(rawItem.totalMatches ?? doc.totalMatches, 0);

  const rawCourts = doc.courts ?? doc.courtCount ?? rawItem.courtCount ?? rawItem.courts;
  const courtCount = toSafeNonNegInt(rawCourts, 0);

  const updatedAtMs =
    parseTimestampMs(doc.updatedAt) ||
    parseTimestampMs(doc.updatedAtTs) ||
    parseTimestampMs(rawItem.updatedAt) ||
    parseTimestampMs(rawItem.updatedAtTs) ||
    parseTimestampMs(doc.finishedAt) ||
    parseTimestampMs(doc.createdAt) ||
    0;

  const updatedAtLabel =
    pickNonEmpty(rawItem.updatedAtLabel) ||
    formatRelativeTimeLabel(updatedAtMs, status, nowMs);

  return {
    id,
    name,
    mode: modeInfo.mode,
    modeLabel: pickNonEmpty(rawItem.modeLabel) || modeInfo.modeLabel,
    status,
    playerCount,
    finishedMatches,
    totalMatches,
    courtCount,
    updatedAtMs,
    updatedAtLabel,
    players: players.map((p) => ({ id: p.id, name: p.name, gender: p.gender }))
  };
}

export function normalizeCloudDocToActiveState(
  doc: Record<string, unknown>,
  fallback?: Partial<NormalizedTournamentSummary>
): NormalizedActiveTournament {
  const id = pickNonEmpty(doc._id, doc.id, fallback?.id);
  const modeInfo = normalizeMode(doc.mode ?? fallback?.mode);
  const status = normalizeStatus(doc.status ?? fallback?.status);
  const name = pickNonEmpty(doc.name, fallback?.name, modeInfo.modeLabel, '羽球赛事');
  const players = resolveDocPlayers(doc);
  const matches = normalizeCloudRoundsToMatches(doc.rounds, players, status);

  const rules =
    doc.rules && typeof doc.rules === 'object' ? (doc.rules as Record<string, unknown>) : {};
  const pointsPerGame = normalizePointsPerGame(rules.pointsPerGame ?? doc.pointsPerGame);
  const rawCourts = toSafeNonNegInt(doc.courts ?? doc.courtCount ?? fallback?.courtCount, 0);
  const inferredCourts =
    matches.length > 0 ? matches.reduce((mx, m) => Math.max(mx, m.court), 1) : 1;
  const courtCount = Math.max(1, Math.min(10, rawCourts > 0 ? rawCourts : inferredCourts));

  const maxRound = matches.reduce((mx, m) => Math.max(mx, m.round), 0);
  const roundsCount = Math.max(1, maxRound || (Array.isArray(doc.rounds) ? doc.rounds.length : 4));
  const updatedAt =
    parseTimestampMs(doc.updatedAt) ||
    parseTimestampMs(doc.updatedAtTs) ||
    parseTimestampMs(doc.finishedAt) ||
    parseTimestampMs(doc.createdAt) ||
    Date.now();

  const creatorId = pickNonEmpty(doc.creatorId, doc._openid) || undefined;
  const coManagers = Array.isArray(doc.coManagers)
    ? doc.coManagers.map((x) => String(x || '').trim()).filter(Boolean)
    : undefined;
  const playerIds = Array.isArray(doc.playerIds)
    ? doc.playerIds.map((x) => String(x || '').trim()).filter(Boolean)
    : players.map((p) => p.id);
  const version =
    typeof doc.version === 'number' && Number.isFinite(doc.version) ? doc.version : undefined;

  return {
    id,
    cloudId: id,
    name,
    mode: modeInfo.mode,
    modeLabel: modeInfo.modeLabel,
    courtCount,
    roundsCount,
    pointsPerGame,
    preferMixedDoubles: true,
    status,
    syncStatus: 'synced',
    syncMessage: '已同步云端',
    players,
    matches,
    updatedAt,
    ...(creatorId ? { creatorId } : {}),
    ...(coManagers ? { coManagers } : {}),
    ...(playerIds.length > 0 ? { playerIds } : {}),
    ...(version !== undefined ? { version } : {}),
    isSingles: modeInfo.isSingles
  };
}

export function normalizeCloudDocToCompletedSnapshot(
  doc: Record<string, unknown>,
  nowMs: number = Date.now()
): CompletedTournamentSnapshot | null {
  const active = normalizeCloudDocToActiveState(doc);
  if (!active.id) return null;
  const finishedAt =
    parseTimestampMs(doc.finishedAt) ||
    parseTimestampMs(doc.updatedAt) ||
    parseTimestampMs(doc.updatedAtTs) ||
    parseTimestampMs(doc.createdAt) ||
    nowMs;
  return {
    id: active.id,
    name: active.name,
    mode: active.mode,
    modeLabel: active.modeLabel,
    courtCount: active.courtCount,
    pointsPerGame: active.pointsPerGame,
    finishedAt,
    updatedAtLabel: formatRelativeTimeLabel(finishedAt, 'finished', nowMs),
    players: active.players,
    matches: active.matches
  };
}
