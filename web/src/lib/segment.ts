import type { Dict } from './data';
import { KNOWN, NO_MEANING, charMeaning, partsOf } from './library';
import { wordPinyin } from './pinyin';
import { type Word, isHan } from './types';

const LONGEST = 5;
export const MAX_SENTENCE = 60;

/** Splits pasted text into sentences at 。！？ and line ends. */
export function splitSentences(text: string): string[] {
  return (text.match(/[^。！？!?\n]+[。！？!?]*["”’」』）)]*/g) ?? []).map((s) => s.trim()).filter((s) => [...s].some(isHan));
}

/** Pinyin and meaning for a word: the library's wording first, then the dictionary's. */
export function explain(t: string, dict: Dict): Word {
  const known = KNOWN.get(t);
  if (t === '一') return { t, py: 'yī', gloss: 'one', after: '' };
  if (known) return { ...known };
  const first = dict.get(t)?.[0];
  const chars = partsOf(t, first?.[0], dict);
  // A character on its own is a word whose meaning is the character's.
  const own = first && [...t].length === 1 && charMeaning(t, first[0], dict);
  return { t, py: first ? wordPinyin(t, first[0]) : '', gloss: own && own !== NO_MEANING ? own : first?.[1] ?? '', after: '', ...(chars ? { chars } : {}) };
}

/** Adds what each character means to words saved without it. */
export function withCharMeanings(words: Word[], dict: Dict): Word[] {
  return words.map((w) => {
    if (w.chars) return w;
    const entries = dict.get(w.t) ?? [];
    const chars = partsOf(w.t, (entries.find(([n]) => wordPinyin(w.t, n) === w.py) ?? entries[0])?.[0], dict);
    return chars ? { ...w, chars } : w;
  });
}
export const lacksCharMeanings = (w: Word) => !w.chars && [...w.t].length > 1 && [...w.t].every(isHan);

/** Every reading the dictionary has, for the word editor. */
export function readingsOf(t: string, dict: Dict): Pick<Word, 'py' | 'gloss' | 'chars'>[] {
  const list = [explain(t, dict), ...(dict.get(t) ?? []).map(([n, gloss]) => ({ py: wordPinyin(t, n), gloss, chars: partsOf(t, n, dict) }))];
  return list.filter((r, i) => r.py && list.findIndex((o) => o.py === r.py) === i).map(({ py, gloss, chars }) => ({ py, gloss, chars }));
}

/** Fewest words wins; between equal splits, words from the library win. */
function splitWords(run: string[], dict: Dict): string[] {
  const best: { cost: number; from: number }[] = [{ cost: 0, from: 0 }];
  for (let end = 1; end <= run.length; end++) {
    best[end] = { cost: Infinity, from: end - 1 };
    for (let from = Math.max(0, end - LONGEST); from < end; from++) {
      const word = run.slice(from, end).join('');
      const known = KNOWN.has(word);
      if (end - from > 1 && !known && !dict.has(word)) continue;
      const cost = best[from].cost + (known ? 1 : end - from === 1 ? 1.3 : 1.1);
      if (cost < best[end].cost) best[end] = { cost, from };
    }
  }
  const words: string[] = [];
  for (let end = run.length; end > 0; end = best[end].from) words.unshift(run.slice(best[end].from, end).join(''));
  return words;
}

/** Turns typed or pasted Chinese into words, before 不 and 一 change tone. */
export function analyse(text: string, dict: Dict): Word[] {
  const words: Word[] = [];
  const pieces = text.replace(/\s+/g, ' ').trim().match(/\p{Script=Han}+|[\p{L}\p{N}]+(?:['’.:%-][\p{L}\p{N}]+)*%?|[^\p{L}\p{N}]+/gu) ?? [];
  for (const piece of pieces) {
    if (isHan([...piece][0])) for (const t of splitWords([...piece], dict)) words.push(explain(t, dict));
    else if (/[\p{L}\p{N}]/u.test(piece)) words.push({ t: piece, py: '', gloss: '', after: '' });
    else {
      const mark = piece.replace(/\s+/g, '');
      if (words.length) words[words.length - 1].after += mark;
    }
  }
  return words;
}
