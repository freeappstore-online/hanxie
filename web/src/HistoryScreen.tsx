import { useState } from 'react';
import { SearchInput } from '@freeappstore/sdk/ui';
import { Button } from './Button';
import { Row, matches, useHear } from './SentenceRow';
import { Icon } from './icons';
import { history, pastOf, suggestAgain, update, useStore } from './lib/progress';
import { type Sentence, sentenceText } from './lib/types';

function dayOf(ms: number, now = new Date()): string {
  const day = new Date(ms);
  const back = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n).toDateString();
  if (day.toDateString() === back(0)) return 'Today';
  if (day.toDateString() === back(1)) return 'Yesterday';
  return day.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', ...(day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** How a sentence was passed, unless that is just writing it once. */
export function passedNote({ written, said }: { written: number; said: number }): string | undefined {
  if (!said) return written > 1 ? `Written ${times(written)}` : undefined;
  return written ? `Written ${times(written)}, said ${times(said)}` : `Said ${times(said)}`;
}

/** Everything written or said so far. Nothing here is suggested again unless it is marked. */
export function HistoryScreen({ onPractise, onStart }: { onPractise: (s: Sentence) => void; onStart: () => void }) {
  const store = useStore();
  const hear = useHear();
  const [query, setQuery] = useState('');
  const all = history(store);
  const days = new Map<string, Sentence[]>();
  for (const s of all.filter((x) => matches(x, query))) {
    const day = dayOf(pastOf(store, s.id).last);
    days.set(day, [...(days.get(day) ?? []), s]);
  }

  return (
    <div className="mx-auto w-full max-w-3xl p-4">
      <h1 className="sr-only">History</h1>
      {!all.length ? (
        <div className="flex flex-col items-center gap-3 pt-10 text-center">
          <p className="m-0 text-xl font-bold">Nothing here yet</p>
          <p className="m-0 max-w-sm text-muted">A sentence comes here once you have written all of it or said it right, and is not suggested again unless you ask for it.</p>
          <Button look="main" onClick={onStart}>Start writing</Button>
        </div>
      ) : (
        <>
          <SearchInput value={query} onChange={setQuery} placeholder="Search English, pinyin or 汉字" />
          <p className="my-3 text-sm text-muted">{all.length} done. What you wrote won’t come back in Write, or what you said in Speak, unless you tap Suggest again.</p>
          {[...days].map(([day, sentences]) => (
            <section key={day} className="mb-3">
              <h2 className="mt-0 mb-1 font-[inherit] text-base font-bold">{day}</h2>
              <ul className="m-0 list-none rounded-md border border-line p-0">
                {sentences.map((s) => {
                  const past = pastOf(store, s.id);
                  const { again } = past;
                  return (
                    <Row key={s.id} s={s} verb={store.mode === 'say' ? 'Say' : 'Write'} note={passedNote(past)} onOpen={() => onPractise(s)} onHear={() => void hear(s)}>
                      <button
                        type="button" aria-pressed={again} aria-label={`Suggest again: ${sentenceText(s)}`}
                        onClick={() => update((st) => suggestAgain(st, [s.id], !again))}
                        className={`mr-2 inline-flex min-h-11 items-center gap-1 rounded-md border px-2.5 text-sm font-semibold ${again ? 'border-accent bg-accent-soft text-accent-deep' : 'border-line-strong bg-panel text-ink'}`}
                      >
                        {again && <Icon name="check" size={16} />}Suggest again
                      </button>
                    </Row>
                  );
                })}
              </ul>
            </section>
          ))}
          {!days.size && <p>No sentence here matches.</p>}
        </>
      )}
    </div>
  );
}
