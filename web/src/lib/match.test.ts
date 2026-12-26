import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Dict } from './data';
import { LIBRARY } from './library';
import { follow, judge, numberWords, spokenForms } from './match';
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

describe('what stands under each character', () => {
  const under = (id: string, heard: string) => Object.entries(say(id, heard).under).map(([k, v]) => `${k}=${v.map((u) => u.t + { right: '', near: '?', wrong: '!', around: '~' }[u.fit] + (u.extra ? '+' : '')).join('')}`).join(' ');
  it('puts what was heard with the character it was said for', () => {
    expect(under('我想喝水。', '我想喝水')).toBe('0:0=我 1:0=想 2:0=喝 3:0=水');
    expect(under('我想喝水。', '我想喝茶')).toBe('0:0=我 1:0=想 2:0=喝 3:0=茶!');
    expect(under('他是我朋友。', '她是我朋友')).toBe('0:0=她 1:0=是 2:0=我 3:0=朋 3:1=友');
  });
  it('fills the sentence from its start while it is being said', () => {
    expect(under('我想喝水。', '我')).toBe('0:0=我');
    expect(under('我想喝水。', '我要')).toBe('0:0=我 1:0=要!');
    expect(under('谢谢。', '谢')).toBe('0:0=谢');
    expect(under('我想喝水。', '他')).toBe('0:0=他!');
  });
  it('leaves out what was not heard and keeps extra words with the character before them', () => {
    expect(under('我想喝水。', '我喝水')).toBe('0:0=我 2:0=喝 3:0=水');
    expect(under('我想喝水。', '我不想喝水')).toBe('0:0=我不!+ 1:0=想 2:0=喝 3:0=水');
    expect(under('我想喝水。', '嗯我想喝水啊')).toBe('0:0=嗯~+我 1:0=想 2:0=喝 3:0=水啊~+');
  });
  it('tells a sound that is easy to mix up from a wrong one', () => {
    expect(under('我想喝水。', '我想喝岁')).toBe('0:0=我 1:0=想 2:0=喝 3:0=岁?');
  });
  it('keeps digits and letters with their word', () => {
    expect(under('我用WeChat。', '我用微信')).toBe('0:0=我 1:0=用 2:-1=微~信~');
    expect(under('我家有3口人。', '我家有三口人')).toContain('=三');
  });
});

describe('saying it word by word', () => {
  const go = (id: string, heard: string | string[], word = 0, used = 0) => {
    const f = follow(words(id), { word, used }, [heard].flat(), dict);
    return `${f.word}/${f.used} ${Object.entries(f.under).map(([k, v]) => `${k}=${v.map((u) => u.t + { right: '', near: '?', wrong: '!', around: '~' }[u.fit]).join('')}`).join(' ')}`.trim();
  };
  it('goes on only when the word was said right', () => {
    expect(go('我想喝水。', '我')).toBe('1/1 0:0=我');
    expect(go('我想喝水。', '他')).toBe('0/0 0:0=他!');
    expect(go('我想喝水。', '他我')).toBe('1/2 0:0=我');
    expect(go('我想喝水。', '我要', 1, 1)).toBe('1/1 1:0=要!');
    expect(go('我想喝水。', '我要想', 1, 1)).toBe('2/3 1:0=想');
    expect(go('我想喝水。', '我想喝水')).toBe('4/4 0:0=我 1:0=想 2:0=喝 3:0=水');
    expect(go('我想喝水。', '水', 2)).toBe('2/0 2:0=水!');
    expect(go('我想喝水。', '岁', 3)).toBe('3/0 3:0=岁?');
  });
  it('waits for every character of a longer word', () => {
    expect(go('他是我朋友。', '她是我朋')).toBe('3/3 0:0=她 1:0=是 2:0=我 3:0=朋');
    expect(go('他是我朋友。', '朋水', 3)).toBe('3/0 3:0=朋 3:1=水!');
    expect(go('他是我朋友。', '朋水朋', 3)).toBe('3/0 3:0=朋');
    expect(go('他是我朋友。', '朋水朋友', 3)).toBe('4/4 3:0=朋 3:1=友');
  });
  it('takes the best of several versions, digits and other letters', () => {
    expect(go('我想喝水。', ['我水', '我想'])).toBe('2/2 0:0=我 1:0=想');
    expect(go('现在八点。', '现在8点')).toMatch(/^3\/4|^2\/4/);
    expect(go('我用WeChat。', '我用微信')).toBe('3/4 0:0=我 1:0=用 2:-1=微信');
  });
  it('gets through every library sentence', () => {
    for (const s of LIBRARY) expect(follow(s.words, { word: 0, used: 0 }, [sentenceText(s).replace(/[^\p{Script=Han}]/gu, '')], new Map()).word, s.id).toBe(s.words.length);
  });
});
