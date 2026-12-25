import { describe, expect, it } from 'vitest';
import strokes from '../generated/strokes.json';
import type { Dict } from './data';
import { KNOWN, LIBRARY, TOPICS } from './library';
import { markSyllable, plainPinyin, withToneChanges, wordPinyin } from './pinyin';
import { type Store, finishChar, finishSentence, outlineStrength, pickNext, readStore } from './progress';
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
  it('goes through the library in order and brings sentences back', () => {
    let s: Store = empty();
    let id = pickNext(s, null, 0).id;
    expect(id).toBe(LIBRARY[0].id);
    const order = [id];
    let now = 0;
    for (let i = 0; i < 12; i++) {
      s = { ...s, ...finishSentence(s, id, 0, now) };
      now += 5 * 60_000;
      const next = pickNext(s, id, now).id;
      expect(next).not.toBe(id);
      id = next;
      order.push(id);
    }
    expect(order[1]).toBe(LIBRARY[1].id);
    expect(new Set(order).size).toBeLessThan(order.length); // reviews
    expect(new Set(order).size).toBeGreaterThan(5); // and new ones
  });
  it('continues after the sentence that was picked', () => {
    expect(pickNext(empty(), LIBRARY[100].id).id).toBe(LIBRARY[101].id);
  });
  it('survives damaged storage', () => {
    for (const bad of ['', '{', 'null', '[]', '{"own":3,"current":{"id":1}}']) expect(readStore(bad)).toMatchObject({ count: 0, own: [], current: null });
  });
});
