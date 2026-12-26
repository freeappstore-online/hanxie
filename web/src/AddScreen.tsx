import { type MutableRefObject, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ConfirmDialog, Modal, Spinner, useToast } from '@freeappstore/sdk/ui';
import { Button } from './Button';
import { type Dict, loadDict, loadStrokes } from './lib/data';
import { firstTone, withToneChanges } from './lib/pinyin';
import { forgetSentence, update } from './lib/progress';
import { MAX_SENTENCE, analyse, explain, readingsOf, splitSentences, withCharMeanings } from './lib/segment';
import { speak } from './lib/speech';
import { type Sentence, type Word, isHan, sentenceText } from './lib/types';
import { useSpeechSettings } from './settings';

const MAX_AT_ONCE = 20;

interface Draft {
  source: string;
  words: Word[];
  en: string;
  /** Characters without stroke data. */
  missing: string[];
}

export interface AddPopupProps {
  editing: Sentence | null;
  onClose: () => void;
  /** With the first one, when it is to be written now. */
  onSaved: (write: Sentence | null) => void;
}

/** Adding sentences of your own, or changing one, over the list of sentences. */
export function AddPopup({ editing, onClose, onSaved }: AddPopupProps) {
  const changed = useRef(false);
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Modal open onClose={() => (changed.current ? setAsking(true) : onClose())} title={editing ? 'Change my sentence' : 'Add my own sentences'} maxWidth={640}>
        <AddForm editing={editing} changed={changed} onCancel={onClose} onSaved={onSaved} />
      </Modal>
      <ConfirmDialog open={asking} title="Close without saving?" message="What you entered here will be lost." confirmLabel="Close" onCancel={() => setAsking(false)} onConfirm={onClose} />
    </>
  );
}

