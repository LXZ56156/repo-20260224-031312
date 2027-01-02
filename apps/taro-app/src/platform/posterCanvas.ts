import Taro from '@tarojs/taro';
import type {
  PosterPodiumEntry,
  PosterRowEntry,
  TournamentPosterData
} from '@/core/posterModel';
import { COLORS } from '../theme/tokens';

/** Canvas 战报专用辅助色（不在全局 COLORS Token 内，保持与既有出图视觉一致） */
const POSTER_ACCENTS = {
  podiumBronze: '#B45309',
  genderMaleDot: '#0EA5E9',
  genderFemaleDot: '#F43F5E'
} as const;

export interface PosterRenderOptions {
  fallbackCanvasId?: string;
}

export interface PosterRenderResult {
  ok: boolean;
  dataUrl?: string;
  isTempFile?: boolean;
  reason?: string;
}

export interface PosterSaveResult {
  ok: boolean;
  longPressHint?: boolean;
  message?: string;
  reason?: string;
  code?: 'PRIVACY_DENIED' | 'AUTH_DENIED' | 'CANCELLED' | 'FAILED';
}

type ExtendedPodiumEntry = PosterPodiumEntry & { rankLabel?: string };
type ExtendedRowEntry = PosterRowEntry & { rankLabel?: string };

interface PosterGradient {
  addColorStop(offset: number, color: string): void;
}

interface PosterCanvasContext {
  fillStyle: string | PosterGradient;
  strokeStyle: string | PosterGradient;
  lineWidth: number;
  font: string;
  textAlign: string;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  save(): void;
  restore(): void;
  scale?(x: number, y: number): void;
  clearRect?(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  closePath(): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): PosterGradient;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number
  ): PosterGradient;
}

interface WeappCanvasNodeLike {
  width: number;
  height: number;
  getContext(type: '2d'): PosterCanvasContext | null;
}

interface WeappCanvasFieldResult {
  node?: WeappCanvasNodeLike;
  width?: number;
  height?: number;
}

interface WeappErrorLike {
  errMsg?: string;
  errno?: number;
  message?: string;
}

const EMPTY_ROWS_BODY_HEIGHT = 96;

function extractWeappError(err: unknown): { errMsg: string; errno?: number } {
  if (!err || typeof err !== 'object') {
    return { errMsg: typeof err === 'string' ? err : '' };
  }
  const obj = err as WeappErrorLike;
  return {
    errMsg: String(obj.errMsg || obj.message || ''),
    errno: typeof obj.errno === 'number' ? obj.errno : undefined
  };
}

