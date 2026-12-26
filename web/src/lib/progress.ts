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

/** The two ways to practise. Each suggests its own sentences: one you only said still has to be written. */
export type Mode = 'write' | 'say';

/** What Speak keeps, with the same meaning as the fields of Write in Store. */
export interface SayProgress {
  sentences: Record<string, SentenceProgress>;
  skipped: Record<string, number>;
  place: string | null;
  /** The sentence on the Speak screen. */
  current: string | null;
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
  say: SayProgress;
  /** The mode that was open last: sentences picked from a list open in it. */
  mode: Mode;
}

const KEY = 'hanxie:v1:store';
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

const empty = (): Store => ({ chars: {}, words: {}, sentences: {}, skipped: {}, place: null, count: 0, own: [], current: null, say: { sentences: {}, skipped: {}, place: null, current: null }, mode: 'write' });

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

const isPassed = (p: SentenceProgress | undefined): boolean => !!p && !p.again;
/** Written, and not marked "Suggest again". */
export const isWritten = (s: Pick<Store, 'sentences'>, id: string) => isPassed(s.sentences[id]);
/** Said right, and not marked "Suggest again". */
export const isSaid = (s: Pick<Store, 'say'>, id: string) => isPassed(s.say.sentences[id]);

/** Before Speak had its own list, only Write counted what was said. */
const saidOnWrite = (sentences: Store['sentences']): Store['sentences'] =>
  Object.fromEntries(Object.entries(sentences).flatMap(([id, p]) => (p.said ? [[id, { n: p.said, last: p.last }]] : [])));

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
    const was = obj(v.say, {} as Partial<SayProgress>);
    const say: SayProgress = { sentences: v.say ? readProgress(obj(was.sentences, {})) : saidOnWrite(sentences), skipped: obj(was.skipped, {}), place: typeof was.place === 'string' ? was.place : null, current: typeof was.current === 'string' ? was.current : null };
    if (say.current && isSaid({ say }, say.current)) say.current = null;
    return { say, mode: v.mode === 'say' ? 'say' : 'write', chars: obj(v.chars, {}), words: v.words ? obj(v.words, {}) : wordsWritten(sentences, own), sentences, skipped: obj(v.skipped, {}), place: typeof v.place === 'string' ? v.place : null, count: Number(v.count) || 0, own, current };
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
 * What to write or say next: sentences marked "Suggest again", then new ones of your own, then the library
 * from where you are in it. Skipped sentences come last. Null once everything is done.
 */
export function pickNext(s: Store, afterId: string | null, mode: Mode = 'write'): Sentence | null {
  const { sentences, skipped, place } = mode === 'say' ? s.say : s;
  const from = Math.max(0, LIBRARY.findIndex((x) => x.id === place));
  const all = [...s.own, ...LIBRARY.slice(from), ...LIBRARY.slice(0, from)].filter((x) => !isPassed(sentences[x.id]));
  const again = (x: Sentence) => sentences[x.id]?.again ?? Infinity;
  const order = (a: number, b: number) => (a === b ? 0 : a - b);
  const [first, second] = all.sort((a, b) => order(skipped[a.id] ?? 0, skipped[b.id] ?? 0) || order(again(a), again(b)));
  return (first?.id === afterId ? second : first) ?? first ?? null;
}

/** Opens a sentence on the Write screen. */
export const openSentence = (s: Store, id: string, full = false): Partial<Store> => ({
  current: { id, step: 0, slips: {}, ...(full ? { full } : {}) },
  place: !s.sentences[id] && LIBRARY.some((x) => x.id === id) ? id : s.place,
});

/** Opens a sentence on the Speak screen. */
export const openToSay = (s: Store, id: string): Partial<Store> => ({
  say: { ...s.say, current: id, place: !s.say.sentences[id] && LIBRARY.some((x) => x.id === id) ? id : s.say.place },
});

/**
 * Switching between Write and Speak keeps the sentence on the screen, unless it is already done in the
 * other mode, or another one is half written there. Each mode keeps its own place in the library.
 */
export function carryOver(s: Store, to: Mode): Partial<Store> {
  if (to === 'say') {
    const id = s.current?.id;
    return id && !isSaid(s, id) ? { say: { ...s.say, current: id } } : {};
  }
  const id = s.say.current;
  if (!id || isWritten(s, id) || id === s.current?.id || (s.current && s.current.step > 0)) return {};
  return { current: { id, step: 0, slips: {} } };
}