function AddForm({ editing, changed, onCancel, onSaved }: { editing: Sentence | null; changed: MutableRefObject<boolean>; onCancel: () => void; onSaved: AddPopupProps['onSaved'] }) {
  const before = editing ? sentenceText(editing) : '';
  const [text, setText] = useState(before);
  const [corrected, setCorrected] = useState(false);
  changed.current = corrected || text.trim() !== before;
  const [drafts, setDrafts] = useState<Draft[]>(editing ? [{ source: sentenceText(editing), words: baseWords(editing.words), en: editing.en, missing: editing.skip ?? [] }] : []);
  const [dict, setDict] = useState<Dict>(new Map());
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<{ draft: number; word: number } | null>(null);
  const kept = useRef(drafts);
  kept.current = drafts;
  const toast = useToast();
  const { rate, voice } = useSpeechSettings();

  const sources = useMemo(() => splitSentences(text), [text]);
  const tooLong = sources.some((s) => [...s].length > MAX_SENTENCE);

  useEffect(() => {
    if (!sources.length) { setDrafts([]); setState('idle'); return; }
    let gone = false;
    const wait = setTimeout(async () => {
      setState('loading');
      try {
        const list = sources.slice(0, MAX_AT_ONCE).filter((s) => [...s].length <= MAX_SENTENCE);
        const chars = [...new Set(list.join(''))].filter(isHan);
        const [found, strokes] = await Promise.all([loadDict(chars), Promise.all(chars.map((c) => loadStrokes(c)))]);
        if (gone) return;
        const none = chars.filter((_, i) => !strokes[i]);
        setDict(found);
        // Keep corrections already made to a sentence that did not change.
        // The sentence may have moved, when one before it was added or taken out.
        const old = kept.current;
        const same = (source: string, i: number) => (old[i]?.source === source ? old[i] : old.find((d) => d.source === source));
        setDrafts(list.map((source, i) => {
          const was = same(source, i);
          if (was) return { ...was, words: withCharMeanings(was.words, found) };
          const changed = old[i] && !list.includes(old[i].source) ? old[i] : null;
          return { source, words: analyse(source, found), en: changed && list.length === old.length ? changed.en : '', missing: none.filter((c) => source.includes(c)) };
        }));
        setState('idle');
      } catch {
        if (!gone) setState('failed');
      }
    }, 350);
    return () => { gone = true; clearTimeout(wait); };
  }, [sources, attempt]);

  const change = (i: number, next: Partial<Draft>) => {
    setCorrected(true);
    setDrafts((all) => all.map((d, at) => (at === i ? { ...d, ...next } : d)));
  };

  const save = (write: boolean) => {
    const made = drafts.map((d, i): Sentence => ({
      id: editing && i === 0 ? editing.id : `own:${Date.now().toString(36)}:${i}`,
      words: withToneChanges(d.words),
      en: d.en.trim(),
      own: true,
      ...(d.missing.length ? { skip: d.missing } : {}),
    }));
    update((s) => ({
      // A changed sentence has not been written yet.
      ...(editing && sentenceText(made[0]) !== sentenceText(editing) ? forgetSentence(s, editing.id) : {}),
      own: editing ? s.own.flatMap((x) => (x.id === editing.id ? made : [x])) : [...s.own, ...made],
      // An edited sentence starts again from its first character.
      current: editing && s.current?.id === editing.id ? null : s.current,
    }));
    toast.show(made.length > 1 ? `${made.length} sentences saved` : 'Sentence saved', { variant: 'success' });
    onSaved(write ? made[0] : null);
  };

  const word = picked && drafts[picked.draft]?.words[picked.word];
  const ready = drafts.length > 0 && state === 'idle' && !tooLong && drafts.length === Math.min(sources.length, MAX_AT_ONCE) && drafts.every((d, i) => d.source === sources[i]);

  return (
    <div>
      <label className="block font-bold" htmlFor="own-text">Chinese</label>
      <textarea
        id="own-text" lang="zh-CN" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="我喜欢学中文。"
        className="mt-1 box-border w-full rounded-md border border-line-strong bg-panel t-zh p-3 text-[max(16px,calc(1.25rem*var(--zh-size)))] text-ink"
      />
      <p className="mt-1 mb-3 text-sm text-muted">Paste, type or dictate. Several sentences at once are fine. Simplified characters work best.</p>
      {tooLong && <p role="alert" className="text-danger">A sentence can have up to {MAX_SENTENCE} characters. Split the long one with 。</p>}
      {sources.length > MAX_AT_ONCE && <p role="alert">Only the first {MAX_AT_ONCE} sentences will be added.</p>}
      {text.trim() !== '' && !sources.length && <p role="alert">There are no Chinese characters in this text yet.</p>}
      {state === 'loading' && !ready && <div className="flex items-center gap-2 text-muted"><Spinner size={18} />Looking up the words</div>}
      {state === 'failed' && (
        <div role="alert" className="flex flex-wrap items-center gap-2"><span>The dictionary could not load. It needs a connection the first time.</span><Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button></div>
      )}

      {drafts.map((d, i) => (
        <section key={i} aria-label={`Sentence ${i + 1}`} className="mb-3 rounded-md border border-line p-3">
          <p className="m-0 mb-2 text-sm text-muted" {...(editing && i === 0 ? { tabIndex: -1, 'data-autofocus': true } : {})}>Tap a word to correct it.</p>
          <div className="flex flex-wrap gap-1">
            {withToneChanges(d.words).map((w, at) => (
              <button key={at} type="button" onClick={() => setPicked({ draft: i, word: at })} aria-label={`Correct ${w.t}`} className={`flex min-h-11 min-w-11 flex-col items-center rounded-md border px-2 py-1 text-ink ${isHan([...w.t][0]) && (!w.py || !w.gloss) ? 'border-warning bg-warning-soft' : 'border-line bg-panel'}`}>
                <span className="t-py text-[calc(0.875rem*var(--py-size))] font-bold text-accent-deep">{w.py || '\u00a0'}</span>
                <span className="t-zh text-[calc(1.5rem*var(--zh-size))] leading-tight" lang="zh-CN">{w.t}{w.after}</span>
                <span className="t-gl max-w-[calc(8rem*var(--gl-size))] text-[calc(0.75rem*var(--gl-size))] text-muted">{w.gloss || (isHan([...w.t][0]) ? 'no meaning yet' : '')}</span>
              </button>
            ))}
          </div>
          {d.missing.length > 0 && <p className="mt-2 mb-0 text-sm">No strokes for <span lang="zh-CN">{d.missing.join(' ')}</span>. It will be filled in for you.</p>}
          <label className="mt-3 block text-sm font-bold" htmlFor={`en-${i}`}>Whole sentence in English (optional)</label>
          <input id={`en-${i}`} value={d.en} onChange={(e) => change(i, { en: e.target.value })} className="t-en mt-1 box-border min-h-11 w-full rounded-md border border-line-strong bg-panel px-3 text-[max(16px,calc(1rem*var(--en-size)))] text-ink" />
        </section>
      ))}

      <div className="flex flex-wrap gap-2">
        <Button look="main" disabled={!ready} onClick={() => save(true)}>Save and write</Button>
        <Button disabled={!ready} onClick={() => save(false)}>Save</Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>

      {/* Outside the popup, which would cut it off. */}
      {createPortal(<Modal open={!!word} onClose={() => setPicked(null)} title={word?.t}>
        {word && picked && (
          <WordEditor
            key={`${picked.draft}:${picked.word}:${word.t}`}
            word={word}
            readings={isHan([...word.t][0]) ? readingsOf(word.t, dict) : []}
            canJoin={picked.word < drafts[picked.draft].words.length - 1 && !word.after}
            onHear={() => void speak(word.say || word.t, { rate, voice })}
            onSave={(w) => { change(picked.draft, { words: drafts[picked.draft].words.map((x, at) => (at === picked.word ? w : x)) }); setPicked(null); }}
            onSplit={() => {
              const parts = [...word.t].map((c, at, all) => ({ ...explain(c, dict), after: at === all.length - 1 ? word.after : '' }));
              change(picked.draft, { words: drafts[picked.draft].words.flatMap((x, at) => (at === picked.word ? parts : [x])) });
              setPicked(null);
            }}
            onJoin={() => {
              const words = drafts[picked.draft].words;
              const next = words[picked.word + 1];
              const t = word.t + next.t;
              const found = explain(t, dict);
              const joined: Word = { ...found, py: found.py || joinPinyin(word.py, next.py), after: next.after };
              change(picked.draft, { words: [...words.slice(0, picked.word), joined, ...words.slice(picked.word + 2)] });
              setPicked({ draft: picked.draft, word: picked.word });
            }}
          />
        )}
      </Modal>, document.body)}
    </div>
  );
}

