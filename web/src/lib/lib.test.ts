import { describe, expect, it, vi } from 'vitest';
import strokes from '../generated/strokes.json';
import type { Dict } from './data';
import { KNOWN, LIBRARY, TOPICS } from './library';
import { markSyllable, plainPinyin, withToneChanges, wordPinyin } from './pinyin';
import { type Store, finishChar, finishSentence, forgetSentence, history, openSentence, outlineStrength, pickNext, readStore, skipSentence, suggestAgain } from './progress';
import { analyse, explain, splitSentences } from './segment';
import { isHan, sentenceText, stepsOf } from './types';

const empty = () => readStore(null);
const text = (id: string) => LIBRARY.find((s) => s.id === id)!;

describe('library', () => {
  it('has pinyin, a meaning and strokes for everything to write', () => {
    expect(LIBRARY.length).toBeGreaterThan(300);
    expect(new Set(LIBRARY.map((s) => s.id)).size).toBe(LIBRARY.length);
    for (const s of LIBRARY) {
      expect(s.en).toBeTruthy();
      expect(s.words.at(-1)!.after, s.id).toMatch(/[。！？]$/);
      for (const w of s.words) {
        expect([...w.t].every(isHan), s.id).toBe(true);
        expect(w.py && w.gloss, `${s.id} ${w.t}`).toBeTruthy();
      }
      for (const step of stepsOf(s)) expect(step.char in strokes, step.char).toBe(true);
    }
  });
  it('starts with the simplest sentences', () => {
    expect(LIBRARY[0].id).toBe('你好！');
    expect(TOPICS[0].sentences.every((s) => stepsOf(s).length <= 5)).toBe(true);
  });
  it('changes the tone of 不 and 一 with the word that follows', () => {
    const py = (id: string, t: string) => text(id).words.find((w) => w.t === t)!;
    expect(py('我不是老师。', '不').py).toBe('bú');
    expect(py('我不是老师。', '不').say).toBe('不是');
    expect(py('我不知道。', '不').py).toBe('bù');
    expect(py('我得走了。', '得').py).toBe('děi');
  });
});

describe('pinyin', () => {
  it('places tone marks', () => {
    expect(['hao3', 'xie4', 'liu2', 'gui4', 'nü3', 'lu:4', 'dou1', 'ma5', 'E4', 'er2'].map(markSyllable)).toEqual(['hǎo', 'xiè', 'liú', 'guì', 'nǚ', 'lǜ', 'dōu', 'ma', 'È', 'ér']);
  });
  it('writes words as they are said', () => {
    expect(wordPinyin('不错', 'bu4 cuo4')).toBe('búcuò');
    expect(wordPinyin('一起', 'yi1 qi3')).toBe('yìqǐ');
    expect(wordPinyin('一下', 'yi1 xia4')).toBe('yíxià');
    expect(wordPinyin('第一', 'di4 yi1')).toBe('dìyī');
    expect(wordPinyin('十一月', 'shi2 yi1 yue4')).toBe('shíyīyuè');
    expect(wordPinyin('女儿', 'nü3 er2')).toBe("nǚ'ér");
  });
  it('can be searched without tone marks', () => expect(plainPinyin("Nǐ hǎo, nǚ'ér")).toBe('nihaonver'));
});

describe('added sentences', () => {
  const dict: Dict = new Map([['悉尼', [['Xi1 ni2', 'Sydney']]], ['海', [['hai3', 'sea']]], ['不', [['bu4', 'not']]], ['行', [['xing2', 'OK'], ['hang2', 'row']]]]);
  it('splits text into sentences', () => {
    expect(splitSentences('你好！我是学生。\n很好')).toEqual(['你好！', '我是学生。', '很好']);
    expect(splitSentences('hello')).toEqual([]);
  });
  it('splits sentences into words with pinyin and meanings', () => {
    const words = analyse('我住在悉尼，很好。', dict);
    expect(words.map((w) => w.t + w.after)).toEqual(['我', '住', '在', '悉尼，', '很', '好。']);
    expect(words[3]).toMatchObject({ py: 'Xīní', gloss: 'Sydney' });
  });
  it('keeps other text and falls back to single characters', () => {
    const words = analyse('我用WeChat 3 天，海鼋。', dict);
    expect(words.map((w) => w.t)).toEqual(['我', '用', 'WeChat', '3', '天', '海', '鼋']);
    expect(explain('鼋', dict)).toMatchObject({ py: '', gloss: '' });
    const s = { id: 'x', words, en: '', own: true, skip: ['鼋'] };
    expect(stepsOf(s).map((x) => x.char)).toEqual(['我', '用', '天', '海']);
  });
  it('splits its own library the way it was written, almost always', () => {
    const dictless: Dict = new Map();
    const same = LIBRARY.filter((s) => analyse(sentenceText(s), dictless).map((w) => w.t).join(' ') === s.words.map((w) => w.t).join(' '));
    expect(same.length / LIBRARY.length).toBeGreaterThan(0.95);
  });
  it('changes tones after a correction too', () => {
    expect(withToneChanges(analyse('不是', dict)).map((w) => w.py)).toEqual(['bú', 'shì']);
    expect(KNOWN.get('大')!.gloss).toBe('big');
  });
});

