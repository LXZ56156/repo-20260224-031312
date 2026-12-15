import Taro from '@tarojs/taro';
import type { TournamentPosterData } from '@/core/posterModel';

export interface PosterRenderResult {
  ok: boolean;
  dataUrl?: string;
  isTempFile?: boolean;
  reason?: string;
}

export interface PosterSaveResult {
  ok: boolean;
  reason?: string;
}

interface PosterGradient {
  addColorStop(offset: number, color: string): void;
}

interface PosterCanvasContext {
  fillStyle: string | PosterGradient;
  strokeStyle: string | PosterGradient;
  lineWidth: number;
  font: string;
  textAlign: string;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  closePath(): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  fill(): void;
  stroke(): void;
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

function truncateText(ctx: PosterCanvasContext, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawPosterToContext(
  ctx: PosterCanvasContext,
  width: number,
  height: number,
  data: TournamentPosterData
): void {
  // Deep court dark background
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#0B1324');
  bg.addColorStop(0.55, '#0F1C2E');
  bg.addColorStop(1, '#09111F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle emerald glow top-right
  const glow = ctx.createRadialGradient(640, 80, 20, 640, 80, 320);
  glow.addColorStop(0, 'rgba(16, 185, 129, 0.24)');
  glow.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, 420);

  const fontSans =
    '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';

  // Header badge
  ctx.fillStyle = '#34D399';
  ctx.font = `700 22px ${fontSans}`;
  ctx.fillText('MATCH REPORT · 羽球双打战报', 48, 72);

  // Title
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `800 38px ${fontSans}`;
  ctx.fillText(truncateText(ctx, data.title, 654), 48, 128);

  // Subtitle & stats
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 24px ${fontSans}`;
  ctx.fillText(`${data.subtitle}  ·  ${data.statsLine}`, 48, 170);

  let cursorY = 206;

  // Optional squad banner
  if (data.squadBanner) {
    drawRoundedRect(ctx, 48, cursorY, 654, 54, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
    ctx.fillStyle = '#F1F5F9';
    ctx.font = `700 24px ${fontSans}`;
    ctx.textAlign = 'center';
    ctx.fillText(truncateText(ctx, data.squadBanner, 610), width / 2, cursorY + 35);
    ctx.textAlign = 'left';
    cursorY += 72;
  }

  // Podium 3 cards
  const cardW = 204;
  const cardGap = 21;
  const podiumY = cursorY;
  data.podium.slice(0, 3).forEach((entry, idx) => {
    const x = 48 + idx * (cardW + cardGap);
    drawRoundedRect(ctx, x, podiumY, cardW, 178, 22);
    ctx.fillStyle = idx === 0 ? 'rgba(16, 185, 129, 0.20)' : 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.strokeStyle = idx === 0 ? 'rgba(52, 211, 153, 0.65)' : 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    const cx = x + cardW / 2;
    ctx.fillStyle = idx === 0 ? '#FBBF24' : '#94A3B8';
    ctx.font = `700 22px ${fontSans}`;
    ctx.fillText(entry.badge, cx, podiumY + 46);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 30px ${fontSans}`;
    ctx.fillText(truncateText(ctx, entry.name, cardW - 24), cx, podiumY + 100);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = `600 22px ${fontSans}`;
    ctx.fillText(`${entry.recordLabel} (${entry.diffLabel})`, cx, podiumY + 144);
    ctx.textAlign = 'left';
  });

  cursorY = podiumY + 210;

  // Standings panel
  const tableH = 74 + Math.max(1, data.rows.length) * 64 + 18;
  drawRoundedRect(ctx, 48, cursorY, 654, tableH, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  ctx.fillStyle = '#64748B';
  ctx.font = `700 22px ${fontSans}`;
  ctx.fillText('排名', 76, cursorY + 48);
  ctx.fillText('球友', 166, cursorY + 48);
  ctx.textAlign = 'right';
  ctx.fillText('胜-负', 540, cursorY + 48);
  ctx.fillText('净胜分', 674, cursorY + 48);
  ctx.textAlign = 'left';

  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, cursorY + 66);
  ctx.lineTo(678, cursorY + 66);
  ctx.stroke();

  data.rows.forEach((row, idx) => {
    const ry = cursorY + 114 + idx * 64;
    if (idx > 0) {
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(72, ry - 42);
      ctx.lineTo(678, ry - 42);
      ctx.stroke();
    }

    ctx.fillStyle = row.rank <= 3 ? '#D97706' : '#64748B';
    ctx.font = `800 24px ${fontSans}`;
    ctx.fillText(`#${row.rank}`, 76, ry);

    // Gender dot
    ctx.beginPath();
    ctx.arc(176, ry - 8, 7, 0, Math.PI * 2);
    ctx.fillStyle =
      row.gender === 'male' ? '#0EA5E9' : row.gender === 'female' ? '#F43F5E' : '#94A3B8';
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 26px ${fontSans}`;
    ctx.fillText(truncateText(ctx, row.name, 260), 196, ry);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 25px ${fontSans}`;
    ctx.fillText(row.recordLabel, 540, ry);

    ctx.fillStyle = row.positive ? '#059669' : '#E11D48';
    ctx.font = `800 25px ${fontSans}`;
    ctx.fillText(row.diffLabel, 674, ry);
    ctx.textAlign = 'left';
  });

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = `600 22px ${fontSans}`;
  ctx.textAlign = 'center';
  ctx.fillText(data.footerNote, width / 2, height - 42);
  ctx.textAlign = 'left';
}

export async function renderTournamentPosterPng(
  data: TournamentPosterData
): Promise<PosterRenderResult> {
  const width = 750;
  const rowCount = Math.max(1, data.rows.length);
  const hasSquad = Boolean(data.squadBanner);
  const height = 520 + (hasSquad ? 72 : 0) + rowCount * 64 + 110;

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
      return { ok: false, reason: '导出海报图片失败' };
    }
  }

  try {
    const offscreen = Taro.createOffscreenCanvas({
      type: '2d',
      width,
      height
    });
    const ctx = offscreen.getContext('2d') as unknown as PosterCanvasContext | null;
    if (!ctx) {
      return { ok: false, reason: '小程序离屏画布初始化失败' };
    }
    drawPosterToContext(ctx, width, height, data);
    const exported = await Taro.canvasToTempFilePath({
      canvas: offscreen as unknown as Taro.Canvas,
      width,
      height,
      destWidth: width,
      destHeight: height,
      fileType: 'png'
    });
    if (!exported?.tempFilePath) {
      return { ok: false, reason: '生成战报临时图片失败' };
    }
    return { ok: true, dataUrl: exported.tempFilePath, isTempFile: true };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : '生成战报图片失败，请稍后重试'
    };
  }
}

export async function savePosterImage(
  posterUrl: string,
  filename: string
): Promise<PosterSaveResult> {
  if (!posterUrl) {
    return { ok: false, reason: '请先生成战报长图' };
  }
  if (process.env.TARO_ENV === 'h5') {
    if (typeof document === 'undefined') {
      return { ok: false, reason: '当前环境不支持下载' };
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
    const msg = err instanceof Error ? err.message : String(err || '');
    if (msg.includes('auth deny') || msg.includes('authorize')) {
      return { ok: false, reason: '请在小程序设置中允许保存到相册' };
    }
    return { ok: false, reason: '保存相册失败，可长按上方图片直接保存' };
  }
}
