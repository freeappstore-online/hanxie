import { useSyncExternalStore } from 'react';
import { LIBRARY } from './library';
import { type Sentence, isHan, stepsOf } from './types';

export interface SentenceProgress {
  /** Times passed, by writing it to the end or saying it right. */
  n: number;
  /** How many of those were by saying it. */
  said?: number;
  /** When it was last passed, in ms. */
  last: number;
  /** When "Suggest again" was pressed. Without it, a written sentence is never suggested. */
  again?: number;
}

export interface Store {
  /** Clean writes in a row for each character. */
  chars: Record<string, number>;
  /** Times each word was written, whichever sentence it was in. */
  words: Record<string, number>;
  /** The history: every sentence written to the end. */
  sentences: Record<string, SentenceProgress>;
  /** When a sentence was skipped. It waits until the others have been suggested. */
  skipped: Record<string, number>;
  /** The library sentence that new ones go on from. */
  place: string | null;
  /** Sentences finished so far. */
  count: number;
  own: Sentence[];
  /** The sentence on the Write screen and the characters written in it. */
  current: { id: string; step: number; slips: Record<number, number>; /** Write every word, also the known ones. */ full?: boolean } | null;
}

const KEY = 'hanxie:v1:store';
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

const empty = (): Store => ({ chars: {}, words: {}, sentences: {}, skipped: {}, place: null, count: 0, own: [], current: null });

/** The first version kept a review date instead of the day a sentence was written. */
const REVIEW = [10 * MIN, DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY, 90 * DAY];
type Saved = Partial<SentenceProgress & { level: number; due: number }>;

function readProgress(saved: Record<string, Saved>): Store['sentences'] {
  return Object.fromEntries(Object.entries(saved).filter(([, p]) => p && typeof p === 'object').map(([id, p]) => {
    const last = Number(p.last ?? (p.due ?? 0) - (REVIEW[p.level ?? 0] ?? 0)) || 0;
    return [id, { n: Number(p.n) || 1, last, ...(p.said ? { said: Number(p.said) || 1 } : {}), ...(p.again ? { again: Number(p.again) || 1 } : {}) }];
  }));
}

/** Earlier versions did not count words, so the history says how often each was written. */
function wordsWritten(sentences: Store['sentences'], own: Sentence[]): Store['words'] {
  const words: Store['words'] = {};
  for (const s of [...own, ...LIBRARY]) {
    const p = sentences[s.id];
    const times = p ? p.n - (p.said ?? 0) : 0;
    if (times > 0) for (const w of s.words) if (isHan([...w.t][0])) words[w.t] = (words[w.t] ?? 0) + times;
  }
  return words;
}

/** Written, and not marked "Suggest again". */
export function isWritten(s: Pick<Store, 'sentences'>, id: string): boolean {
  return !!s.sentences[id] && !s.sentences[id].again;
}

export function readStore(text: string | null): Store {
  try {
    const v = JSON.parse(text ?? '') as Partial<Store> | null;
    const obj = <T,>(x: T | undefined, fallback: T): T => (x && typeof x === 'object' && Array.isArray(x) === Array.isArray(fallback) ? x : fallback);
    if (!v || typeof v !== 'object') return empty();
    const own = obj(v.own, []).filter((s) => s && typeof s.id === 'string' && Array.isArray(s.words) && s.words.length > 0);
    const sentences = readProgress(obj(v.sentences, {}));
    let current = v.current && typeof v.current.id === 'string' && Number.isInteger(v.current.step) ? { ...v.current, slips: obj(v.current.slips, {}) } : null;
    // A written sentence that was only opened, or that the first version brought back, is not offered again.
    if (current && isWritten({ sentences }, current.id) && (current.step === 0 || !v.skipped)) current = null;
    return { chars: obj(v.chars, {}), words: v.words ? obj(v.words, {}) : wordsWritten(sentences, own), sentences, skipped: obj(v.skipped, {}), place: typeof v.place === 'string' ? v.place : null, count: Number(v.count) || 0, own, current };
  } catch {
    return empty();
  }
}

let store = readStore(typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY));
const listeners = new Set<() => void>();

export const getStore = () => store;

export function update(change: (s: Store) => Partial<Store>) {
  store = { ...store, ...change(store) };
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Storage is full or blocked: practice still works until the app closes.
  }
  listeners.forEach((l) => l());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    store = readStore(e.newValue);
    listeners.forEach((l) => l());
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
export const useStore = () => useSyncExternalStore(subscribe, getStore);

