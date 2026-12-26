import { useLayoutEffect, useRef } from 'react';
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
  /** A sentence to say, not to write: nothing is boxed or grey, and hidden pinyin and meanings show once it was said. */
  reading?: { said: boolean };
}

/** The sentence word by word: pinyin on top, a box for each character, the meaning below. Tapping a word says it. */
export function SentenceStrip({ sentence, steps, written, filled, showPinyin, showMeaning, showHanzi, showChars, onHear, speaking, missed, reading }: SentenceStripProps) {
  const box = useRef<HTMLDivElement>(null);
  const now = reading ? undefined : steps[written];
  // Short sentences are shown larger where the screen has room for it.
  const big = steps.length <= 8;
  // A sentence of one word has the same meaning as the word, so it is shown once.
  const oneWord = sentence.words.length === 1 && !!sentence.en;

  // Long sentences scroll inside the strip; the word being written stays in view.
  useLayoutEffect(() => {
    const el = box.current;
    const word = el?.querySelector<HTMLElement>('[data-current="true"]');
    if (!el || !word) return;
    // At the largest sizes one word can be taller than the strip: then its character stays in view.
    const at = word.offsetHeight > el.clientHeight ? word.querySelector<HTMLElement>('[data-now="true"]') ?? word : word;
    const from = at.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    const top = from - (el.clientHeight - at.offsetHeight) / 2;
    el.scrollTo({ top: Math.max(0, top) });
  }, [now?.word, now?.at, sentence.id]);

  return (
    <div ref={box} data-strip className={`relative min-h-22 touch-pan-y overflow-y-auto overscroll-contain ${reading ? 'h-full' : ''}`}>
      <div className="flex min-h-full flex-wrap content-center justify-center gap-x-1 gap-y-1">
        {sentence.words.map((w, i) => {
          const chars = [...w.t];
          const current = now?.word === i;
          const mine = steps.filter((s) => s.word === i);
          const done = reading ? reading.said : !mine.length || !now || now.word > i || filled.has(steps.indexOf(mine[0]));
          const spoken = w.py || w.t;
          const parts = showChars && w.chars?.length === chars.length ? w.chars : null;
          return (
            <span key={i} className="flex max-w-full items-stretch">
              <button
                type="button"
                data-current={current}
                onClick={() => onHear(i)}
                aria-label={`Hear ${spoken}${w.gloss && (showMeaning || done) ? `, ${w.gloss}${parts ? ` (${parts.filter(Boolean).join(' + ')})` : ''}` : ''}`}
                className={`flex min-h-11 min-w-11 max-w-full flex-col items-center rounded-md border-0 px-1 py-0.5 text-ink ${current ? 'bg-accent-soft' : 'bg-transparent'} ${speaking === i ? 'outline-2 outline-accent' : ''}`}
              >
                <span className={`t-py max-w-full wrap-anywhere text-[calc(1rem*var(--py-size)*var(--grow,1))] font-bold leading-snug text-accent-deep ${big ? 'roomy:text-[calc(1.25rem*var(--py-size)*var(--grow,1))]' : ''}`}>{showPinyin || done ? w.py || '\u00a0' : '• • •'}</span>
                <span className="flex flex-wrap items-start justify-center gap-0.5">
                  {chars.every(isHan) ? chars.map((c, at) => {
                    const step = steps.findIndex((s) => s.word === i && s.at === at);
                    const shown = !!reading || step < 0 || step < written || filled.has(step);
                    return (
                      <span key={at} data-now={!!now && step >= 0 && step === written} className="flex flex-col items-center">
                        <span lang="zh-CN" data-shown={shown} className={`t-zh flex h-[1.334em] w-[1.334em] items-center justify-center rounded-sm border text-[calc(1.5rem*var(--zh-size)*var(--grow,1))] leading-none ${big ? 'roomy:h-[1.223em] roomy:w-[1.223em] roomy:text-[calc(2.25rem*var(--zh-size)*var(--grow,1))]' : ''} ${now && step === written ? 'border-2 border-accent' : shown || showHanzi ? 'border-transparent' : 'border-dashed border-line-strong'} ${shown ? '' : 'text-muted'} ${missed?.includes(`${i}:${at}`) ? 'bg-danger-soft underline decoration-danger decoration-2 underline-offset-4' : ''}`}>
                          {shown || showHanzi ? c : ''}
                        </span>
                        {parts && <span data-part className="t-gl max-w-[calc(4.5rem*var(--gl-size)*var(--grow-less,1))] px-px text-center text-[calc(0.6875rem*var(--gl-size)*var(--grow-less,1))] leading-tight text-muted">{showMeaning || (reading ? done : shown) ? parts[at] : '?'}</span>}
                      </span>
                    );
                  }) : <span lang="zh-CN" className="t-zh flex min-h-8 items-center text-[calc(1.25rem*var(--zh-size)*var(--grow,1))]">{w.t}</span>}
                </span>
                {!oneWord && <span className={`t-gl text-balance text-[calc(0.75rem*var(--gl-size)*var(--grow-less,1))] leading-tight ${parts ? 'mt-0.5 w-full max-w-[calc(11rem*var(--gl-size)*var(--grow-less,1))] border-t border-line-strong pt-0.5 font-semibold text-ink' : 'max-w-[calc(8rem*var(--gl-size)*var(--grow-less,1))] text-muted'} ${big ? 'roomy:text-[calc(0.875rem*var(--gl-size)*var(--grow-less,1))]' : ''}`}>{showMeaning || done ? w.gloss : '?'}</span>}
              </button>
              {w.after && <span className="t-zh self-center pb-1 text-[calc(1.25rem*var(--zh-size)*var(--grow,1))]" lang="zh-CN">{w.after}</span>}
            </span>
          );
        })}
      </div>
    </div>
  );
}
