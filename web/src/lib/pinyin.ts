import type { Word } from './types';

const MARKS: Record<string, string> = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ' };

/** "hao3" to "hǎo". Tone 5 (or none) has no mark. */
export function markSyllable(numbered: string): string {
  const m = /^([a-zü]+?)([1-5])?$/i.exec(numbered.replace(/u:|v/g, 'ü').replace(/U:|V/g, 'Ü'));
  if (!m) return numbered;
  const [, letters, tone] = m;
  if (!tone || tone === '5') return letters;
  const lower = letters.toLowerCase();
  // The mark goes on a or e, on the o of "ou", and otherwise on the last vowel.
  let at = lower.search(/[ae]/);
  if (at < 0) at = lower.indexOf('ou');
  if (at < 0) at = Math.max(...['i', 'o', 'u', 'ü'].map((v) => lower.lastIndexOf(v)));
  if (at < 0) return letters;
  const marked = MARKS[lower[at]][Number(tone) - 1];
  return letters.slice(0, at) + (letters[at] === lower[at] ? marked : marked.toUpperCase()) + letters.slice(at + 1);
}

/** Words where 一 only counts or names, so it keeps its first tone. */
const PLAIN_YI = new Set(['一月', '一号', '一楼', '一二', '第一', '统一', '唯一', '万一', '之一']);

/** Numbered pinyin for one word ("bu4 cuo4") to what is said ("búcuò"). */
export function wordPinyin(text: string, numbered: string): string {
  const chars = [...text];
  const syllables = numbered.trim().split(/\s+/);
  const tones = syllables.map((s) => Number(/[1-5]$/.exec(s)?.[0] ?? 5));
  const spoken = syllables.map((s, i) => {
    const next = tones[i + 1];
    if (!next || syllables.length !== chars.length) return s;
    if (chars[i] === '不' && tones[i] === 4 && next === 4) return s.replace('4', '2');
    if (chars[i] === '一' && tones[i] === 1 && next < 5 && !PLAIN_YI.has(text) && !(i > 0 && /[第十]/.test(chars[i - 1]))) {
      return s.replace('1', next === 4 ? '2' : '4');
    }
    return s;
  });
  return spoken.map(markSyllable).reduce((out, s) => out + (out && /^[aeoāáǎàēéěèōóǒò]/i.test(s) ? "'" : '') + s, '');
}

/** The tone of the first syllable of pinyin written with marks; 5 when it has none. */
export function firstTone(py: string): number {
  const normal = py.normalize('NFD');
  const m = /[\u0304\u0301\u030c\u0300]/.exec(normal);
  return m ? { '\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4 }[m[0]]! : 5;
}

/**
 * 不 and 一 change tone with the word after them. On their own a voice reads
 * them in their dictionary tone, so a changed one is read with its neighbour.
 */
export function withToneChanges(words: Word[]): Word[] {
  return words.map((w, i) => {
    const next = words[i + 1];
    if (!next || w.after || !next.py) return w;
    const tone = firstTone(next.py);
    if (w.t === '不' && w.py === 'bù' && tone === 4) return { ...w, py: 'bú', say: w.t + next.t };
    // In a number, as in 四十 / 一 / 个, it keeps its own tone.
    if (w.t === '一' && w.py === 'yī' && tone < 5 && !(i > 0 && !words[i - 1].after && /[零二两三四五六七八九十百千万亿]$/.test(words[i - 1].t))) return { ...w, py: tone === 4 ? 'yí' : 'yì', say: w.t + next.t };
    return w;
  });
}

/** Lets a search for "ni hao" or "nihao" find "nǐhǎo". */
export const plainPinyin = (py: string) =>
  py.toLowerCase().replace(/[ǖǘǚǜü]/g, 'v').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