const without = <T,>(all: Record<string, T>, id: string): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));

const oneMore = (p: SentenceProgress | undefined, now: number): SentenceProgress => ({ n: (p?.n ?? 0) + 1, last: now });

/** Records a sentence that was said right on the Speak screen. It still has to be written on Write. */
export const finishSaying = (s: Store, id: string, now = Date.now()): Partial<Store> => ({
  say: { ...s.say, current: s.say.current === id ? null : s.say.current, skipped: without(s.say.skipped, id), sentences: { ...s.say.sentences, [id]: oneMore(s.say.sentences[id], now) } },
});

/** Records a sentence finished on the Write screen: it goes into the history. Said right there, it counts for Speak too. */
export function finishSentence(s: Store, id: string, now = Date.now(), said = false): Partial<Store> {
  const times = (s.sentences[id]?.said ?? 0) + (said ? 1 : 0);
  return { ...(said ? finishSaying(s, id, now) : {}), count: s.count + 1, current: null, skipped: without(s.skipped, id), sentences: { ...s.sentences, [id]: { ...oneMore(s.sentences[id], now), ...(times ? { said: times } : {}) } } };
}

export const skipSentence = (s: Store, id: string, now = Date.now()): Partial<Store> => (isWritten(s, id) ? {} : { skipped: { ...s.skipped, [id]: now } });
export const skipSaying = (s: Store, id: string, now = Date.now()): Partial<Store> => (isSaid(s, id) ? {} : { say: { ...s.say, skipped: { ...s.say.skipped, [id]: now } } });

function mark(track: Pick<Store, 'sentences' | 'skipped'>, ids: string[], on: boolean, now: number): Pick<Store, 'sentences' | 'skipped'> {
  const sentences = { ...track.sentences };
  let { skipped } = track;
  ids.forEach((id, i) => {
    if (!sentences[id]) return;
    const { again: _was, ...p } = sentences[id];
    sentences[id] = on ? { ...p, again: now + i } : p;
    skipped = without(skipped, id);
  });
  return { sentences, skipped };
}

/** Lets done sentences be suggested again, or takes that back: where they were written, where they were said, or both. */
export function suggestAgain(s: Store, ids: string[], on: boolean, now = Date.now(), modes: Mode[] = ['write', 'say']): Partial<Store> {
  // A sentence that is open but not started makes way for the marked one, or closes when its mark is taken back.
  const closes = (id: string) => on || ids.includes(id);
  return {
    ...(modes.includes('write') ? { ...mark(s, ids, on, now), current: s.current?.step === 0 && closes(s.current.id) ? null : s.current } : {}),
    ...(modes.includes('say') ? { say: { ...s.say, ...mark(s.say, ids, on, now), current: s.say.current && closes(s.say.current) ? null : s.say.current } } : {}),
  };
}

/** Forgets that a sentence was written, once it is deleted or its text has changed. */
export const forgetSentence = (s: Store, id: string): Partial<Store> => ({
  sentences: without(s.sentences, id), skipped: without(s.skipped, id), current: s.current?.id === id ? null : s.current,
  say: { ...s.say, sentences: without(s.say.sentences, id), skipped: without(s.say.skipped, id), current: s.say.current === id ? null : s.say.current },
});

/** What the history says about a sentence that was written, said or both. */
export function pastOf(s: Store, id: string) {
  const w = s.sentences[id];
  const p = s.say.sentences[id];
  return { written: w ? w.n - (w.said ?? 0) : 0, said: p?.n ?? 0, last: Math.max(w?.last ?? 0, p?.last ?? 0), again: !!(w?.again || p?.again) };
}

/** The history of both modes, or of one, latest first. */
export function history(s: Store, mode?: Mode): Sentence[] {
  const last = (id: string) => (mode === 'write' ? s.sentences[id]?.last ?? 0 : mode === 'say' ? s.say.sentences[id]?.last ?? 0 : pastOf(s, id).last);
  const done = (id: string) => (mode !== 'say' && !!s.sentences[id]) || (mode !== 'write' && !!s.say.sentences[id]);
  return [...s.own, ...LIBRARY].filter((x) => done(x.id)).sort((a, b) => last(b.id) - last(a.id));
}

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
