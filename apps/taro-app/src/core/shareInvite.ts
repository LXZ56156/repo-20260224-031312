const SHARE_SCENE_PATTERN = /^[0-9A-Za-z!#$&'()*+,/:;=?@._~-]{1,64}$/;

export interface InviteMessageInput {
  tournamentId: string;
  name: string;
  modeLabel: string;
  pointsPerGame: number;
  playerCount: number;
  courtCount: number;
}

export interface ParsedInviteCode {
  ok: boolean;
  tournamentId?: string;
  error?: string;
}

export function buildInviteMessage(input: InviteMessageInput): string {
  const cleanId = String(input.tournamentId || '').trim();
  const title = String(input.name || '').trim() || '羽球双打局';
  const modeLabel = String(input.modeLabel || '').trim() || '多人轮转';
  const lines = [
    `🏸 邀你加入「${title}」`,
    `${modeLabel} · ${input.pointsPerGame}分制 · ${input.courtCount}片场地（已报 ${input.playerCount} 人）`
  ];
  if (cleanId) {
    lines.push('复制整段打开羽球轮转助手即可快速入局：');
    lines.push(`【羽球局:#${cleanId}】`);
  }
  return lines.join('\n');
}

export function parseInviteCode(raw: string): ParsedInviteCode {
  const text = String(raw || '').trim();
  if (!text) {
    return { ok: false, error: '请粘贴球局口令或房间号' };
  }

  // 1. Prefer explicit 【羽球局:#<id>】 marker first
  const explicitMatch = text.match(/【羽球局:#([0-9A-Za-z!#$&'()*+,/:;=?@._~-]{1,64})】/);
  if (explicitMatch && explicitMatch[1]) {
    return { ok: true, tournamentId: explicitMatch[1] };
  }

  const bracketMatch = text.match(/【[^】]*?#([0-9A-Za-z!#$&'()*+,/:;=?@._~-]{1,64})】/);
  if (bracketMatch && bracketMatch[1]) {
    return { ok: true, tournamentId: bracketMatch[1] };
  }

  const hashMatch = text.match(/#([0-9A-Za-z!#$&'()*+,/:;=?@._~-]{1,64})/);
  if (hashMatch && hashMatch[1]) {
    return { ok: true, tournamentId: hashMatch[1] };
  }

  // 2. Fallback: raw single token
  const stripped = text.replace(/\s+/g, '');
  if (SHARE_SCENE_PATTERN.test(stripped)) {
    return { ok: true, tournamentId: stripped };
  }

  return { ok: false, error: '未识别到有效球局编号，请核对口令后重试' };
}
