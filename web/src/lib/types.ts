/** One word of a sentence. */
export interface Word {
  /** The characters (or, in added sentences, any other text such as "WeChat" or "3"). */
  t: string;
  /** Pinyin with tone marks, as spoken in this sentence. */
  py: string;
  /** What the word means in this sentence. */
  gloss: string;
  /** In a word of several characters: what each of them means by itself. */
  chars?: string[];
  /** Punctuation that follows the word. */
  after: string;
  /** Text to read aloud when the word's own characters would be read differently on their own. */
  say?: string;
}

export interface Sentence {
  /** Library sentences use their own text as id, so progress survives reordering. */
  id: string;
  words: Word[];
  en: string;
  own?: boolean;
  /** Characters with no stroke data: shown already written. */
  skip?: string[];
}

export interface Topic {
  title: string;
  sentences: Sentence[];
}

const HAN = /^\p{Script=Han}$/u;
export const isHan = (char: string) => HAN.test(char);
export const sentenceText = (s: Pick<Sentence, 'words'>) => s.words.map((w) => w.t + w.after).join('');

/** A character to write: which word, and which place in that word. */
export interface Step {
  word: number;
  at: number;
  char: string;
}

export function stepsOf(s: Sentence): Step[] {
  return s.words.flatMap((w, word) =>
    [...w.t].flatMap((char, at) => (isHan(char) && !s.skip?.includes(char) ? [{ word, at, char }] : [])),
  );
}
