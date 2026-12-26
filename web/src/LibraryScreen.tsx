import { useMemo, useState } from 'react';
import { AddPopup } from './AddScreen';
import { ConfirmDialog, SearchInput } from '@freeappstore/sdk/ui';
import { Button } from './Button';
import { IconButton, Row, matches, useHear } from './SentenceRow';
import { Icon } from './icons';
import { TOPICS } from './lib/library';
import { forgetSentence, update, useStore } from './lib/progress';
import { type Sentence, sentenceText } from './lib/types';

export interface LibraryScreenProps {
  /** Opens a sentence in the mode that was used last. */
  onPractise: (s: Sentence) => void;
  onWrite: (s: Sentence) => void;
  /** The popup for adding sentences is open, or for changing this one. */
  adding: boolean;
  editing: Sentence | null;
  onAdd: () => void;
  onEdit: (s: Sentence) => void;
  onClose: () => void;
}

export function LibraryScreen({ onPractise, onWrite, adding, editing, onAdd, onEdit, onClose }: LibraryScreenProps) {
  const store = useStore();
  const speaking = store.mode === 'say';
  const done = speaking ? store.say.sentences : store.sentences;
  const hear = useHear();
  const [query, setQuery] = useState('');
  const [removing, setRemoving] = useState<Sentence | null>(null);
  const [open, setOpen] = useState<string | null>(() => {
    const id = speaking ? store.say.current : store.current?.id;
    if (store.own.some((s) => s.id === id)) return 'own';
    return TOPICS.find((t) => t.sentences.some((s) => s.id === id))?.title ?? TOPICS[0].title;
  });

  const sections = useMemo(
    () => [{ key: 'own', title: 'My sentences', sentences: store.own }, ...TOPICS.map((t) => ({ key: t.title, ...t }))]
      .map((t) => ({ ...t, found: t.sentences.filter((s) => matches(s, query)) })),
    [store.own, query],
  );
  const searching = query.trim() !== '';
  const total = TOPICS.reduce((n, t) => n + t.sentences.length, 0);
  const passed = TOPICS.reduce((n, t) => n + t.sentences.filter((s) => done[s.id]).length, 0);

  return (
    <div className="mx-auto w-full max-w-3xl p-4">
      <h1 className="sr-only">Sentences</h1>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-[1_1_12rem]"><SearchInput value={query} onChange={setQuery} placeholder="Search English, pinyin or 汉字" /></div>
        <Button onClick={onAdd}><Icon name="plus" size={18} />Add</Button>
      </div>
      <p className="mt-0 mb-3 text-sm text-muted">{passed} of {total} {speaking ? 'said' : 'done'}. The most useful ones come first.</p>
      {sections.map((t) => {
        if (searching ? !t.found.length : t.key === 'own' && !t.sentences.length) return null;
        const shown = searching || open === t.key;
        const count = t.sentences.filter((s) => done[s.id]).length;
        return (
          <section key={t.key} className="mb-2 rounded-md border border-line">
            <h2 className="m-0 font-[inherit] text-base">
              <button type="button" aria-expanded={shown} disabled={searching} onClick={() => setOpen(shown ? null : t.key)} className="flex min-h-12 w-full items-center gap-2 border-0 bg-transparent px-3 text-left font-bold text-ink">
                <span className="min-w-0 flex-1">{t.title}</span>
                <span className="text-sm font-medium text-muted">{searching ? t.found.length : `${count}/${t.sentences.length}`}</span>
                {!searching && <span className={shown ? 'rotate-180' : ''}><Icon name="down" size={18} /></span>}
              </button>
            </h2>
            {shown && (
              <ul className="m-0 list-none border-t border-line p-0">
                {t.found.map((s) => (
                  <Row key={s.id} s={s} verb={speaking ? 'Say' : 'Write'} done={!!done[s.id]} onOpen={() => onPractise(s)} onHear={() => void hear(s)}>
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
      {adding && (
        <AddPopup
          key={editing?.id ?? 'new'} editing={editing} onClose={onClose}
          onSaved={(write) => { if (write) return onWrite(write); setQuery(''); setOpen('own'); onClose(); }}
        />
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
          update((s) => ({ ...forgetSentence(s, id), own: s.own.filter((x) => x.id !== id) }));
          setRemoving(null);
        }}
      />
    </div>
  );
}
