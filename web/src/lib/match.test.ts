import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Dict } from './data';
import { LIBRARY } from './library';
import { judge, numberWords, spokenForms } from './match';
import { analyse } from './segment';
import { sentenceText } from './types';

const dict: Dict = new Map();
for (let n = 0; n < 256; n++) for (const line of readFileSync(`public/data/v1/dict/${n}.txt`, 'utf8').split('\n')) {
  const [word, py, meaning] = line.split('\t');
  if (meaning) dict.set(word, [...(dict.get(word) ?? []), [py, meaning]]);
}
const words = (id: string) => LIBRARY.find((s) => s.id === id)?.words ?? analyse(id, dict);
const say = (id: string, ...heard: string[]) => judge(words(id), heard, dict);

describe('numbers', () => {
  it('reads digits as they are said', () => {
    expect([5, 10, 12, 20, 105, 110, 1050, 2005, 10_000, 30_200].map(numberWords)).toEqual(['五', '十', '十二', '二十', '一百零五', '一百一十', '一千零五十', '二千零五', '一万', '三万零二百']);
    expect(spokenForms('8:30')).toContain('八点半');
    expect(spokenForms('8:05')).toContain('八点零五');
    expect(spokenForms('2026年')).toContain('二零二六年');
  });
});

describe('saying a sentence', () => {
  it('passes every library sentence said as written, with or without punctuation', () => {
    for (const s of LIBRARY) {
      expect(judge(s.words, [sentenceText(s).replace(/[^\p{Script=Han}]/gu, '')], new Map()), s.id).toMatchObject({ pass: true, cost: 0, missed: [] });
    }
  });
  it('does not pass a sentence when another one is said', () => {
    const bare = LIBRARY.map((s) => [s, sentenceText(s).replace(/[^\p{Script=Han}]/gu, '')] as const);
    const mixed: string[] = [];
    // The short ones are the easiest to mix up; every tenth of the others is enough.
    bare.forEach(([s, t], i) => {
      if ([...t].length > 3 && i % 10) return;
      for (const [o, u] of bare) if (s !== o && !u.includes(t) && judge(s.words, [u], dict).pass) mixed.push(`${s.id} <- ${o.id}`);
    });
    expect(mixed).toEqual([]);
  }, 60_000);
  it('accepts other characters with the same sound, digits and extra words around it', () => {
    expect(say('他是我朋友。', '她是我朋友').pass).toBe(true);
    expect(say('现在三点半。', '现在3:30').pass).toBe(true);
    expect(say('现在八点。', '现在8点').pass).toBe(true);
    expect(say('我今年三十岁。', '我今年30岁。').pass).toBe(true);
    expect(say('一共五十块。', '一共50元').pass).toBe(true);
    expect(say('我想喝水。', '嗯我想喝水').pass).toBe(true);
    expect(say('我想喝水。', '我想喝谁', '我想喝水').pass).toBe(true);
    expect(say('我用WeChat。', '我用微信').pass).toBe(true);
    expect(say('我家有3口人。', '我家有三口人').pass).toBe(true);
  });
  it('turns down another word and shows which', () => {
    expect(say('我想喝水。', '我想喝茶')).toMatchObject({ pass: false, missed: ['3:0'] });
    expect(say('我想喝水。', '我不想喝水').pass).toBe(false);
    expect(say('我要两个。', '我要四个').pass).toBe(false);
    expect(say('我想喝水。', '我想').pass).toBe(false);
    expect(say('你好吗？', '你好').pass).toBe(false);
    expect(say('谢谢。', '再见').pass).toBe(false);
    expect(say('我想喝水。', '').pass).toBe(false);
  });
});

describe('what was heard', () => {
  const fits = (id: string, heard: string) => say(id, heard).heard.map((p) => p.t + { right: '', wrong: '!', around: '~' }[p.fit]).join('');
  it('shows the words as recognized and marks the ones that do not fit', () => {
    expect(fits('我想喝水。', '我想喝茶')).toBe('我想喝茶!');
    expect(fits('他是我朋友。', '她是我朋友')).toBe('她是我朋友');
    expect(fits('我想喝水。', '嗯我想喝水')).toBe('嗯~我想喝水');
    expect(fits('我想喝水。', '我想')).toBe('我想');
    expect(fits('我用WeChat。', '我用WeChat')).toBe('我用WeChat');
    expect(fits('现在八点。', '现在8点')).toBe('现在八点');
  });
});
