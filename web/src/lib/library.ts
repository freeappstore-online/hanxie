import raw from '../generated/library.json';
import { withToneChanges } from './pinyin';
import { type Sentence, type Topic, type Word, sentenceText } from './types';

type RawWord = [t: string, py: string, gloss: string, after?: string, say?: string];

const data = raw as unknown as { topics: { title: string; sentences: { words: RawWord[]; en: string }[] }[]; words: RawWord[] };
const toWord = ([t, py, gloss, after = '', say]: RawWord): Word => ({ t, py, gloss, after, ...(say ? { say } : {}) });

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
