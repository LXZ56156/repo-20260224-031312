import type { DoublesMatch } from './rotation';

export interface MomentumBarItem {
  side: 'A' | 'B';
  heightPct: number;
}

export interface MatchMomentumSummary {
  bars: MomentumBarItem[];
  streakSide: 'A' | 'B' | null;
  streakCount: number;
  isMatchPoint: boolean;
  serverSide: 'A' | 'B';
  serverScore: number;
  isEvenServe: boolean;
  scoreDiff: number;
}

const MAX_MOMENTUM_BARS = 10;

/**
 * 计算单场轻量势头波峰、连得计数、赛点与羽球偶右奇左发球区。
 * 纯函数，零平台依赖。
 */
export function computeMatchMomentum(
  match: Pick<DoublesMatch, 'scoreA' | 'scoreB' | 'status' | 'rallyHistory' | 'lastServer'>,
  pointsPerGame: 11 | 15 | 21 = 21
): MatchMomentumSummary {
  const history = Array.isArray(match.rallyHistory) ? match.rallyHistory : [];
  const slice = history.slice(-MAX_MOMENTUM_BARS);

  // 动态计算连续波峰高度（连得越多波峰越高，视觉更有层次）
  const bars: MomentumBarItem[] = [];
  let runCount = 0;
  let prevSide: 'A' | 'B' | null = null;
  for (const side of slice) {
    if (side === prevSide) {
      runCount += 1;
    } else {
      prevSide = side;
      runCount = 1;
    }
    const heightPct = Math.min(100, 48 + Math.min(runCount - 1, 3) * 18);
    bars.push({ side, heightPct });
  }

  let streakSide: 'A' | 'B' | null = null;
  let streakCount = 0;
  if (history.length > 0) {
    streakSide = history[history.length - 1];
    for (let i = history.length - 1; i >= 0; i -= 1) {
      if (history[i] === streakSide) streakCount += 1;
      else break;
    }
  }

  const maxScore = Math.max(match.scoreA, match.scoreB);
  const diffAbs = Math.abs(match.scoreA - match.scoreB);
  const isMatchPoint =
    match.status !== 'finished' &&
    maxScore >= pointsPerGame - 1 &&
    diffAbs >= 1;

  const serverSide: 'A' | 'B' =
    match.lastServer === 'A' || match.lastServer === 'B'
      ? match.lastServer
      : history.length > 0
      ? history[history.length - 1]
      : 'A';

  const serverScore = serverSide === 'A' ? match.scoreA : match.scoreB;
  const isEvenServe = serverScore % 2 === 0;

  return {
    bars,
    streakSide,
    streakCount,
    isMatchPoint,
    serverSide,
    serverScore,
    isEvenServe,
    scoreDiff: match.scoreA - match.scoreB
  };
}
