import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Dict } from './data';
import { LIBRARY } from './library';
import { withToneChanges } from './pinyin';
import { analyse, explain, needsResplit, resplit } from './segment';
import { type Word, sentenceText } from './types';

const dict: Dict = new Map();
for (const file of readdirSync('public/data/v1/dict')) {
  for (const line of readFileSync(`public/data/v1/dict/${file}`, 'utf8').split('\n')) {
    const [t, py, gloss] = line.split('\t');
    if (py) dict.set(t, [...(dict.get(t) ?? []), [py, gloss]]);
  }
}
const split = (text: string) => analyse(text, dict).map((w) => w.t).join(' ');

describe('splitting added sentences', () => {
  it.each([
    '有 十一 个 人', '三 个 人', '几个 人', '多少 个 人', '第一 个 人', '一 百 个 人', '四十 一 个 人', '一 百 二十 一 个 人',
    '三 家 人', '这 家 人 很 好', '三 名 学生', '二十 一 号', '五十 几个 人', '两 本 书', '五 个 半 小时', '一个半 小时',
  ])('keeps the counting character apart: %s', (want) => expect(split(want.replaceAll(' ', ''))).toBe(want));
  it.each([
    '这 是 我 个人 的 看法', '他 一个人 住', '每个人 都 来', '三 年级', '五 分钟', '十 分钟', '十分 高兴', '一会儿', '一起 去', '一家人',
    '星期一 我 去', '十一月', '三月份', '一 下雨 就 冷', '万一 下雨',
  ])('keeps whole words whole: %s', (want) => expect(split(want.replaceAll(' ', ''))).toBe(want));
  it.each(['你 好 一点 了 吗', '请 把 门 关上', '我 去 学校', '今天 几 号', '我 不 想 去', '他 不 会 来', '我 到 了', '他 学 得 很 好'])(
    'prefers the plain words to a rare one: %s', (want) => expect(split(want.replaceAll(' ', ''))).toBe(want));
  it('separates digits and Latin letters from the Chinese after them', () => {
    expect(split('我有3个苹果。')).toBe('我 有 3 个 苹果');
    expect(split('11个人')).toBe('11 个 人');
    expect(split('他用iPhone打电话')).toBe('他 用 iPhone 打电话');
    expect(split('2,500块钱，现在3:30了')).toBe('2,500 块 钱 现在 3:30 了');
  });
  it('knows words that end in 儿', () => {
    expect(analyse('便宜一点儿', dict)[1]).toMatchObject({ t: '一点儿', py: 'yìdiǎnr', gloss: 'a little' });
  });
  it('keeps the first tone of 一 at the end of a number', () => {
    expect(withToneChanges(analyse('四十一个人', dict)).map((w) => w.py)).toEqual(['sìshí', 'yī', 'gè', 'rén']);
    expect(withToneChanges(analyse('一百', dict))[0].py).toBe('yì');
  });
  it('splits its library close to how it was written, with the whole dictionary', () => {
    const off = LIBRARY.filter((s) => split(sentenceText(s)) !== s.words.map((w) => w.t).join(' ')).map((s) => `${s.words.map((w) => w.t).join(' ')} | ${split(sentenceText(s))}`);
    if (process.env.SHOW) console.log(off.join('\n'));
    expect(off.length / LIBRARY.length).toBeLessThan(0.15);
  });
});

describe('sentences saved with a wrong split', () => {
  const w = (t: string, over: Partial<Word> = {}): Word => ({ ...explain(t, dict), ...over });
  it('puts right a number with 个人, and digits stuck to Chinese', () => {
    const words = [w('有'), w('十一'), w('个人', { after: '。' })];
    expect(needsResplit(words)).toBe(true);
    const fixed = resplit(words, dict);
    expect(fixed.map((x) => x.t + x.after)).toEqual(['有', '十一', '个', '人。']);
    expect(needsResplit(fixed)).toBe(false);
    expect(resplit([w('11个人', { py: '', gloss: '', after: '！' })], dict).map((x) => x.t + x.after)).toEqual(['11', '个', '人！']);
  });
  it('leaves corrections and other words alone', () => {
    const own = [w('十一'), w('个人', { gloss: 'people' })];
    expect(resplit(own, dict)).toEqual(own);
    expect(needsResplit([w('我'), w('个人')])).toBe(false);
  });
});
