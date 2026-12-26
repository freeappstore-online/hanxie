import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { HANZI_FONTS, LATIN_FONTS, familyOf, inRanges } from './fonts';
import { LIBRARY } from './library';
import { sentenceText } from './types';

const list = (font: string) => JSON.parse(readFileSync(`public/data/v1/fonts/${font}/list.json`, 'utf8')) as [string, string, string][];

it('reads unicode ranges', () => {
  expect(inRanges('U+20,U+4E00-4E01', 0x4e01)).toBe(true);
  expect(inRanges('U+20,U+4E00-4E01', 0x4e02)).toBe(false);
});

it('leaves the standard font alone and falls back to the phone for the others', () => {
  expect(familyOf('zh', 'standard')).toBeUndefined();
  expect(familyOf('zh', 'gone')).toBeUndefined();
  expect(familyOf('zh', 'kai')).toMatch(/^"hx-kai", "PingFang SC"/);
  expect(familyOf('en', 'phone')).toBe('system-ui, sans-serif');
});

it.each(HANZI_FONTS.filter((f) => f.file).map((f) => f.value))('%s has a file for every character of the library', (font) => {
  const files = list(font);
  const chars = [...new Set(LIBRARY.map(sentenceText).join('').replace(/\P{Script=Han}/gu, ''))];
  expect(chars.filter((c) => !files.some(([, , ranges]) => inRanges(ranges, c.codePointAt(0)!)))).toEqual([]);
  expect(files.every(([name]) => existsSync(`public/data/v1/fonts/${font}/${name}`))).toBe(true);
});

it.each(LATIN_FONTS.filter((f) => f.file).map((f) => f.value))('%s has every pinyin letter in both weights', (font) => {
  for (const weight of ['400', '700']) {
    const files = list(font).filter((f) => f[1] === weight);
    expect([...'azāáǎàēéěèīíǐìōóǒòūúǔùüǖǘǚǜ’'].filter((c) => !files.some(([, , ranges]) => inRanges(ranges, c.codePointAt(0)!)))).toEqual([]);
  }
});
