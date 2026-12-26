// Decides whether what the browser heard is the sentence. It compares sounds, not
// characters, because speech recognition often writes a right answer with other
// characters that sound the same (他/她/它, 在/再) or with digits (3点, 8:30).
import type { Dict } from './data';
import { type Word, isHan } from './types';

const DIGITS = '零一二三四五六七八九';
const NUMERALS = new Set([...DIGITS, '两', '十', '百', '千', '万']);

/** 1 to 99,999,999 as it is said: 205 is 二百零五. */
export function numberWords(n: number): string {
  if (n === 0) return DIGITS[0];
  if (n >= 10_000) {
    const rest = n % 10_000;
    return `${numberWords(Math.floor(n / 10_000))}万${rest ? (rest < 1000 ? DIGITS[0] : '') + numberWords(rest) : ''}`;
  }
  let out = '';
  let gap = false;
  [1000, 100, 10, 1].forEach((unit, i) => {
    const digit = Math.floor(n / unit) % 10;
    if (!digit) { gap = !!out; return; }
    out += (gap ? DIGITS[0] : '') + DIGITS[digit] + ['千', '百', '十', ''][i];
    gap = false;
  });
  return n >= 10 && n < 20 ? out.slice(1) : out;
}

/** The ways digits in a text can be said. */
export function spokenForms(text: string): string[] {
  const t = text.normalize('NFKC');
  const say = (half: boolean, oneByOne: boolean) => t
    .replace(/(\d{1,2}):(\d{2})/g, (_, h: string, m: string) => `${numberWords(+h)}点${+m === 0 ? '' : +m === 30 && half ? '半' : (+m < 10 ? DIGITS[0] : '') + numberWords(+m)}`)
    .replace(/(\d+)%/g, (_, n: string) => `百分之${numberWords(+n)}`)
    .replace(/[¥￥](\d+)/g, '$1块')
    .replace(/\d+/g, (n) => (oneByOne || n.length > 8 ? [...n].map((d) => DIGITS[+d]).join('') : numberWords(+n)));
  return [...new Set([say(false, false), say(true, false), say(false, true)])];
}

interface Token { t: string; word: number; at: number }

const PIECES = /\p{Script=Han}|[\p{L}\p{N}]+/gu;
/** Plain text as pieces that have not been compared yet. */
export const pieces = (text: string): Piece[] => (text.match(PIECES) ?? []).map((t) => ({ t, fit: 'around' }));

function tokens(text: string, word = -1): Token[] {
  const plain = text.toLowerCase().replace(/([零一二三四五六七八九十百千万两])元/g, '$1块');
  const byChar = [...text].every(isHan);
  return (plain.match(PIECES) ?? []).map((t, i) => ({ t, word, at: byChar ? i : -1 }));
}

const soundsOf = (c: string, dict: Dict) => (dict.get(c) ?? []).map(([py]) => py.toLowerCase().replace('u:', 'v').replace(/[^a-z]/g, ''));
/** Sounds that learners and recognition mix up most: zh/z, ch/c, sh/s, -ng/-n. */
const loose = (s: string) => s.replace(/^([zcs])h/, '$1').replace(/ng$/, 'n');
const isTwo = (c: string) => c === '二' || c === '两';

function difference(a: string, b: string, dict: Dict): number {
  if (a === b || (isTwo(a) && isTwo(b))) return 0;
  if (NUMERALS.has(a) && NUMERALS.has(b)) return 1;
  const x = soundsOf(a, dict);
  const y = soundsOf(b, dict);
  if (x.some((s) => y.includes(s))) return 0;
  return x.some((s) => y.some((o) => loose(o) === loose(s))) ? 0.5 : 1;
}

// Leaving out or adding "not" turns the sentence around.
const NOT = new Set(['不', '没', '别']);
const LIGHT = new Set(['吧', '呢', '啊', '了', '儿', '的']);
const latin = (t: string) => !isHan([...t][0]);

