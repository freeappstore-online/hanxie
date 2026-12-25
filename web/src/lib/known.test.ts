import { describe, expect, it } from 'vitest';
import { LIBRARY } from './library';
import { filledSteps, finishWord, readStore } from './progress';
import { stepsOf } from './types';

const water = LIBRARY.find((s) => s.id === '我想喝水。')!;
const store = (v: object) => readStore(JSON.stringify(v));

describe('words written many times', () => {
  it('come filled in from the fifth time on', () => {
    let s = store({ words: { 我: 4 } });
    expect(filledSteps(s, water, 5).size).toBe(0);
    s = { ...s, ...finishWord(s, '我') };
    expect([...filledSteps(s, water, 5)]).toEqual([0]);
    expect(filledSteps(s, water, 0).size).toBe(0);
    expect(filledSteps(s, water, 10).size).toBe(0);
  });
  it('fills a word of several characters as a whole, and only that word', () => {
    const friend = LIBRARY.find((s) => s.words.some((w) => w.t === '朋友'))!;
    const filled = filledSteps(store({ words: { 朋友: 5, 朋: 9 } }), friend, 5);
    expect(stepsOf(friend).filter((_, i) => filled.has(i)).map((x) => x.char).join('')).toBe('朋友');
  });
  it('counts what the history of an earlier version holds, without what was only said', () => {
    const s = store({ sentences: { [water.id]: { n: 7, said: 2, last: 1 } } });
    expect(s.words).toEqual({ 我: 5, 想: 5, 喝: 5, 水: 5 });
    expect(filledSteps(s, water, 5).size).toBe(4);
    expect(store({ words: { 我: 1 }, sentences: { [water.id]: { n: 7, last: 1 } } }).words).toEqual({ 我: 1 });
  });
});
