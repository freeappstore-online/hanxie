/** The four kinds of text whose font and size can be set. */
export const PARTS = [
  { key: 'zh', label: 'Characters' },
  { key: 'py', label: 'Pinyin' },
  { key: 'gl', label: 'Meanings' },
  { key: 'en', label: 'Translation' },
] as const;
export type PartKey = (typeof PARTS)[number]['key'];

/** The store's apps use its own fonts and the ones already on the phone, so nothing has to load. */
export interface FontChoice { value: string; label: string; css?: string }

const PHONE: FontChoice = { value: 'phone', label: 'Phone’s own', css: 'system-ui, sans-serif' };

export const HANZI_FONTS: FontChoice[] = [{ value: 'standard', label: 'Standard' }, PHONE];

export const LATIN_FONTS: FontChoice[] = [
  { value: 'standard', label: 'Standard' },
  PHONE,
  { value: 'book', label: 'Book', css: 'ui-serif, Georgia, serif' },
  { value: 'typewriter', label: 'Typewriter', css: 'ui-monospace, Menlo, monospace' },
];

export const fontsFor = (part: PartKey) => (part === 'zh' ? HANZI_FONTS : LATIN_FONTS);

export const SIZE = { min: 70, max: 200, step: 10, default: 100 };

/** The CSS font-family of a choice, or undefined to leave the app's standard one. */
export const familyOf = (part: PartKey, value: string) => fontsFor(part).find((f) => f.value === value)?.css;