function drawRoundedRect(
  ctx: PosterCanvasContext,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawElevatedCard(
  ctx: PosterCanvasContext,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  strokeColor: string = COLORS.court.line,
  lineWidth = 1.5
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(17, 19, 21, 0.05)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = COLORS.court.surface;
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function truncateText(ctx: PosterCanvasContext, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > maxWidth) {
    chars.pop();
  }
  return `${chars.join('')}…`;
}

function computePosterDimensions(data: TournamentPosterData): {
  width: number;
  height: number;
  tableH: number;
  podiumHeight: number;
} {
  const width = 750;
  const hasSquad = Boolean(data.squadBanner);
  const podiumCount = Math.min(3, data.podium.length);
  const podiumHeight = podiumCount === 0 ? 0 : podiumCount >= 3 ? 222 : 208;
  const omittedCount = Math.max(0, data.omittedCount || 0);
  const extraOmittedH = data.rows.length > 0 && omittedCount > 0 ? 56 : 0;
  const rowsBodyH =
    data.rows.length === 0 ? EMPTY_ROWS_BODY_HEIGHT : data.rows.length * 64;
  const tableH = 74 + rowsBodyH + extraOmittedH + 16;
  const height = 36 + 192 + 22 + (hasSquad ? 80 : 0) + podiumHeight + tableH + 92;
  return { width, height, tableH, podiumHeight };
}

function drawPosterToContext(
  ctx: PosterCanvasContext,
  width: number,
  height: number,
  data: TournamentPosterData
): void {
  const fontSans = '"PingFang SC", "Microsoft YaHei", sans-serif';

  // Apple 瓷釉浅色底板
  ctx.fillStyle = COLORS.court.bg;
  ctx.fillRect(0, 0, width, height);

  // 顶部 Hero 丝缎白卡片 + 右上角极微晨雾翡翠径向光晕
  const heroX = 36;
  const heroY = 36;
  const heroW = width - 72;
  const heroH = 192;
  drawElevatedCard(ctx, heroX, heroY, heroW, heroH, 28, COLORS.court.line, 1.5);

  ctx.save();
  drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 28);
  ctx.clip();
  const glow = ctx.createRadialGradient(
    heroX + heroW - 44,
    heroY + 24,
    12,
    heroX + heroW - 44,
    heroY + 24,
    290
  );
  glow.addColorStop(0, 'rgba(16, 185, 107, 0.09)');
  glow.addColorStop(1, 'rgba(16, 185, 107, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(heroX, heroY, heroW, heroH);
  ctx.restore();

  // 顶部翡翠焦点徽章
  ctx.beginPath();
  ctx.arc(heroX + 36, heroY + 46, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.brand[500];
  ctx.fill();

  ctx.fillStyle = COLORS.brand[500];
  ctx.font = `700 22px ${fontSans}`;
  ctx.fillText('羽球双打战报', heroX + 52, heroY + 54);

  // 主标题
  ctx.fillStyle = COLORS.court.ink;
  ctx.font = `800 36px ${fontSans}`;
  ctx.fillText(truncateText(ctx, data.title, heroW - 64), heroX + 32, heroY + 112);

  // 副标题与统计摘要（严格截断防止右侧溢出）
  ctx.fillStyle = COLORS.court.muted;
  ctx.font = `500 23px ${fontSans}`;
  const metaLine = `${data.subtitle} · ${data.statsLine}`;
  ctx.fillText(truncateText(ctx, metaLine, heroW - 64), heroX + 32, heroY + 156);

  let cursorY = heroY + heroH + 22;

  // 可选小队对抗横幅
  if (data.squadBanner) {
    drawElevatedCard(ctx, 36, cursorY, heroW, 60, 18, COLORS.court.line, 1.5);
    ctx.fillStyle = COLORS.court.ink;
    ctx.font = `700 23px ${fontSans}`;
    ctx.textAlign = 'center';
    ctx.fillText(truncateText(ctx, data.squadBanner, heroW - 48), width / 2, cursorY + 38);
    ctx.textAlign = 'left';
    cursorY += 80;
  }

  // 领奖台：>=3 人采用 2-1-3 阶梯式，1~2 人对称居中，0 人直接跳过紧凑衔接战绩表
  const podiumEntries = data.podium.slice(0, 3) as ExtendedPodiumEntry[];
  if (podiumEntries.length > 0) {
    const isThreeStep = podiumEntries.length >= 3;
    const ordered: ExtendedPodiumEntry[] = isThreeStep
      ? [podiumEntries[1], podiumEntries[0], podiumEntries[2]]
      : podiumEntries;
    const cardW = isThreeStep ? 214 : 260;
    const cardGap = isThreeStep ? 18 : 24;
    const totalPodiumW = ordered.length * cardW + (ordered.length - 1) * cardGap;
    const startX = Math.round((width - totalPodiumW) / 2);
    const podiumBaseY = cursorY;

    ordered.forEach((entry, slotIdx) => {
      const isChampion = entry.rank === 1;
      const isCenterLift = isThreeStep && slotIdx === 1;
      const topOffset = isThreeStep ? (isCenterLift ? 0 : 20) : 0;
      const cardH = isThreeStep ? (isCenterLift ? 198 : 178) : 184;
      const x = startX + slotIdx * (cardW + cardGap);
      const y = podiumBaseY + topOffset;

      drawElevatedCard(
        ctx,
        x,
        y,
        cardW,
        cardH,
        24,
        isChampion ? 'rgba(16, 185, 107, 0.45)' : COLORS.court.line,
        isChampion ? 2 : 1.5
      );

      // 冠军顶部极微翡翠光晕
      if (isChampion) {
        ctx.save();
        drawRoundedRect(ctx, x, y, cardW, cardH, 24);
        ctx.clip();
        const champGlow = ctx.createRadialGradient(
          x + cardW / 2,
          y + 12,
          8,
          x + cardW / 2,
          y + 12,
          140
        );
        champGlow.addColorStop(0, 'rgba(16, 185, 107, 0.11)');
        champGlow.addColorStop(1, 'rgba(16, 185, 107, 0)');
        ctx.fillStyle = champGlow;
        ctx.fillRect(x, y, cardW, cardH);
        ctx.restore();
      }

      const cx = x + cardW / 2;
      ctx.textAlign = 'center';

      // 名次徽章（兼容并列名次 rankLabel）
      const badgeLabel = entry.badge || entry.rankLabel || `#${entry.rank}`;
      ctx.fillStyle =
        entry.rank === 1
          ? COLORS.brand[500]
          : entry.rank === 2
          ? COLORS.court.muted
          : POSTER_ACCENTS.podiumBronze;
      ctx.font = `700 22px ${fontSans}`;
      ctx.fillText(truncateText(ctx, badgeLabel, cardW - 24), cx, y + 46);

      // 选手名称
      ctx.fillStyle = COLORS.court.ink;
      ctx.font = `800 ${isChampion ? 30 : 28}px ${fontSans}`;
      ctx.fillText(truncateText(ctx, entry.name, cardW - 26), cx, y + (isCenterLift ? 104 : 96));

      // 战绩与净胜分
      ctx.fillStyle = COLORS.court.muted;
      ctx.font = `600 21px ${fontSans}`;
      ctx.fillText(
        truncateText(ctx, `${entry.recordLabel} (${entry.diffLabel})`, cardW - 22),
        cx,
        y + (isCenterLift ? 152 : 142)
      );
      ctx.textAlign = 'left';
    });

    cursorY = podiumBaseY + (isThreeStep ? 222 : 208);
  }

  // 排行实白圆角卡片
  const omittedCount = Math.max(0, data.omittedCount || 0);
  const totalPlayers = data.totalPlayers || data.rows.length;
  const { tableH } = computePosterDimensions(data);
  drawElevatedCard(ctx, 36, cursorY, heroW, tableH, 26, COLORS.court.line, 1.5);

  ctx.fillStyle = COLORS.court.muted;
  ctx.font = `700 22px ${fontSans}`;
  ctx.fillText('排名', 68, cursorY + 48);
  ctx.fillText('球友', 162, cursorY + 48);
  ctx.textAlign = 'right';
  ctx.fillText('胜-负', 546, cursorY + 48);
  ctx.fillText('净胜分', 682, cursorY + 48);
  ctx.textAlign = 'left';

  ctx.strokeStyle = COLORS.court.bg;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, cursorY + 66);
  ctx.lineTo(686, cursorY + 66);
  ctx.stroke();

  if (data.rows.length === 0) {
    ctx.fillStyle = COLORS.court.placeholder;
    ctx.font = `600 24px ${fontSans}`;
    ctx.textAlign = 'center';
    ctx.fillText('暂无完赛排名数据', width / 2, cursorY + 124);
    ctx.textAlign = 'left';
  } else {
    (data.rows as ExtendedRowEntry[]).forEach((row, idx) => {
      const ry = cursorY + 114 + idx * 64;
      if (idx > 0) {
        ctx.strokeStyle = COLORS.court.bg;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(64, ry - 42);
        ctx.lineTo(686, ry - 42);
        ctx.stroke();
      }

      const rankText = row.rankLabel || `#${row.rank}`;
      ctx.fillStyle =
        row.rank === 1
          ? COLORS.brand[500]
          : row.rank <= 3
          ? COLORS.accent.gold
          : COLORS.court.muted;
      ctx.font = `800 ${rankText.length > 3 ? 21 : 24}px ${fontSans}`;
      ctx.fillText(truncateText(ctx, rankText, 86), 68, ry);

      // 性别圆点
      ctx.beginPath();
      ctx.arc(170, ry - 8, 6.5, 0, Math.PI * 2);
      ctx.fillStyle =
        row.gender === 'male'
          ? POSTER_ACCENTS.genderMaleDot
          : row.gender === 'female'
          ? POSTER_ACCENTS.genderFemaleDot
          : COLORS.court.placeholder;
      ctx.fill();

      ctx.fillStyle = COLORS.court.ink;
      ctx.font = `700 25px ${fontSans}`;
      ctx.fillText(truncateText(ctx, row.name, 264), 190, ry);

      ctx.textAlign = 'right';
      ctx.fillStyle = COLORS.court.ink;
      ctx.font = `700 24px ${fontSans}`;
      ctx.fillText(row.recordLabel, 546, ry);

      ctx.fillStyle = row.positive ? COLORS.brand[500] : COLORS.accent.rose;
      ctx.font = `800 24px ${fontSans}`;
      ctx.fillText(row.diffLabel, 682, ry);
      ctx.textAlign = 'left';
    });

    if (omittedCount > 0) {
      const noteY = cursorY + 74 + data.rows.length * 64 + 34;
      ctx.strokeStyle = COLORS.court.bg;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(64, noteY - 34);
      ctx.lineTo(686, noteY - 34);
      ctx.stroke();

      ctx.fillStyle = COLORS.court.muted;
      ctx.font = `600 22px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.fillText(`...等共 ${totalPlayers} 位球友参赛`, width / 2, noteY);
      ctx.textAlign = 'left';
    }
  }

  // 页脚
  ctx.fillStyle = COLORS.court.muted;
  ctx.font = `600 22px ${fontSans}`;
  ctx.textAlign = 'center';
  ctx.fillText(truncateText(ctx, data.footerNote, width - 96), width / 2, height - 38);
  ctx.textAlign = 'left';
}

function queryFallbackCanvasNode(canvasId: string): Promise<WeappCanvasNodeLike | null> {
  const cleanId = canvasId.replace(/^#/, '').trim();
  if (!cleanId) return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (node: WeappCanvasNodeLike | null) => {
      if (settled) return;
      settled = true;
      resolve(node);
    };
    const timer = setTimeout(() => finish(null), 1500);
    try {
      const query = Taro.createSelectorQuery();
      query
        .select(`#${cleanId}`)
        .fields({ node: true, size: true }, (res) => {
          clearTimeout(timer);
          const item = res as WeappCanvasFieldResult | null;
          finish(item?.node || null);
        })
        .exec();
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

async function renderViaWeappFallbackCanvas(
  fallbackCanvasId: string,
  width: number,
  height: number,
  data: TournamentPosterData
): Promise<PosterRenderResult> {
  try {
    const node = await queryFallbackCanvasNode(fallbackCanvasId);
    if (!node || typeof node.getContext !== 'function') {
      return { ok: false, reason: '未找到兜底画布节点，请稍后重试' };
    }
    const winInfo = typeof Taro.getWindowInfo === 'function' ? Taro.getWindowInfo() : null;
    const rawDpr =
      typeof winInfo?.pixelRatio === 'number' && Number.isFinite(winInfo.pixelRatio)
        ? winInfo.pixelRatio
        : 2;
    const dpr = Math.min(2, Math.max(1, rawDpr));

    node.width = Math.round(width * dpr);
    node.height = Math.round(height * dpr);
    const ctx = node.getContext('2d');
    if (!ctx) {
      return { ok: false, reason: '兜底画布上下文初始化失败，请稍后重试' };
    }
    if (typeof ctx.clearRect === 'function') {
      ctx.clearRect(0, 0, node.width, node.height);
    }
    ctx.save();
    if (typeof ctx.scale === 'function') {
      ctx.scale(dpr, dpr);
    }
    drawPosterToContext(ctx, width, height, data);
    ctx.restore();

    const exported = await Taro.canvasToTempFilePath({
      canvas: node as unknown as Taro.Canvas,
      width,
      height,
      destWidth: width,
      destHeight: height,
      fileType: 'png'
    });
    if (!exported?.tempFilePath) {
      return { ok: false, reason: '生成战报图片失败，请稍后重试' };
    }
    return { ok: true, dataUrl: exported.tempFilePath, isTempFile: true };
  } catch {
    return { ok: false, reason: '生成战报图片失败，请稍后重试' };
  }
}

export async function renderTournamentPosterPng(
  data: TournamentPosterData,
  options?: PosterRenderOptions
): Promise<PosterRenderResult> {
  const { width, height } = computePosterDimensions(data);

  if (process.env.TARO_ENV === 'h5') {
    if (typeof document === 'undefined') {
      return { ok: false, reason: '当前环境不支持 Canvas 绘图' };
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, reason: '当前浏览器不支持 Canvas 绘图' };
    }
    drawPosterToContext(ctx as unknown as PosterCanvasContext, width, height, data);
    try {
      return { ok: true, dataUrl: canvas.toDataURL('image/png'), isTempFile: false };
    } catch {
      return { ok: false, reason: '导出战报图片失败，请稍后重试' };
    }
  }

  // WeApp 端优先离屏画布，不支持或异常时自动降级页面 2D Canvas 节点
  try {
    if (typeof Taro.createOffscreenCanvas === 'function') {
      const offscreen = Taro.createOffscreenCanvas({
        type: '2d',
        width,
        height
      });
      const ctx = offscreen.getContext('2d') as unknown as PosterCanvasContext | null;
      if (ctx) {
        drawPosterToContext(ctx, width, height, data);
        const exported = await Taro.canvasToTempFilePath({
          canvas: offscreen as unknown as Taro.Canvas,
          width,
          height,
          destWidth: width,
          destHeight: height,
          fileType: 'png'
        });
        if (exported?.tempFilePath) {
          return { ok: true, dataUrl: exported.tempFilePath, isTempFile: true };
        }
      }
    }
  } catch {
    // fall through to fallback 2D canvas
  }

  if (options?.fallbackCanvasId) {
    return renderViaWeappFallbackCanvas(options.fallbackCanvasId, width, height, data);
  }

  return {
    ok: false,
    reason: '生成战报图片失败，请稍后重试'
  };
}

export const generatePosterImage = renderTournamentPosterPng;

function shouldUseLongPressSaveInH5(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = String(navigator.userAgent || '');
  const isWeChatBrowser = /MicroMessenger/i.test(ua);
  const isIosDevice =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  return isWeChatBrowser || isIosDevice;
}

export async function savePosterImage(
  posterUrl: string,
  filename: string
): Promise<PosterSaveResult> {
  if (!posterUrl) {
    return { ok: false, reason: '请先生成战报长图', code: 'FAILED' };
  }
  if (process.env.TARO_ENV === 'h5') {
    if (typeof document === 'undefined') {
      return { ok: false, reason: '当前环境不支持下载', code: 'FAILED' };
    }
    if (shouldUseLongPressSaveInH5()) {
      return {
        ok: true,
        longPressHint: true,
        message: '请长按上方战报图保存至相册'
      };
    }
    const link = document.createElement('a');
    link.href = posterUrl;
    link.download = filename.endsWith('.png') ? filename : `${filename}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return { ok: true };
  }

  try {
    await Taro.saveImageToPhotosAlbum({ filePath: posterUrl });
    return { ok: true };
  } catch (err) {
    const { errMsg, errno } = extractWeappError(err);
    if (/cancel/i.test(errMsg)) {
      return {
        ok: false,
        reason: '已取消保存',
        code: 'CANCELLED'
      };
    }
    if (errno === 104 || /privacy/i.test(errMsg)) {
      return {
        ok: false,
        reason: '请先同意小程序隐私保护指引后再保存相册',
        code: 'PRIVACY_DENIED'
      };
    }
    if (/auth deny|auth denied|authorize|permission denied/i.test(errMsg)) {
      return {
        ok: false,
        reason: '未开启相册写入权限，请在设置中授权',
        code: 'AUTH_DENIED'
      };
    }
    return {
      ok: false,
      reason: '保存相册失败，可长按上方图片直接保存',
      code: 'FAILED'
    };
  }
}
