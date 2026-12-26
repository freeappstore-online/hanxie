import { useLayoutEffect, useRef } from 'react';
import { Icon } from './icons';
import type { Under } from './lib/match';
import { type Sentence, type Step, isHan } from './lib/types';

export interface SentenceStripProps {
  sentence: Sentence;
  steps: Step[];
  /** Characters written so far. */
  written: number;
  /** Characters that came filled in, by step. */
  filled: Set<number>;
  showPinyin: boolean;
  showMeaning: boolean;
  /** Show the characters before they are written. */
  showHanzi: boolean;
  /** Also say what each character of a longer word means. */
  showChars: boolean;
  onHear: (word: number) => void;
  /** The word being read aloud. */
  speaking?: number | null;
  /** Characters that were not heard when the sentence was said, as "word:place". */
  missed?: string[];
  /** A sentence to say, not to write: no character is boxed, words are ticked off as they are heard, and what was heard stands under each character. */
  reading?: {
    said: boolean;
    /** What was heard, by "word:place". */
    under: Record<string, Under[]>;
    /** The microphone has closed, so characters without anything under them were not heard. */
    ended: boolean;
    /** The word to say now, when it goes word by word. */
    word?: number;
  };
}

/** What was heard for one character. It never takes more than the character's own width, so nothing moves while speaking. */
function HeardUnder({ heard, none, wide }: { heard: Under[]; none: boolean; wide?: boolean }) {
  const shown = heard.length > 4 ? [...heard.slice(0, 3), { t: '…', fit: 'around' as const }] : heard;
  const length = shown.reduce((n, u) => n + ([...u.t].every(isHan) ? 1 : [...u.t].length * 0.6), 0);
  return (
    <span aria-hidden lang="zh-CN" data-under={heard.map((u) => u.t).join('')} className="t-zh flex h-[0.8em] items-center justify-center whitespace-nowrap border-t border-line text-[calc(1.5rem*var(--zh-size))] leading-none">
      <span style={{ fontSize: `${wide ? 0.6 : Math.min(0.6, 1.2 / Math.max(1, length))}em` }}>
        {shown.map((u, i) => (
          <span key={i} data-under-fit={u.fit} className={u.fit === 'right' ? 'text-accent-deep' : u.fit === 'near' ? 'text-warning underline decoration-dotted underline-offset-2' : u.fit === 'wrong' ? 'bg-danger-soft text-danger underline underline-offset-2' : 'text-muted'}>{u.t}</span>
        ))}
        {none && <span data-under-fit="none" className="font-sans font-bold text-danger">?</span>}
      </span>
    </span>
  );
}