const joinPinyin = (a: string, b: string) => (a && b && /^[aeoāáǎàēéěèōóǒò]/i.test(b) ? `${a}'${b}` : a + b);

/** Undoes the tone changes of 不 and 一, which are worked out again after each correction. */
const baseWords = (words: Word[]): Word[] => words.map((w) => {
  if ((w.t !== '不' && w.t !== '一') || firstTone(w.py) === 5) return w;
  const { say: _say, ...rest } = w;
  return { ...rest, py: w.t === '不' ? 'bù' : 'yī' };
});

interface WordEditorProps {
  word: Word;
  readings: { py: string; gloss: string; chars?: string[] }[];
  canJoin: boolean;
  onHear: () => void;
  onSave: (w: Word) => void;
  onSplit: () => void;
  onJoin: () => void;
}

function WordEditor({ word, readings, canJoin, onHear, onSave, onSplit, onJoin }: WordEditorProps) {
  const [py, setPy] = useState(word.py);
  const [gloss, setGloss] = useState(word.gloss);
  const [chars, setChars] = useState(word.chars);
  const field = 'mt-1 box-border min-h-11 w-full rounded-md border border-line-strong bg-panel px-3 text-ink';
  const meaningField = `${field} t-gl text-[max(16px,calc(1rem*var(--gl-size)))]`;
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSave({ ...word, py: py.trim(), gloss: gloss.trim(), ...(chars ? { chars: chars.map((c) => c.trim()) } : {}) }); }}>
      {readings.length > 1 && (
        <div role="group" aria-label="Readings" className="flex flex-wrap gap-2">
          {readings.map((r) => (
            <Button key={r.py} aria-pressed={r.py === py} className={r.py === py ? 'border-accent bg-accent-soft' : ''} onClick={() => { setPy(r.py); setGloss(r.gloss); setChars(r.chars); }}>{r.py}</Button>
          ))}
        </div>
      )}
      <label className="text-sm font-bold">Pinyin<input value={py} onChange={(e) => setPy(e.target.value)} autoCapitalize="off" autoCorrect="off" className={`${field} t-py text-[max(16px,calc(1rem*var(--py-size)))]`} /></label>
      <label className="text-sm font-bold">Meaning here<input value={gloss} onChange={(e) => setGloss(e.target.value)} className={meaningField} /></label>
      {chars && (
        <div role="group" aria-label="Each character" className="grid grid-cols-2 gap-2">
          {[...word.t].map((c, i) => (
            <label key={i} className="text-sm font-bold"><span lang="zh-CN" className="t-zh text-[calc(1.25rem*var(--zh-size))]">{c}</span> alone<input value={chars[i] ?? ''} onChange={(e) => setChars(chars.map((x, at) => (at === i ? e.target.value : x)))} className={meaningField} /></label>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button look="main" type="submit">Done</Button>
        <Button onClick={onHear}>Hear</Button>
        {[...word.t].length > 1 && isHan([...word.t][0]) && <Button onClick={onSplit}>Split</Button>}
        {canJoin && <Button onClick={onJoin}>Join with next</Button>}
      </div>
    </form>
  );
}
