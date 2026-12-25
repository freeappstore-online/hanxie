import { describe, expect, it } from 'vitest';
import { CHARS, PARTS } from './characters';
import type { Dict } from './data';
import { LIBRARY, brief, partsOf } from './library';
import { explain, withCharMeanings } from './segment';
import { isHan } from './types';

describe('character meanings', () => {
  const dict: Dict = new Map([
    ['家长', [['jia1 zhang3', 'parent']]],
    ['长处', [['chang2 chu4', 'strong point']]],
    ['踌躇', [['chou2 chu2', 'to hesitate']]],
    ['踌', [['chou2', '(bound form) to hesitate; to pace back and forth']]],
  ]);
  it('gives every character of every library word one', () => {
    for (const s of LIBRARY) for (const w of s.words) {
      const chars = [...w.t];
      if (!chars.every(isHan)) continue;
      if (chars.length === 1) expect(w.gloss, w.t).not.toBe('');
      else expect(w.chars?.filter(Boolean).length, w.t).toBe(chars.length);
      expect(w.chars ?? [], w.t).not.toContain('(no meaning alone)');
    }
  });
  it('is written so that every line can be read', () => {
    for (const [word, list] of Object.entries(PARTS)) expect(list.length, word).toBe([...word].length);
    for (const key of Object.keys(CHARS)) expect(key).toMatch(/^\p{Script=Han}(=[a-zü]+[1-4]|=[a-zü]+5)?$/u);
  });
  it('follows the reading in the word', () => {
    expect(partsOf('家长', 'jia1 zhang3', dict)).toEqual(['home', 'grow, chief']);
    expect(partsOf('长处', 'chang2 chu4', dict)).toEqual(['long', 'place']);
    expect(partsOf('好', 'hao3', dict)).toBeUndefined();
  });
  it('takes the rest from the dictionary, and leaves a gap where that is silent', () => {
    expect(explain('踌躇', dict).chars).toEqual(['hesitate', '(no meaning alone)']);
    expect(explain('踌', dict).gloss).toBe('hesitate');
    expect(brief('(literary) to be fond of, to like; x')).toBe('fond of');
  });
  it('fills in sentences saved without them and keeps corrections', () => {
    const old = [{ t: '长处', py: 'chángchù', gloss: 'strong point', after: '' }, { t: '你好', py: 'nǐ hǎo', gloss: 'hello', after: '', chars: ['mine', 'x'] }];
    expect(withCharMeanings(old, dict).map((w) => w.chars)).toEqual([['long', 'place'], ['mine', 'x']]);
  });
});