/** The sentence word by word: pinyin on top, a box for each character, the meaning below. Tapping a word says it. */
export function SentenceStrip({ sentence, steps, written, filled, showPinyin, showMeaning, showHanzi, showChars, onHear, speaking, missed, reading }: SentenceStripProps) {
  const box = useRef<HTMLDivElement>(null);
  const now = reading ? undefined : steps[written];
  // The word that stays in view: the one to write or say now, or the last one heard.
  const follow = reading ? reading.word ?? Math.max(-1, ...Object.keys(reading.under).map((k) => parseInt(k))) : now?.word;
  // Short sentences are shown larger where the screen has room for it.
  const big = steps.length <= 8;
  // A sentence of one word has the same meaning as the word, so it is shown once.
  const oneWord = sentence.words.length === 1 && !!sentence.en;

  // Long sentences scroll inside the strip; the word being written stays in view.
  useLayoutEffect(() => {
    const el = box.current;
    const word = el?.querySelector<HTMLElement>('[data-follow="true"]');
    if (!el || !word) return;
    // At the largest sizes one word can be taller than the strip: then its character stays in view.
    const at = word.offsetHeight > el.clientHeight ? word.querySelector<HTMLElement>('[data-now="true"]') ?? word : word;
    const from = at.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    const top = from - (el.clientHeight - at.offsetHeight) / 2;
    el.scrollTo({ top: Math.max(0, top) });
  }, [follow, now?.at, sentence.id]);

  return (
    <div ref={box} data-strip className={`relative min-h-22 touch-pan-y overflow-y-auto overscroll-contain ${reading ? 'px-2 pt-2 pb-0.5' : ''}`}>
      <div className={`flex min-h-full flex-wrap content-center justify-center ${reading ? 'gap-2' : 'gap-1'}`}>
        {sentence.words.map((w, i) => {
          const chars = [...w.t];
          const current = now?.word === i || (!!reading && reading.word === i);
          const mine = steps.filter((s) => s.word === i);
          const done = reading ? reading.said : !mine.length || !now || now.word > i || filled.has(steps.indexOf(mine[0]));
          const spoken = w.py || w.t;
          // Digits and letters are one piece, whatever they sounded like.
          const whole = !chars.every(isHan);
          const heardAt = (at: number) => reading?.under[`${i}:${at}`] ?? [];
          const heardWhole = whole && reading ? Object.entries(reading.under).filter(([k]) => k.startsWith(`${i}:`)).flatMap(([, u]) => u) : [];
          const good = (heard: Under[]) => heard.some((u) => !u.extra && (u.fit === 'right' || (reading?.said && u.fit === 'near')));
          const ticked = !!reading && (whole ? heardWhole.some((u) => !u.extra && u.fit !== 'wrong') : chars.every((_, at) => good(heardAt(at))));
          const parts = showChars && w.chars?.length === chars.length ? w.chars : null;
          return (
            <span key={i} className="flex max-w-full items-stretch">
              <button
                type="button"
                data-current={current}
                data-follow={follow === i}
                onClick={() => onHear(i)}
                aria-label={`Hear ${spoken}${ticked ? ', said right' : ''}${w.gloss && (showMeaning || done) ? `, ${w.gloss}${parts ? ` (${parts.filter(Boolean).join(' + ')})` : ''}` : ''}`}
                data-ticked={reading ? ticked : undefined}
                className={`relative flex min-h-11 min-w-11 max-w-full flex-col items-center rounded-md border-0 px-1 py-0.5 text-ink ${(current && !reading) || ticked ? 'bg-accent-soft' : 'bg-transparent'} ${speaking === i || (reading && current) ? 'outline-2 outline-accent' : ''}`}
              >
                {ticked && <span className="absolute -top-[7px] -right-[7px] z-1 flex h-[20px] w-[20px] items-center justify-center rounded-full bg-accent text-paper"><Icon name="check" size={14} /></span>}
                <span className={`t-py max-w-full wrap-anywhere text-[calc(1rem*var(--py-size))] font-bold leading-snug text-accent-deep ${big ? 'roomy:text-[calc(1.25rem*var(--py-size))]' : ''}`}>{showPinyin || done ? w.py || '\u00a0' : '• • •'}</span>
                <span className="flex flex-wrap items-start justify-center gap-0.5">
                  {chars.every(isHan) ? chars.map((c, at) => {
                    const step = steps.findIndex((s) => s.word === i && s.at === at);
                    const heard = heardAt(at);
                    const shown = reading ? reading.said || good(heard) : step < 0 || step < written || filled.has(step);
                    return (
                      <span key={at} data-now={!!now && step >= 0 && step === written} className="flex flex-col items-center">
                        <span lang="zh-CN" data-shown={shown} className={`t-zh flex h-[1.334em] w-[1.334em] items-center justify-center rounded-sm border text-[calc(1.5rem*var(--zh-size))] leading-none ${big ? 'roomy:h-[1.223em] roomy:w-[1.223em] roomy:text-[calc(2.25rem*var(--zh-size))]' : ''} ${now && step === written ? 'border-2 border-accent' : shown || showHanzi ? 'border-transparent' : 'border-dashed border-line-strong'} ${shown ? '' : 'text-muted'} ${missed?.includes(`${i}:${at}`) ? 'bg-danger-soft underline decoration-danger decoration-2 underline-offset-4' : ''}`}>
                          {shown || showHanzi ? c : ''}
                        </span>
                        {reading && <HeardUnder heard={heard} none={reading.ended && !heard.some((u) => !u.extra)} />}
                        {parts && <span data-part className="t-gl max-w-[calc(4.5rem*var(--gl-size))] px-px text-center text-[calc(0.6875rem*var(--gl-size))] leading-tight text-muted">{showMeaning || (reading ? reading.said : shown) ? parts[at] : '?'}</span>}
                      </span>
                    );
                  }) : (
                    <span className="flex flex-col items-center">
                      <span lang="zh-CN" className="t-zh flex min-h-8 items-center text-[calc(1.25rem*var(--zh-size))]">{w.t}</span>
                      {reading && <HeardUnder heard={heardWhole} none={reading.ended && !heardWhole.some((u) => !u.extra)} wide />}
                    </span>
                  )}
                </span>
                {!oneWord && <span className={`t-gl text-balance text-[calc(0.75rem*var(--gl-size))] leading-tight ${parts ? 'mt-0.5 w-full max-w-[calc(11rem*var(--gl-size))] border-t border-line-strong pt-0.5 font-semibold text-ink' : 'max-w-[calc(8rem*var(--gl-size))] text-muted'} ${big ? 'roomy:text-[calc(0.875rem*var(--gl-size))]' : ''}`}>{showMeaning || done ? w.gloss : '?'}</span>}
              </button>
              {w.after && <span className="t-zh self-center pb-1 text-[calc(1.25rem*var(--zh-size))]" lang="zh-CN">{w.after}</span>}
            </span>
          );
        })}
      </div>
    </div>
  );
}
