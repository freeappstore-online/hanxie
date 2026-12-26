// Fonts for the sentences. They come with the app's data, not with the app: a font's files are fetched
// when it is chosen and kept on the device, so it also works offline from then on.
import { fetchKept } from './data';
import { LIBRARY } from './library';
import { sentenceText } from './types';

/** The four kinds of text whose font and size can be set. */
export const PARTS = [
  { key: 'zh', label: 'Characters' },
  { key: 'py', label: 'Pinyin' },
  { key: 'gl', label: 'Meanings' },
  { key: 'en', label: 'Translation' },
] as const;
export type PartKey = (typeof PARTS)[number]['key'];

const PHONE_ZH = '"PingFang SC", "Noto Sans SC", "Noto Sans CJK SC", "Microsoft YaHei", system-ui, sans-serif';

/** `file` is the font's folder in the data; a font without one is already on the phone. */
export interface FontChoice { value: string; label: string; file?: boolean; css?: string }

export const HANZI_FONTS: FontChoice[] = [
  { value: 'standard', label: 'Standard' },
  { value: 'kai', label: 'Kai 楷', file: true },
  { value: 'song', label: 'Song 宋', file: true },
  { value: 'hand', label: 'Handwritten', file: true },
  { value: 'brush', label: 'Brush', file: true },
  { value: 'round', label: 'Playful', file: true },
];

export const LATIN_FONTS: FontChoice[] = [
  { value: 'standard', label: 'Standard' },
  { value: 'phone', label: 'Phone’s own', css: 'system-ui, sans-serif' },
  { value: 'learner', label: 'Learner', file: true },
  { value: 'book', label: 'Book', file: true },
  { value: 'rounded', label: 'Rounded', file: true },
  { value: 'pen', label: 'Handwritten', file: true },
];

export const fontsFor = (part: PartKey) => (part === 'zh' ? HANZI_FONTS : LATIN_FONTS);

export const SIZE = { min: 70, max: 200, step: 10, default: 100 };

/** The CSS font-family of a choice, or undefined to leave the app's standard one. */
export function familyOf(part: PartKey, value: string): string | undefined {
  const font = fontsFor(part).find((f) => f.value === value);
  if (font?.css) return font.css;
  if (font?.file) return `"hx-${value}", ${part === 'zh' ? PHONE_ZH : 'system-ui, sans-serif'}`;
  return undefined;
}

type FontFile = [name: string, weight: string, ranges: string];

export function inRanges(ranges: string, code: number): boolean {
  return ranges.split(',').some((r) => {
    const [from, to = from] = r.trim().slice(2).split('-').map((hex) => parseInt(hex, 16));
    return code >= from && code <= to;
  });
}

const lists = new Map<string, Promise<FontFile[]>>();
const files = new Map<string, Promise<void>>();

function kept<T>(map: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  let p = map.get(key);
  if (!p) {
    p = make();
    map.set(key, p);
    p.catch(() => map.delete(key));
  }
  return p;
}

const PUNCTUATION = '，。！？、：；“”';
const LETTERS = 'azāǎǜ’';
let libraryChars = '';

/** Fetches the parts of a font that these characters and the whole library need. */
export async function loadFont(part: PartKey, value: string, more = ''): Promise<void> {
  if (!fontsFor(part).find((f) => f.value === value)?.file) return;
  if (part === 'zh') libraryChars ||= [...new Set(LIBRARY.map(sentenceText).join('') + PUNCTUATION)].join('');
  const codes = [...new Set(part === 'zh' ? libraryChars + more : LETTERS)].map((c) => c.codePointAt(0)!);
  const base = `/data/v1/fonts/${value}`;
  const list = await kept(lists, value, async () => (await fetchKept(`${base}/list.json`)).json() as Promise<FontFile[]>);
  await Promise.all(list
    .filter(([, , ranges]) => codes.some((code) => inRanges(ranges, code)))
    .map(([name, weight, ranges]) => kept(files, `${value}/${name}`, async () => {
      const data = await (await fetchKept(`${base}/${name}`)).arrayBuffer();
      document.fonts.add(await new FontFace(`hx-${value}`, data, { weight, unicodeRange: ranges }).load());
    })));
}
