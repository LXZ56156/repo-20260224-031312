export interface SharePayload {
  title: string;
  path: string;
  timelineQuery: string;
}

export interface TournamentSharePayload extends SharePayload {
  shareable: boolean;
}

/**
 * 判断赛事 ID 是否为可分享的云端 ID（排除空值与本地/Mock 临时 ID）。
 */
export function isShareableCloudId(id?: string): boolean {
  const clean = String(id || '').trim();
  if (!clean || clean === 'undefined' || clean === 'null') return false;
  if (/^(mock_|t_|local_)/i.test(clean)) return false;
  return true;
}

/**
 * 构造赛事转发与朋友圈分享参数。
 */
export function buildTournamentSharePayload(opts: {
  cloudId?: string;
  title?: string;
  status?: 'draft' | 'running' | 'finished';
  playerCount?: number;
}): TournamentSharePayload {
  const cloudId = String(opts.cloudId || '').trim();
  const shareable = isShareableCloudId(cloudId);
  const cleanTitle = String(opts.title || '').trim() || '羽球球局';
  const countSuffix =
    typeof opts.playerCount === 'number' && opts.playerCount > 0
      ? `（${opts.playerCount}人）`
      : '';

  let title: string;
  if (opts.status === 'finished') {
    title = `【战报】${cleanTitle} 已完赛，快来查看排名`;
  } else if (opts.status === 'running') {
    title = `${cleanTitle}${countSuffix} 激战中，点击围观记分`;
  } else {
    title = `邀请加入「${cleanTitle}」${countSuffix}`;
  }

  if (shareable) {
    const encoded = encodeURIComponent(cloudId);
    return {
      title,
      path: `/pages/share-entry/index?tournamentId=${encoded}`,
      timelineQuery: `tournamentId=${encoded}`,
      shareable: true
    };
  }

  return {
    title,
    path: '/pages/home/index',
    timelineQuery: '',
    shareable: false
  };
}

/**
 * 按底部 Tab 构造默认的小程序转发参数。
 */
export function buildDefaultAppSharePayload(tabIndex?: number): SharePayload {
  if (tabIndex === 1) {
    return {
      title: '羽球轮转排阵 · 一键组局、混双均衡、实时计分',
      path: '/pages/home/index',
      timelineQuery: ''
    };
  }
  if (tabIndex === 2) {
    return {
      title: '羽球个人战绩 · 胜率走势与搭档默契一目了然',
      path: '/pages/home/index',
      timelineQuery: ''
    };
  }
  return {
    title: '羽球开局 · 多人轮转排阵与实时记分',
    path: '/pages/home/index',
    timelineQuery: ''
  };
}