describe('progress', () => {
  it('fades an outline with clean writes and brings it back after slips', () => {
    let s: Store = empty();
    for (let i = 0; i < 3; i++) s = { ...s, ...finishChar(s, '好', 0) };
    expect(outlineStrength(s.chars['好'], 3)).toBe(0);
    s = { ...s, ...finishChar(s, '好', 1) };
    expect(outlineStrength(s.chars['好'], 3)).toBeGreaterThan(0);
  });
  const run = (s: Store, ...changes: ((s: Store) => Partial<Store>)[]) => changes.reduce((at, change) => ({ ...at, ...change(at) }), s);
  const write = (id: string, now = 0) => (s: Store) => finishSentence(run(s, (x) => openSentence(x, id)), id, now);
  const L = LIBRARY.map((x) => x.id);

  it('suggests every sentence once, in order, and then nothing', () => {
    let s = empty();
    const order: string[] = [];
    for (let next = pickNext(s, null); next; next = pickNext(s, next.id)) {
      order.push(next.id);
      s = run(s, (x) => openSentence(x, next!.id), write(next.id, order.length));
    }
    expect(order).toEqual(L);
    expect(history(s).map((x) => x.id)).toEqual([...L].reverse());
  });
  it('brings back only what is marked, once', () => {
    let s = run(empty(), write(L[0], 1), write(L[1], 2), write(L[2], 3));
    expect(pickNext(s, L[2])!.id).toBe(L[3]);
    s = run(s, (x) => suggestAgain(x, [L[1]], true));
    expect(pickNext(s, L[2])!.id).toBe(L[1]);
    expect(pickNext(run(s, (x) => suggestAgain(x, [L[1]], false)), L[2])!.id).toBe(L[3]);
    const open = run(s, (x) => suggestAgain(x, [L[1]], false), (x) => openSentence(x, L[3]), (x) => suggestAgain(x, [L[0]], true));
    expect(open.current).toBeNull();
    expect(pickNext(open, null)!.id).toBe(L[0]);
    expect(pickNext(run(open, write(L[0])), L[0])!.id).toBe(L[3]);
    expect(run(open, (x) => openSentence(x, L[0]), (x) => suggestAgain(x, [L[0]], false)).current).toBeNull();
    s = run(s, write(L[1], 4));
    expect(pickNext(s, L[1])!.id).toBe(L[3]);
    expect(s.sentences[L[1]]).toEqual({ n: 2, last: 4 });
    expect(history(s)[0].id).toBe(L[1]);
  });
  it('keeps a skipped sentence out of the history and offers it last', () => {
    const s = run(empty(), (x) => openSentence(x, L[0]), (x) => skipSentence(x, L[0], 1));
    expect(history(s)).toEqual([]);
    expect(pickNext(s, L[0])!.id).toBe(L[1]);
    const rest = run(s, ...L.slice(1).map((id) => write(id)));
    expect(pickNext(rest, L.at(-1)!)!.id).toBe(L[0]);
    expect(pickNext(rest, L[0])!.id).toBe(L[0]);
  });
  it('offers new sentences of your own first, and a changed one again', () => {
    const own = { ...LIBRARY[5], id: 'own:1', own: true };
    let s: Store = { ...run(empty(), write(L[0]), write(L[1])), own: [own] };
    expect(pickNext(s, L[1])!.id).toBe('own:1');
    s = run(s, write('own:1'));
    expect(pickNext(s, 'own:1')!.id).toBe(L[2]);
    expect(pickNext(run(s, (x) => forgetSentence(x, 'own:1')), null)!.id).toBe('own:1');
  });
  it('continues after the sentence that was picked', () => {
    expect(pickNext(run(empty(), (s) => openSentence(s, L[100])), L[100])!.id).toBe(L[101]);
  });
  it('moves what the first version kept into the history', () => {
    const s = readStore(JSON.stringify({ chars: { 你: 2 }, count: 4, own: [], sentences: { [L[0]]: { n: 2, level: 1, due: 90_000_000, at: 4 } }, current: { id: L[0], step: 1, slips: {} } }));
    expect(s.sentences[L[0]]).toEqual({ n: 2, last: 3_600_000 });
    expect(s.current).toBeNull();
    expect(pickNext(s, null)!.id).toBe(L[1]);
  });
  it('keeps the place in a sentence that is not finished', () => {
    const open = run(empty(), (s) => openSentence(s, L[3]));
    expect(readStore(JSON.stringify(open)).current!.id).toBe(L[3]);
    const again = run(open, write(L[3]), (s) => openSentence(s, L[3]));
    expect(readStore(JSON.stringify(again)).current).toBeNull();
    expect(readStore(JSON.stringify({ ...again, current: { id: L[3], step: 1, slips: {} } })).current!.step).toBe(1);
  });
  it('reads the kept progress when the app starts', async () => {
    const kept = JSON.stringify(run(empty(), write(L[0], 1), (s) => openSentence(s, L[1])));
    vi.stubGlobal('localStorage', { getItem: () => kept, setItem: () => undefined });
    vi.resetModules();
    const { getStore } = await import('./progress');
    vi.unstubAllGlobals();
    expect(getStore()).toMatchObject({ count: 1, sentences: { [L[0]]: { n: 1 } }, current: { id: L[1] } });
  });
  it('survives damaged storage', () => {
    for (const bad of ['', '{', 'null', '[]', '{"own":3,"current":{"id":1}}']) expect(readStore(bad)).toMatchObject({ count: 0, own: [], current: null });
  });
});
