import raw from '../generated/library.json';
import type { Dict } from './data';
import { CHARS, PARTS } from './characters';
import { withToneChanges } from './pinyin';
import { type Sentence, type Topic, type Word, isHan, sentenceText } from './types';

type RawWord = [t: string, py: string, gloss: string, after?: string, say?: string];

const data = raw as unknown as { topics: { title: string; sentences: { words: RawWord[]; en: string }[] }[]; words: RawWord[] };

/** The first short sense of a dictionary entry: "to look at; to see" is "look at". */
export function brief(meaning: string): string {
  const senses = meaning.split(';')
    .map((s) => s.replace(/\([^)]*\)/g, '').split(',')[0].trim().replace(/^(?:to be|to|an?|the) /, '').replace(/[ .]+$/, ''))
    .filter((s) => s && !/^(?:phonetic|used in|see|variant|surname|abbr)\b/.test(s));
  const pick = senses.find((s) => s.length <= 16) ?? senses[0] ?? '';
  return pick.length > 24 ? `${pick.slice(0, 22).trimEnd()}…` : pick;
}

export const NO_MEANING = '(no meaning alone)';

/** What one character means by itself, read as `syllable` ("zhang3") when that is known. */
export function charMeaning(char: string, syllable: string | undefined, dict?: Dict): string {
  const own = CHARS[`${char}=${syllable?.toLowerCase()}`] ?? CHARS[char];
  if (own) return own;
  const readings = dict?.get(char) ?? [];
  const entry = readings.find(([py]) => py === syllable) ?? readings[0];
  return (entry && brief(entry[1])) || NO_MEANING;
}

/** What each character adds to a word; undefined for a single character, which its word's meaning already explains. */
export function partsOf(t: string, numbered?: string, dict?: Dict): string[] | undefined {
  const chars = [...t];
  if (chars.length < 2 || !chars.every(isHan)) return undefined;
  if (PARTS[t]) return PARTS[t];
  const syllables = numbered?.split(' ') ?? [];
  return chars.map((c, i) => charMeaning(c, syllables.length === chars.length ? syllables[i] : undefined, dict));
}

const withParts = (chars?: string[]) => (chars ? { chars } : {});
const toWord = ([t, py, gloss, after = '', say]: RawWord): Word => ({ t, py, gloss, after, ...(say ? { say } : {}), ...withParts(partsOf(t)) });

export const TOPICS: Topic[] = data.topics.map((topic) => ({
  title: topic.title,
  sentences: topic.sentences.map(({ words, en }): Sentence => {
    const list = withToneChanges(words.map(toWord));
    return { id: sentenceText({ words: list }), words: list, en };
  }),
}));

export const LIBRARY: Sentence[] = TOPICS.flatMap((t) => t.sentences);

/** How the library reads and explains a word; used first for added sentences. */
export const KNOWN = new Map<string, Word>(data.words.map((w) => [w[0], toWord(w)]));