export const findSentence = (id: string, s: Store = store) => s.own.find((x) => x.id === id) ?? LIBRARY.find((x) => x.id === id) ?? null;

/**
 * What to write next: sentences marked "Suggest again", then new ones of your own, then the library
 * from where you are in it. Skipped sentences come last. Null once everything is written.
 */
export function pickNext(s: Store, afterId: string | null): Sentence | null {
  const from = Math.max(0, LIBRARY.findIndex((x) => x.id === s.place));
  const all = [...s.own, ...LIBRARY.slice(from), ...LIBRARY.slice(0, from)].filter((x) => !isWritten(s, x.id));
  const again = (x: Sentence) => s.sentences[x.id]?.again ?? Infinity;
  const order = (a: number, b: number) => (a === b ? 0 : a - b);
  const [first, second] = all.sort((a, b) => order(s.skipped[a.id] ?? 0, s.skipped[b.id] ?? 0) || order(again(a), again(b)));
  return (first?.id === afterId ? second : first) ?? first ?? null;
}

/** Opens a sentence on the Write screen. */
export const openSentence = (s: Store, id: string, full = false): Partial<Store> => ({
  current: { id, step: 0, slips: {}, ...(full ? { full } : {}) },
  place: !s.sentences[id] && LIBRARY.some((x) => x.id === id) ? id : s.place,
});

const without = <T,>(all: Record<string, T>, id: string): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));

/** Records a finished sentence: it goes into the history. */
export function finishSentence(s: Store, id: string, now = Date.now(), said = false): Partial<Store> {
  const times = (s.sentences[id]?.said ?? 0) + (said ? 1 : 0);
  return { count: s.count + 1, current: null, skipped: without(s.skipped, id), sentences: { ...s.sentences, [id]: { n: (s.sentences[id]?.n ?? 0) + 1, last: now, ...(times ? { said: times } : {}) } } };
}

export const skipSentence = (s: Store, id: string, now = Date.now()): Partial<Store> => (isWritten(s, id) ? {} : { skipped: { ...s.skipped, [id]: now } });

/** Lets written sentences be suggested again, or takes that back. */
export function suggestAgain(s: Store, ids: string[], on: boolean, now = Date.now()): Partial<Store> {
  const sentences = { ...s.sentences };
  let skipped = s.skipped;
  ids.forEach((id, i) => {
    if (!sentences[id]) return;
    const { again: _was, ...p } = sentences[id];
    sentences[id] = on ? { ...p, again: now + i } : p;
    skipped = without(skipped, id);
  });
  // A sentence that is open but not started makes way for the marked one, or closes when its mark is taken back.
  return { sentences, skipped, current: s.current?.step === 0 && (on || ids.includes(s.current.id)) ? null : s.current };
}

/** Forgets that a sentence was written, once it is deleted or its text has changed. */
export const forgetSentence = (s: Store, id: string): Partial<Store> => ({
  sentences: without(s.sentences, id), skipped: without(s.skipped, id), current: s.current?.id === id ? null : s.current,
});

/** The history, latest first. */
export const history = (s: Store): Sentence[] =>
  [...s.own, ...LIBRARY].filter((x) => s.sentences[x.id]).sort((a, b) => s.sentences[b.id].last - s.sentences[a.id].last);

/** Records one written character: a clean write fades its outline, a slip brings it back a step. */
export function finishChar(s: Store, char: string, slips: number): Partial<Store> {
  const before = s.chars[char] ?? 0;
  return { chars: { ...s.chars, [char]: slips === 0 ? Math.min(before + 1, 9) : Math.max(0, Math.min(before, 4) - (slips > 2 ? 2 : 1)) } };
}

/** Records one written word. */
export const finishWord = (s: Store, word: string): Partial<Store> => ({ words: { ...s.words, [word]: (s.words[word] ?? 0) + 1 } });

/** The characters that come filled in: those of words already written this many times. 0 fills in none. */
export function filledSteps(s: Pick<Store, 'words'>, sentence: Sentence, times: number): Set<number> {
  const known = (word: number) => times > 0 && (s.words[sentence.words[word].t] ?? 0) >= times;
  return new Set(stepsOf(sentence).flatMap((step, i) => (known(step.word) ? [i] : [])));
}

/** How strongly to show the outline under a character: 1 at first, 0 once it is known. */
export const outlineStrength = (cleanRuns: number, fadeAfter: number) => Math.max(0, 1 - cleanRuns / fadeAfter);
