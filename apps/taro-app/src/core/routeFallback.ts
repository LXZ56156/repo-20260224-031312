export interface LegacyRedirectResult {
  url: string;
  matched: boolean;
}

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function toCleanString(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  return '';
}

function parseQueryString(search: string): Record<string, string> {
  const out: Record<string, string> = {};
  const clean = search.replace(/^\?/, '').trim();
  if (!clean) return out;
  for (const part of clean.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) {
      const key = safeDecode(part).trim();
      if (key) out[key] = '';
    } else {
      const key = safeDecode(part.slice(0, eqIdx)).trim();
      const value = safeDecode(part.slice(eqIdx + 1)).trim();
      if (key) out[key] = value;
    }
  }
  return out;
}

/**
 * 从页面参数或扫码 scene 中提取赛事 ID / shareCode。
 * 优先级：shareCode > tournamentId > tid > tournament_id > id > scene
 */
export function extractShareTournamentId(params?: Record<string, unknown>): string {
  if (!params || typeof params !== 'object') return '';

  const sanitize = (v: string): string => {
    const clean = v.trim();
    if (!clean || clean === 'undefined' || clean === 'null') return '';
    return clean;
  };

  const directKeys = ['shareCode', 'tournamentId', 'tid', 'tournament_id', 'id'] as const;
  for (const key of directKeys) {
    const raw = toCleanString(params[key]);
    if (raw) {
      const val = sanitize(safeDecode(raw));
      if (val) return val;
    }
  }

  const rawScene = toCleanString(params.scene);
  if (!rawScene) return '';

  let decodedScene = safeDecode(rawScene).trim();
  if (decodedScene.includes('%')) {
    const second = safeDecode(decodedScene).trim();
    if (second && second !== decodedScene) decodedScene = second;
  }
  decodedScene = sanitize(decodedScene);
  if (!decodedScene) return '';

  if (decodedScene.includes('=')) {
    const sceneQuery = parseQueryString(decodedScene);
    for (const key of directKeys) {
      if (sceneQuery[key]) {
        const val = sanitize(sceneQuery[key]);
        if (val) return val;
      }
    }
    return '';
  }

  return decodedScene;
}

/**
 * 将旧版（v6 及更早）小程序页面路径安全映射为 v7 有效路由，实现零 404。
 */
export function resolveLegacyPageRedirect(
  rawPath: string,
  query?: Record<string, unknown>
): LegacyRedirectResult {
  const raw = String(rawPath || '').trim();
  const [pathPart, searchPart = ''] = raw.split('?');
  const normalizedPath = pathPart.replace(/^\/+/, '').replace(/\/+$/, '');

  const mergedQuery: Record<string, unknown> = {
    ...parseQueryString(searchPart),
    ...(query || {})
  };
  const tid = extractShareTournamentId(mergedQuery);
  const encodedTid = tid ? encodeURIComponent(tid) : '';

  switch (normalizedPath) {
    case 'pages/share-entry/index':
      return {
        url: encodedTid
          ? `/pages/share-entry/index?tournamentId=${encodedTid}`
          : '/pages/home/index',
        matched: true
      };

    case 'pages/mine/index':
    case 'pages/preferences/index':
    case 'pages/feedback/index':
      return { url: '/pages/stats/index', matched: true };

    case 'pages/profile/index':
      return { url: '/pages/stats/index?editProfile=1', matched: true };

    case 'pages/create/index':
      return { url: '/pages/launch/index', matched: true };

    case 'pages/schedule/index':
      return {
        url: encodedTid ? `/pages/match/index?id=${encodedTid}` : '/pages/home/index',
        matched: true
      };

    case 'pages/ranking/index':
      return {
        url: encodedTid
          ? `/pages/match/index?id=${encodedTid}&tab=standings`
          : '/pages/home/index',
        matched: true
      };

    case 'pages/analytics/index':
      return {
        url: encodedTid
          ? `/pages/history-detail/index?id=${encodedTid}`
          : '/pages/home/index',
        matched: true
      };

    case 'pages/settings/index':
      return {
        url: encodedTid ? `/pages/lobby/index?id=${encodedTid}` : '/pages/home/index',
        matched: true
      };

    case 'pages/lobby/index':
      return {
        url: encodedTid ? `/pages/lobby/index?id=${encodedTid}` : '/pages/lobby/index',
        matched: true
      };

    case 'pages/match/index': {
      const tab = toCleanString(mergedQuery.tab);
      const parts: string[] = [];
      if (encodedTid) parts.push(`id=${encodedTid}`);
      if (tab) parts.push(`tab=${encodeURIComponent(tab)}`);
      return {
        url: parts.length > 0 ? `/pages/match/index?${parts.join('&')}` : '/pages/match/index',
        matched: true
      };
    }

    case 'pages/water/index':
      return {
        url: encodedTid ? `/pages/water/index?id=${encodedTid}` : '/pages/water/index',
        matched: true
      };

    case 'pages/home/index':
      return { url: '/pages/home/index', matched: true };

    case 'pages/launch/index':
      return { url: '/pages/launch/index', matched: true };

    case 'pages/stats/index': {
      const editProfile = toCleanString(mergedQuery.editProfile);
      return {
        url: editProfile ? `/pages/stats/index?editProfile=${encodeURIComponent(editProfile)}` : '/pages/stats/index',
        matched: true
      };
    }

    case 'pages/history-detail/index':
      return {
        url: encodedTid
          ? `/pages/history-detail/index?id=${encodedTid}`
          : '/pages/home/index',
        matched: true
      };

    default:
      return { url: '/pages/home/index', matched: false };
  }
}
