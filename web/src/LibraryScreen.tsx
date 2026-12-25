import { type ReactNode, useMemo, useState } from 'react';
import { ConfirmDialog, SearchInput, useToast } from '@freeappstore/sdk/ui';
import { Button } from './Button';
import { Icon } from './icons';
import { TOPICS } from './lib/library';
import { plainPinyin } from './lib/pinyin';
import { type Store, update, useStore } from './lib/progress';
import { speak } from './lib/speech';
import { type Sentence, sentenceText } from './lib/types';
import { useSpeechSettings } from './settings';

const pinyinOf = (s: Sentence) => s.words.map((w) => (w.py || w.t) + w.after.replace(/[，、]/g, ',').replace(/。/g, '.').replace(/！/g, '!').replace(/？/g, '?')).join(' ');

function matches(s: Sentence, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const plain = plainPinyin(q);
  return s.en.toLowerCase().includes(q) || sentenceText(s).includes(q) || s.words.some((w) => w.gloss.toLowerCase() === q)
    || (plain.length > 1 && plain === q.replace(/[^a-z]/g, '') && s.words.map((w) => plainPinyin(w.py)).join('').includes(plain));
}

export interface LibraryScreenProps {
  onWrite: (s: Sentence) => void;
  onAdd: () => void;
  onEdit: (s: Sentence) => void;
}

export function LibraryScreen({ onWrite, onAdd, onEdit }: LibraryScreenProps) {
  const store = useStore();
  const toast = useToast();
  const { rate, voice } = useSpeechSettings();
  const [query, setQuery] = useState('');
  const [removing, setRemoving] = useState<Sentence | null>(null);
  const [open, setOpen] = useState<string | null>(() => {
    const id = store.current?.id;
    if (store.own.some((s) => s.id === id)) return 'own';
    return TOPICS.find((t) => t.sentences.some((s) => s.id === id))?.title ?? TOPICS[0].title;
  });

  const hear = async (s: Sentence) => {
    if ((await speak(sentenceText(s), { rate, voice })) === 'failed') toast.show('No Mandarin voice answered. Add a Chinese voice in your phone’s speech settings.', { variant: 'error' });
  };
  const sections = useMemo(
    () => [{ key: 'own', title: 'My sentences', sentences: store.own }, ...TOPICS.map((t) => ({ key: t.title, ...t }))]
      .map((t) => ({ ...t, found: t.sentences.filter((s) => matches(s, query)) })),
    [store.own, query],
  );
  const searching = query.trim() !== '';
  const total = TOPICS.reduce((n, t) => n + t.sentences.length, 0);
  const written = TOPICS.reduce((n, t) => n + t.sentences.filter((s) => store.sentences[s.id]).length, 0);

  return (
    <div className="mx-auto w-full max-w-3xl p-4">
      <h1 className="sr-only">Sentences</h1>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-[1_1_12rem]"><SearchInput value={query} onChange={setQuery} placeholder="Search English, pinyin or 汉字" /></div>
        <Button onClick={onAdd}><Icon name="plus" size={18} />Add mine</Button>
      </div>
      <p className="mt-0 mb-3 text-sm text-muted">{written} of {total} written. The most useful ones come first.</p>
      {sections.map((t) => {
        if (searching ? !t.found.length : t.key === 'own' && !t.sentences.length) return null;
        const shown = searching || open === t.key;
        const done = t.sentences.filter((s) => store.sentences[s.id]).length;
        return (
          <section key={t.key} className="mb-2 rounded-md border border-line">
            <h2 className="m-0 font-[inherit] text-base">
              <button type="button" aria-expanded={shown} disabled={searching} onClick={() => setOpen(shown ? null : t.key)} className="flex min-h-12 w-full items-center gap-2 border-0 bg-transparent px-3 text-left font-bold text-ink">
                <span className="min-w-0 flex-1">{t.title}</span>
                <span className="text-sm font-medium text-muted">{searching ? t.found.length : `${done}/${t.sentences.length}`}</span>
                {!searching && <span className={shown ? 'rotate-180' : ''}><Icon name="down" size={18} /></span>}
              </button>
            </h2>
            {shown && (
              <ul className="m-0 list-none border-t border-line p-0">
                {t.found.map((s) => (
                  <Row key={s.id} s={s} store={store} onWrite={() => onWrite(s)} onHear={() => void hear(s)}>
                    {s.own && (
                      <>
                        <IconButton name="edit" label={`Change ${sentenceText(s)}`} onClick={() => onEdit(s)} />
                        <IconButton name="bin" label={`Delete ${sentenceText(s)}`} onClick={() => setRemoving(s)} />
                      </>
                    )}
                  </Row>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {searching && sections.every((t) => !t.found.length) && (
        <p>No sentence matches. You can <button type="button" className="min-h-11 border-0 bg-transparent p-0 font-bold text-accent-deep underline" onClick={onAdd}>add your own</button>.</p>
      )}
      <ConfirmDialog
        open={!!removing}
        title="Delete this sentence?"
        message={removing ? sentenceText(removing) : ''}
        confirmLabel="Delete"
        variant="danger"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const id = removing!.id;
          update((s) => {
            const { [id]: _gone, ...sentences } = s.sentences;
            return { own: s.own.filter((x) => x.id !== id), sentences, current: s.current?.id === id ? null : s.current };
          });
          setRemoving(null);
        }}
      />
    </div>
  );
}

function Row({ s, store, onWrite, onHear, children }: { s: Sentence; store: Store; onWrite: () => void; onHear: () => void; children?: ReactNode }) {
  const done = store.sentences[s.id];
  return (
    <li className="flex items-center border-b border-line last:border-b-0">
      <button type="button" onClick={onWrite} aria-label={`Write: ${s.en || sentenceText(s)}`} className="flex min-h-14 min-w-0 flex-1 flex-col items-start border-0 bg-transparent py-2 pl-3 text-left text-ink">
        <span className="font-hanzi text-xl leading-snug" lang="zh-CN">{sentenceText(s)}</span>
        <span className="text-sm text-accent-deep">{pinyinOf(s)}</span>
        {s.en && <span className="text-sm text-muted">{s.en}</span>}
      </button>
      {done && <span role="img" aria-label="Written" className="text-success"><Icon name="check" size={18} /></span>}
      <IconButton name="hear" label={`Hear ${sentenceText(s)}`} onClick={onHear} />
      {children}
    </li>
  );
}

function IconButton({ name, label, onClick }: { name: 'hear' | 'edit' | 'bin'; label: string; onClick: () => void }) {
  return <button type="button" aria-label={label} onClick={onClick} className="flex h-11 w-11 shrink-0 items-center justify-center border-0 bg-transparent text-ink"><Icon name={name} size={20} /></button>;
}
