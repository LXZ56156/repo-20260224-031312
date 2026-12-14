export type PlayerGender = 'male' | 'female' | 'unknown';

export interface ParsedRosterEntry {
  id: string;
  name: string;
  gender: PlayerGender;
  rawLine: string;
  duplicate?: boolean;
}

export interface GenderSummary {
  total: number;
  male: number;
  female: number;
  unknown: number;
}

const MALE_TAIL_RE =
  /(?:[\s（(【\[\/\-·,:：]+)(?:男|男生|帅哥|小哥|boy|male|m|♂|🚹)(?:[）)】\]]*)$/i;
const FEMALE_TAIL_RE =
  /(?:[\s（(【\[\/\-·,:：]+)(?:女|女生|美女|小姐姐|妹子|girl|female|f|♀|🚺)(?:[）)】\]]*)$/i;
const MALE_SYMBOL_RE = /[♂🚹]/;
const FEMALE_SYMBOL_RE = /[♀🚺]/;
const LEADING_INDEX_RE = /^\s*(?:\d{1,3}[\.、\)）\s\-:：]+|[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳][\.\s、]*|[\-\*•·]\s+)/;
const NOISE_SUFFIX_RE = /(?:\s*(?:\+1|已交|已付|已报|待定|鸽|替补|到场|请假|\(\s*\)|（\s*）))+$/gi;

function detectGender(raw: string): { name: string; gender: PlayerGender } {
  let text = raw.trim();
  let gender: PlayerGender = 'unknown';

  if (FEMALE_SYMBOL_RE.test(text)) {
    gender = 'female';
    text = text.replace(FEMALE_SYMBOL_RE, ' ');
  } else if (MALE_SYMBOL_RE.test(text)) {
    gender = 'male';
    text = text.replace(MALE_SYMBOL_RE, ' ');
  }

  if (gender === 'unknown' && FEMALE_TAIL_RE.test(text)) {
    gender = 'female';
    text = text.replace(FEMALE_TAIL_RE, '');
  } else if (gender === 'unknown' && MALE_TAIL_RE.test(text)) {
    gender = 'male';
    text = text.replace(MALE_TAIL_RE, '');
  }

  // Handle inline parenthesized gender anywhere e.g. "陈思琪(女) +1"
  if (gender === 'unknown') {
    if (/[（(【\[]\s*(?:女|女生|female|f)\s*[）)】\]]/i.test(text)) {
      gender = 'female';
      text = text.replace(/[（(【\[]\s*(?:女|女生|female|f)\s*[）)】\]]/gi, '');
    } else if (/[（(【\[]\s*(?:男|男生|male|m)\s*[）)】\]]/i.test(text)) {
      gender = 'male';
      text = text.replace(/[（(【\[]\s*(?:男|男生|male|m)\s*[）)】\]]/gi, '');
    }
  }

  text = text.replace(NOISE_SUFFIX_RE, '').replace(/\s+/g, ' ').trim();
  // Strip trailing standalone "男" or "女" separated by space after noise removal
  if (gender === 'unknown' && /\s+女$/.test(text)) {
    gender = 'female';
    text = text.replace(/\s+女$/, '').trim();
  } else if (gender === 'unknown' && /\s+男$/.test(text)) {
    gender = 'male';
    text = text.replace(/\s+男$/, '').trim();
  }

  return { name: text, gender };
}

/**
 * 解析微信群接龙/纯文本名单，支持序号、括号/空格/符号标注性别与自动去重。
 */
export function parseRosterText(
  input: string,
  existingNames: string[] = []
): ParsedRosterEntry[] {
  if (!input || !input.trim()) return [];

  const existingSet = new Set(existingNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  const seen = new Set<string>();

  // Split by newlines first; if this looks like a WeChat #接龙 block with numbered items,
  // skip preamble description lines before the first numbered line.
  const lines = input
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const firstNumberedIdx = lines.findIndex((l) => LEADING_INDEX_RE.test(l));
  const hasRelayHeader = lines.some((l) => /^#?接龙/.test(l));
  const effectiveLines =
    hasRelayHeader && firstNumberedIdx > 0 ? lines.slice(firstNumberedIdx) : lines;

  const rawLines = effectiveLines
    .flatMap((trimmed) => {
      if (/^#?接龙|^例[:：]|^时间[:：]|^地点[:：]|^费用[:：]/.test(trimmed)) return [];
      if (/[，,;；]/.test(trimmed) && !LEADING_INDEX_RE.test(trimmed)) {
        return trimmed.split(/[，,;；]+/);
      }
      return [trimmed];
    })
    .map((s) => s.trim())
    .filter(Boolean);

  const entries: ParsedRosterEntry[] = [];
  rawLines.forEach((rawLine, idx) => {
    const withoutIndex = rawLine.replace(LEADING_INDEX_RE, '').trim();
    if (!withoutIndex) return;
    const { name, gender } = detectGender(withoutIndex);
    if (!name) return;

    const key = name.toLowerCase();
    const isDup = existingSet.has(key) || seen.has(key);
    seen.add(key);

    entries.push({
      id: `imp_${idx + 1}_${name.slice(0, 6)}`,
      name,
      gender,
      rawLine,
      duplicate: isDup
    });
  });

  return entries;
}

export function cycleGender(gender: PlayerGender): PlayerGender {
  if (gender === 'male') return 'female';
  if (gender === 'female') return 'unknown';
  return 'male';
}

export function summarizeGender(list: Array<{ gender: PlayerGender }>): GenderSummary {
  let male = 0;
  let female = 0;
  let unknown = 0;
  for (const item of list) {
    if (item.gender === 'male') male += 1;
    else if (item.gender === 'female') female += 1;
    else unknown += 1;
  }
  return { total: list.length, male, female, unknown };
}

export const SAMPLE_WECHAT_RELAY = `#接龙
周六晚佛山羽协双打轮转
1. 林子轩 男
2. 陈思琪(女)
3. 阿杰 ♂
4. 小周♀ +1
5. 老王 男 已交
6. 晓敏 女
7. 大飞
8. 佳佳（女）`;