/** How far off a sentence of this many characters may be and still pass. */
const allowed = (n: number) => (n <= 3 ? 0 : n <= 7 ? 0.5 : n <= 13 ? 1 : 2);

export interface Verdict {
  pass: boolean;
  /** How far off it was; 0 is a perfect match. */
  cost: number;
  /** Characters of the sentence that were not heard, as "word:place". */
  missed: string[];
  /** For each piece of what was heard: it fits the sentence, it doesn't, or it was said around it. */
  fits: Fit[];
}
export type Fit = 'right' | 'wrong' | 'around';
/** What was heard, piece by piece. */
export interface Piece { t: string; fit: Fit }

function align(target: Token[], heard: string[], dict: Dict): Verdict {
  const mixed = target.some((x) => latin(x.t));
  const leaveOut = (t: string) => (latin(t) ? 0 : NOT.has(t) ? 3 : LIGHT.has(t) ? 0.5 : 1);
  const add = (t: string) => (NOT.has(t) ? 3 : latin(t) ? 0 : mixed ? 0.25 : t === '儿' ? 0 : 1);
  const swap = (a: string, b: string) => {
    const d = difference(a, b, dict);
    return d && (NOT.has(a) || NOT.has(b)) ? 3 : d;
  };
  // best[i][j]: the first i characters of the sentence against what was heard up to j.
  // A word or two before the sentence ("嗯") or after it cost nothing.
  const around = (n: number) => Math.max(0, n - 2) * 0.25;
  const best = target.concat({ t: '', word: 0, at: 0 }).map(() => new Array<number>(heard.length + 1).fill(0));
  heard.forEach((_, j) => { best[0][j + 1] = around(j + 1); });
  for (let i = 1; i <= target.length; i++) {
    const a = target[i - 1].t;
    best[i][0] = best[i - 1][0] + leaveOut(a);
    for (let j = 1; j <= heard.length; j++) {
      best[i][j] = Math.min(best[i - 1][j - 1] + swap(a, heard[j - 1]), best[i - 1][j] + leaveOut(a), best[i][j - 1] + add(heard[j - 1]));
    }
  }
  const last = best[target.length];
  const ends = last.map((c, j) => c + around(heard.length - j));
  const cost = Math.min(...ends);
  const missed: string[] = [];
  const fits = heard.map((): Fit => 'around');
  let i = target.length;
  let j = ends.lastIndexOf(cost);
  while (i > 0) {
    const a = target[i - 1];
    const key = `${a.word}:${a.at}`;
    if (j > 0 && best[i][j] === best[i - 1][j - 1] + swap(a.t, heard[j - 1])) {
      const off = swap(a.t, heard[j - 1]);
      if (off > 0) missed.push(key);
      fits[j - 1] = off >= 1 ? 'wrong' : 'right';
      i--; j--;
    } else if (best[i][j] === best[i - 1][j] + leaveOut(a.t)) {
      if (!latin(a.t)) missed.push(key);
      i--;
    } else {
      fits[j - 1] = 'wrong';
      j--;
    }
  }
  return { pass: heard.length > 0 && cost <= allowed(target.filter((x) => !latin(x.t)).length), cost, missed: missed.reverse(), fits };
}

export type Judged = Omit<Verdict, 'fits'> & { heard: Piece[] };

/** Compares a sentence with one or more versions of what was heard, and keeps the best. */
export function judge(words: Word[], versions: string[], dict: Dict): Judged {
  const targets = [0, 1, 2].map((k) => words.flatMap((w, i) => {
    const forms = spokenForms(w.t);
    return tokens(forms[k] ?? forms[0], i);
  }));
  let result: Judged | null = null;
  for (const heard of versions) for (const form of spokenForms(heard)) for (const target of targets) {
    const { fits, ...v } = align(target, tokens(form).map((x) => x.t), dict);
    if (!result || v.cost < result.cost) result = { ...v, heard: pieces(form).map((p, i) => ({ ...p, fit: fits[i] ?? 'around' })) };
  }
  return result ?? { pass: false, cost: Infinity, missed: [], heard: [] };
}
