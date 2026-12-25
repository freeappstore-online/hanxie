import { useSyncExternalStore } from 'react';
import { LIBRARY } from './library';
import type { Sentence } from './types';

export interface SentenceProgress {
  /** Times written to the end. */
  n: number;
  /** Step on the review ladder below. */
  level: number;
  /** When it comes back, in ms. */
  due: number;
  /** Value of `count` when it was last written. */
  at: number;
}

export interface Store {
  /** Clean writes in a row for each character. */
  chars: Record<string, number>;
  sentences: Record<string, SentenceProgress>;
  /** Sentences finished so far. */
  count: number;
  own: Sentence[];
  /** The sentence on the Write screen and the characters written in it. */
  current: { id: string; step: number; slips: Record<number, number> } | null;
}

const KEY = 'hanxie:v1:store';
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const LADDER = [10 * MIN, DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY, 90 * DAY];
/** A sentence never comes back before this many others. */
const GAP = 3;

const empty = (): Store => ({ chars: {}, sentences: {}, count: 0, own: [], current: null });

export function readStore(text: string | null): Store {
  try {
    const v = JSON.parse(text ?? '') as Partial<Store> | null;
    const obj = <T,>(x: T | undefined, fallback: T): T => (x && typeof x === 'object' && Array.isArray(x) === Array.isArray(fallback) ? x : fallback);
    if (!v || typeof v !== 'object') return empty();
    const own = obj(v.own, []).filter((s) => s && typeof s.id === 'string' && Array.isArray(s.words) && s.words.length > 0);
    const current = v.current && typeof v.current.id === 'string' && Number.isInteger(v.current.step) ? { ...v.current, slips: obj(v.current.slips, {}) } : null;
    return { chars: obj(v.chars, {}), sentences: obj(v.sentences, {}), count: Number(v.count) || 0, own, current };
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

/** What to write next: a review that is due, or else the next unwritten sentence. */
export function pickNext(s: Store, afterId: string | null, now = Date.now()): Sentence {
  const all = [...s.own, ...LIBRARY];
  const others = all.filter((x) => x.id !== afterId);
  const due = others
    .filter((x) => { const p = s.sentences[x.id]; return p && p.due <= now && s.count - p.at >= GAP; })
    .sort((a, b) => s.sentences[a.id].due - s.sentences[b.id].due);
  // New sentences continue from where the last one stood in the list.
  const from = all.findIndex((x) => x.id === afterId) + 1;
  const fresh = [...all.slice(from), ...all.slice(0, from)].find((x) => !s.sentences[x.id] && x.id !== afterId);
  // At least every third sentence is new while there are new ones.
  if (due.length && !(fresh && s.count % 3 === 2)) return due[0];
  if (fresh) return fresh;
  return [...others].sort((a, b) => s.sentences[a.id].due - s.sentences[b.id].due)[0] ?? all[0];
}

/** Records a finished sentence. `clean` is the share of characters written without a slip. */
export function finishSentence(s: Store, id: string, clean: number, now = Date.now()): Partial<Store> {
  const before = s.sentences[id];
  const level = !before ? (clean >= 0.7 ? 1 : 0) : clean >= 0.7 ? Math.min(before.level + 1, LADDER.length - 1) : clean >= 0.4 ? before.level : 0;
  const count = s.count + 1;
  return { count, current: null, sentences: { ...s.sentences, [id]: { n: (before?.n ?? 0) + 1, level, due: now + LADDER[level], at: count } } };
}

/** Records one written character: a clean write fades its outline, a slip brings it back a step. */
export function finishChar(s: Store, char: string, slips: number): Partial<Store> {
  const before = s.chars[char] ?? 0;
  return { chars: { ...s.chars, [char]: slips === 0 ? Math.min(before + 1, 9) : Math.max(0, Math.min(before, 4) - (slips > 2 ? 2 : 1)) } };
}

/** How strongly to show the outline under a character: 1 at first, 0 once it is known. */
export const outlineStrength = (cleanRuns: number, fadeAfter: number) => Math.max(0, 1 - cleanRuns / fadeAfter);
