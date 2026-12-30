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

const ZERO_WIDTH_RE = /[\u200b-\u200f\ufeff]/g;
const MALE_TAIL_RE =
  /(?:[\s（(【\[\/\-·,:：]+)(?:男|男生|帅哥|小哥|boy|male|m|♂|🚹)(?:[）)】\]]*)$/iu;
const FEMALE_TAIL_RE =
  /(?:[\s（(【\[\/\-·,:：]+)(?:女|女生|美女|小姐姐|妹子|girl|female|f|♀|🚺)(?:[）)】\]]*)$/iu;
const MALE_SYMBOL_RE = /[♂🚹]/u;
const FEMALE_SYMBOL_RE = /[♀🚺]/u;
const LEADING_INDEX_RE = /^\s*(?:\d{1,3}[\.、\)）\s\-:：]+|[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳][\.\s、]*|[\-\*•·]\s+)/;
const NOISE_SUFFIX_RE = /(?:\s*(?:\+1|已交|已付|已报|待定|替补|到场|\(\s*\)|（\s*）))+$/gi;
const ANNOUNCEMENT_LINE_RE =
  /^(?:#?接龙|例[:：]|时间[:：]|日期[:：]|地点[:：]|地址[:：]|场馆[:：]|场地[:：]|球馆[:：]|费用[:：]|收费[:：]|人均[:：]|AA[:：]|人数[:：]|备注[:：]|说明[:：]|规则[:：]|领队[:：]|组织者[:：]|群主[:：]|联系人[:：]|电话[:：]|微信[:：]|注意[:：]|温馨提示[:：]?|活动[:：])/i;
const ABSENT_OR_CANCEL_RE =
  /(?:请假|鸽了|鸽掉|放鸽子|取消|不来了|不去了|来不了|去不了|退坑|退报|有事不来|退出报名)|(?:[\s（(【\[\/\-·,:：])(?:鸽|不来|不去)(?=$|[\s）)】\]，,。.!！~～])/;
const PURE_PHONE_RE = /^(?:\+?86[\s\-]?)?1[3-9]\d[\s\-]?\d{4}[\s\-]?\d{4}$/;
const PURE_DIGITS_OR_PUNCT_RE = /^[\d\s\-.:：/\\~～+]+$/;
const PURE_TIME_RANGE_RE =
  /^\d{1,2}(?:[:：]\d{2}|[点时]半?)(?:\s*[-~～至到]\s*\d{1,2}(?:[:：]\d{2}|[点时]半?))?$/;
const PURE_DATE_TIME_RE =
  /^(?:(?:20\d{2}[年\-/.])?\d{1,2}[月\-/.]\d{1,2}[日号]?|(?:周|星期)[一二三四五六日天]|今晚|明晚|明天|今天|后天|本周末?)(?:\s*(?:上午|下午|晚上|晚|早|中))?(?:\s*\d{1,2}(?:[:：点时]\d{0,2})?(?:\s*[-~～至到]\s*\d{1,2}(?:[:：点时]\d{0,2})?)?)*$/;

function stripZeroWidth(raw: string): string {
  return String(raw || '').replace(ZERO_WIDTH_RE, '');
}

function splitOutsideBrackets(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(' || ch === '（' || ch === '[' || ch === '【') {
      depth += 1;
    } else if (ch === ')' || ch === '）' || ch === ']' || ch === '】') {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && (ch === '，' || ch === ',' || ch === ';' || ch === '；')) {
      const seg = text.slice(start, i).trim();
      if (seg) parts.push(seg);
      start = i + 1;
    }
  }
  const tail = text.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function isNonPlayerEntry(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  if (ANNOUNCEMENT_LINE_RE.test(clean)) return true;
  if (ABSENT_OR_CANCEL_RE.test(clean)) return true;
  if (PURE_PHONE_RE.test(clean)) return true;
  if (PURE_DIGITS_OR_PUNCT_RE.test(clean)) return true;
  if (PURE_TIME_RANGE_RE.test(clean)) return true;
  if (PURE_DATE_TIME_RE.test(clean)) return true;
  return false;
}

function extractGenderInsideBrackets(text: string): { text: string; gender: PlayerGender } {
  let detected: PlayerGender = 'unknown';
  const replaced = text.replace(/([（(【\[])([^）)】\]]+)([）)】\]])/g, (full, open: string, inner: string, close: string) => {
    const tokens = inner
      .split(/[，,、\s\/]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) return '';
    const kept: string[] = [];
    for (const token of tokens) {
      const lower = token.toLowerCase();
      if (detected === 'unknown' && /^(?:女|女生|female|f)$/.test(lower)) {
        detected = 'female';
        continue;
      }
      if (detected === 'unknown' && /^(?:男|男生|male|m)$/.test(lower)) {
        detected = 'male';
        continue;
      }
      kept.push(token);
    }
    if (kept.length === tokens.length) return full;
    if (kept.length === 0) return '';
    return `${open}${kept.join('，')}${close}`;
  });
  return { text: replaced.trim(), gender: detected };
}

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

  // Handle inline parenthesized gender anywhere e.g. "陈思琪(女) +1" or "张三（男，晚到）"
  if (gender === 'unknown') {
    const bracketRes = extractGenderInsideBrackets(text);
    if (bracketRes.gender !== 'unknown') {
      gender = bracketRes.gender;
      text = bracketRes.text;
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
  const cleanedInput = stripZeroWidth(input);
  if (!cleanedInput || !cleanedInput.trim()) return [];

  const existingSet = new Set(
    existingNames.map((n) => stripZeroWidth(n).trim().toLowerCase()).filter(Boolean)
  );
  const seen = new Set<string>();

  // Split by newlines first; if this looks like a WeChat #接龙 block with numbered items,
  // skip preamble description lines before the first numbered line.
  const lines = cleanedInput
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const firstNumberedIdx = lines.findIndex((l) => LEADING_INDEX_RE.test(l));
  const hasRelayHeader = lines.some((l) => /^#?接龙/.test(l));
  const effectiveLines =
    hasRelayHeader && firstNumberedIdx > 0 ? lines.slice(firstNumberedIdx) : lines;

  const rawLines = effectiveLines
    .flatMap((trimmed) => {
      if (ANNOUNCEMENT_LINE_RE.test(trimmed)) return [];
      if (!LEADING_INDEX_RE.test(trimmed)) {
        const parts = splitOutsideBrackets(trimmed);
        if (parts.length > 1) return parts;
      }
      return [trimmed];
    })
    .map((s) => s.trim())
    .filter(Boolean);

  const entries: ParsedRosterEntry[] = [];
  rawLines.forEach((rawLine, idx) => {
    const withoutIndex = rawLine.replace(LEADING_INDEX_RE, '').trim();
    if (!withoutIndex || isNonPlayerEntry(withoutIndex)) return;
    const { name, gender } = detectGender(withoutIndex);
    if (!name || isNonPlayerEntry(name)) return;

    const key = stripZeroWidth(name).trim().toLowerCase();
    const isDup = existingSet.has(key) || seen.has(key);
    seen.add(key);

    const idSlug = Array.from(name).slice(0, 6).join('');
    entries.push({
      id: `imp_${idx + 1}_${idSlug}`,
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
