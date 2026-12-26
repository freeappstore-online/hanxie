import { beforeEach, describe, expect, it } from 'vitest';
import { LIBRARY } from './library';
import { type Store, carryOver, finishSaying, finishSentence, forgetSentence, history, openToSay, pastOf, pickNext, skipSaying, suggestAgain } from './progress';

const empty = (): Store => ({ chars: {}, words: {}, sentences: {}, skipped: {}, place: null, count: 0, own: [], current: null, say: { sentences: {}, skipped: {}, place: null, current: null }, mode: 'write' });
const [a, b, c] = LIBRARY.map((s) => s.id);
let s: Store;
const go = (p: Partial<Store>) => { s = { ...s, ...p }; };
beforeEach(() => { s = empty(); });

describe('Write and Speak keep their own lists', () => {
  it('still suggests a said sentence on Write, not on Speak', () => {
    go(finishSaying(s, a, 1));
    expect(pickNext(s, null, 'say')?.id).toBe(b);
    expect(pickNext(s, null)?.id).toBe(a);
    expect(pastOf(s, a)).toEqual({ written: 0, said: 1, last: 1, again: false });
  });
  it('counts a sentence said on Write for both', () => {
    go(finishSentence(s, a, 5, true));
    expect(pickNext(s, null, 'say')?.id).toBe(b);
    expect(pickNext(s, null)?.id).toBe(b);
    expect(pastOf(s, a)).toMatchObject({ written: 0, said: 1 });
  });
  it('puts skipped ones last in their own mode only', () => {
    go(skipSaying(s, a, 1));
    expect(pickNext(s, a, 'say')?.id).toBe(b);
    expect(pickNext(s, null)?.id).toBe(a);
  });
  it('marks and unmarks both, or one mode', () => {
    go(finishSentence(s, a, 1)); go(finishSaying(s, a, 2));
    go(suggestAgain(s, [a], true, 3, ['say']));
    expect(s.sentences[a].again).toBeUndefined();
    expect(pickNext(s, null, 'say')?.id).toBe(a);
    go(suggestAgain(s, [a], true, 4));
    expect(pickNext(s, null)?.id).toBe(a);
    go(suggestAgain(s, [a], false, 5));
    expect(pastOf(s, a).again).toBe(false);
  });
  it('does not add a sentence to a mode it was not done in', () => {
    go(finishSaying(s, a, 1)); go(suggestAgain(s, [a], true, 2));
    expect(s.sentences[a]).toBeUndefined();
  });
  it('lists both in the history, latest first', () => {
    go(finishSentence(s, a, 1)); go(finishSaying(s, b, 2)); go(finishSaying(s, a, 3));
    expect(history(s).map((x) => x.id)).toEqual([a, b]);
    expect(history(s, 'write').map((x) => x.id)).toEqual([a]);
  });
  it('forgets a deleted sentence in both', () => {
    go(finishSaying(s, a, 1)); go(openToSay(s, a)); go(forgetSentence(s, a));
    expect(s.say).toMatchObject({ sentences: {}, current: null });
  });
});

describe('switching', () => {
  it('takes the sentence along', () => {
    go({ current: { id: c, step: 0, slips: {} } }); go(carryOver(s, 'say'));
    expect(s.say.current).toBe(c);
    go(openToSay(s, b)); go(carryOver(s, 'write'));
    expect(s.current?.id).toBe(b);
  });
  it('keeps one that is half written', () => {
    go({ current: { id: c, step: 1, slips: {} } }); go(openToSay(s, b));
    expect(carryOver(s, 'write')).toEqual({});
  });
  it('leaves out one already done there', () => {
    go(finishSaying(s, c, 1)); go({ current: { id: c, step: 0, slips: {} } });
    expect(carryOver(s, 'say')).toEqual({});
  });
});
