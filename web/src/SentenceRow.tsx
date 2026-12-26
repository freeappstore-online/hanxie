import type { ReactNode } from 'react';
import { useToast } from '@freeappstore/sdk/ui';
import { Icon } from './icons';
import { plainPinyin } from './lib/pinyin';
import { speak } from './lib/speech';
import { type Sentence, sentenceText } from './lib/types';
import { useSpeechSettings } from './settings';

const pinyinOf = (s: Sentence) => s.words.map((w) => (w.py || w.t) + w.after.replace(/[，、]/g, ',').replace(/。/g, '.').replace(/！/g, '!').replace(/？/g, '?')).join(' ');

/** Whether a sentence fits a search in English, pinyin or characters. */
export function matches(s: Sentence, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const plain = plainPinyin(q);
  return s.en.toLowerCase().includes(q) || sentenceText(s).includes(q) || s.words.some((w) => w.gloss.toLowerCase() === q)
    || (plain.length > 1 && plain === q.replace(/[^a-z]/g, '') && s.words.map((w) => plainPinyin(w.py)).join('').includes(plain));
}

/** Reads a sentence aloud, and says so when the phone has no voice for it. */
export function useHear() {
  const toast = useToast();
  const { rate, voice } = useSpeechSettings();
  return async (s: Sentence) => {
    if ((await speak(sentenceText(s), { rate, voice })) === 'failed') toast.show('No Mandarin voice answered. Add a Chinese voice in your phone’s speech settings.', { variant: 'error' });
  };
}

export function Row({ s, verb, done, note, onOpen, onHear, children }: { s: Sentence; /** What tapping it lets you do. */ verb: 'Write' | 'Say'; done?: boolean; note?: string; onOpen: () => void; onHear: () => void; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-end border-b border-line last:border-b-0">
      <button type="button" onClick={onOpen} aria-label={`${verb}: ${s.en || sentenceText(s)}`} className="flex min-h-14 min-w-0 flex-[1_1_9rem] flex-col items-start border-0 bg-transparent py-2 pl-3 text-left text-ink">
        <span className="t-zh text-[calc(1.25rem*var(--zh-size))] leading-snug" lang="zh-CN">{sentenceText(s)}</span>
        <span className="t-py text-[calc(0.875rem*var(--py-size))] text-accent-deep">{pinyinOf(s)}</span>
        {s.en && <span className="t-en text-[calc(0.875rem*var(--en-size))] text-muted">{s.en}</span>}
        {note && <span className="text-sm text-muted">{note}</span>}
      </button>
      {done && <span role="img" aria-label="Done" className="text-success"><Icon name="check" size={18} /></span>}
      <IconButton name="hear" label={`Hear ${sentenceText(s)}`} onClick={onHear} />
      {children}
    </li>
  );
}

export function IconButton({ name, label, onClick }: { name: 'hear' | 'edit' | 'bin'; label: string; onClick: () => void }) {
  return <button type="button" aria-label={label} onClick={onClick} className="flex h-11 w-11 shrink-0 items-center justify-center border-0 bg-transparent text-ink"><Icon name={name} size={20} /></button>;
}
