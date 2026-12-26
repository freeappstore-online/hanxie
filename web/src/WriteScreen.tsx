import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSetting } from '@freeappstore/sdk/ui';
import { Board } from './Board';
import { SentenceStrip } from './SentenceStrip';
import { Button, RoundButton } from './Button';
import { MicButton } from './MicButton';
import { Icon } from './icons';
import { filledSteps, finishChar, finishSentence, finishWord, findSentence, getStore, history, openSentence, outlineStrength, pickNext, skipSentence, suggestAgain, update } from './lib/progress';
import { isListening } from './lib/listen';
import { type Sentence, sentenceText, stepsOf } from './lib/types';
import { HeardLine, useRepaired, useSaying, useVoice } from './saying';
import { PRECISION } from './settings';

export function startSentence(id: string, full = false) {
  update((s) => openSentence(s, id, full));
}

function currentSentence(): Sentence | null {
  const s = getStore();
  const kept = s.current && findSentence(s.current.id, s);
  if (kept) return kept;
  const next = pickNext(s, null);
  if (next) startSentence(next.id);
  return next;
}

export function WriteScreen({ onHistory, onAdd }: { onHistory: () => void; onAdd: () => void }) {
  const [turn, setTurn] = useState(() => ({ n: 0, sentence: currentSentence() }));
  const { sentence } = turn;
  const go = useCallback((next: Sentence | null, full = false) => {
    if (next) startSentence(next.id, full);
    setTurn((t) => ({ n: t.n + 1, sentence: next }));
  }, []);
  const goOn = () => go(pickNext(getStore(), sentence?.id ?? null));
  return (
    <>
      <h1 className="sr-only">Write a sentence</h1>
      {sentence ? (
        <Practice
          key={turn.n}
          sentence={sentence}
          onNext={goOn}
          onSkip={() => { update((s) => skipSentence(s, sentence.id)); goOn(); }}
          onWriteAll={() => go(sentence, true)}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center [justify-content:safe_center] gap-3 overflow-y-auto p-4 text-center">
          <p className="m-0 text-xl font-bold" role="status">You have written every sentence!</p>
          <p className="m-0 max-w-sm text-base text-muted">Tap Suggest again on the ones you want back, or add new ones of your own.</p>
          <Button look="main" className="min-w-52" onClick={onHistory}><Icon name="history" size={18} />Open History</Button>
          <Button className="min-w-52" onClick={onAdd}><Icon name="plus" size={18} />Add sentences</Button>
          <Button className="min-w-52" onClick={() => { update((s) => suggestAgain(s, history(s, 'write').map((x) => x.id).reverse(), true, Date.now(), ['write'])); goOn(); }}>Suggest them all again</Button>
        </div>
      )}
    </>
  );
}

function Practice({ sentence: opened, onNext, onSkip, onWriteAll }: { sentence: Sentence; onNext: () => void; onSkip: () => void; onWriteAll: () => void }) {
  const sentence = useRepaired(opened);
  const steps = useMemo(() => stepsOf(sentence), [sentence]);
  const text = sentenceText(sentence);
  const [saved] = useState(() => { const c = getStore().current; return c?.id === sentence.id ? c : null; });
  const [fillAfter] = useSetting<string>('fillAfter');
  // Settled when the sentence opens, so a word is not taken away while it is being written.
  const [filled] = useState(() => (saved?.full ? new Set<number>() : filledSteps(getStore(), sentence, Number(fillAfter))));
  const toWrite = (from: number) => { let i = from; while (filled.has(i)) i++; return i; };
  const first = toWrite(0);
  // Nothing to write here: every word is known, so it is a sentence to say.
  const allKnown = steps.length > 0 && first === steps.length;
  const [written, setWritten] = useState(() => { const at = toWrite(saved?.step ?? 0); return at < steps.length ? at : first; });
  const [slips, setSlips] = useState<Record<number, number>>(saved?.slips ?? {});
  const [finished, setFinished] = useState(first === steps.length);
  const heardBox = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const passed = useRef(false);
  /** A word with a character that was passed over does not count as written. */
  const unwritten = useRef(-1);

  const [pinyin] = useSetting<string>('pinyin');
  const [meaning] = useSetting<string>('meaning');
  const [outline] = useSetting<string>('outline');
  const [fadeAfter] = useSetting<string>('fadeAfter');
  const [precision] = useSetting<string>('precision');
  const [guides] = useSetting<string>('guides');
  const [sayStart] = useSetting<boolean>('sayStart');
  const [sayWord] = useSetting<boolean>('sayWord');
  const [charMeaning] = useSetting<boolean>('charMeaning');
  const [autoNext] = useSetting<boolean>('autoNext');
  const [sayPasses] = useSetting<boolean>('sayPasses');
  const [hanzi] = useSetting<string>('hanzi');

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const { say, hearWord, speaking } = useVoice(sentence, sayStart && written === first);
  const passes = sayPasses || allKnown;
  const saying = useSaying(sentence, {
    instead: 'Writing the sentence still passes it.',
    onRight: () => { if (passes) pass(true); },
    onSettled: () => {
      if (!(passes || passed.current)) return;
      if (autoNext) return onNext();
      setFinished(true);
    },
  });
  const { mic, heard, problem, slow, saidRight } = saying;
  // The button shows that the microphone is on; the translation makes room only for something to read.
  const telling = !!(heard || problem || saidRight || (slow && mic !== 'off'));

  const charDone = (count: number | null) => {
    const step = steps[written];
    const all = { ...slips, [written]: count ?? 0 };
    const next = toWrite(written + 1);
    setSlips(all);
    // The result of an earlier try gives its place back to the translation.
    if (mic === 'off') saying.clear();
    if (count === null) unwritten.current = step.word;
    else update((s) => finishChar(s, step.char, count));
    const wordEnds = steps[written + 1]?.word !== step.word;
    if (wordEnds && unwritten.current !== step.word) update((s) => finishWord(s, sentence.words[step.word].t));
    if (next < steps.length) {
      update((s) => ({ current: { id: sentence.id, step: next, slips: all, ...(s.current?.full ? { full: true } : {}) } }));
      if (wordEnds && sayWord && !isListening()) void say(sentence.words[step.word].say || sentence.words[step.word].t, { quiet: true });
      // Leave the finished character on the board for a moment.
      setTimeout(() => { if (alive.current) setWritten(next); }, 420);
      return;
    }
    pass(false);
    setTimeout(() => {
      if (!alive.current) return;
      // Straight on, unless that would cut you off while you are saying it.
      if (autoNext && !isListening()) return onNext();
      setWritten(next);
      setFinished(true);
      if (!isListening()) void say(text, { quiet: true });
    }, 520);
  };

  /** Puts the sentence in the history, once each time it is opened. */
  const pass = (said: boolean) => {
    if (passed.current) return;
    passed.current = true;
    update((s) => finishSentence(s, sentence.id, Date.now(), said));
  };

  // A long sentence keeps its newest words in view.
  useEffect(() => { if (mic === 'on') heardBox.current?.scrollTo({ top: heardBox.current.scrollHeight }); }, [heard, mic]);

  const step = steps[Math.min(written, steps.length - 1)];
  const known = step ? getStore().chars[step.char] ?? 0 : 0;
  // Settled when the character starts, so finishing it does not change the outline underneath.
  const strength = useMemo(
    () => (outline === 'always' ? 1 : outline === 'never' ? 0 : outlineStrength(known, Number(fadeAfter) || 3)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [written, outline, fadeAfter],
  );
  const { leniency, hintAfter } = PRECISION[precision] ?? PRECISION.normal;
  const slipped = [...new Set(steps.filter((_, i) => slips[i]).map((s) => s.char))];

  return (
    <div className="absolute inset-0 flex touch-pinch-zoom flex-col gap-2 pt-1 sm:px-3 sm:pb-3 short:flex-row-reverse short:gap-3 short:px-3 short:pb-2" data-finished={finished}>
      <div className="flex max-h-[55%] min-h-0 shrink-0 flex-col gap-1.5 px-3 sm:px-0 short:max-h-none short:px-0 short:flex-1 short:justify-center">
        <SentenceStrip sentence={sentence} steps={steps} written={finished ? steps.length : written} filled={filled} showPinyin={pinyin !== 'after' || finished} showMeaning={meaning !== 'after' || finished} showHanzi={hanzi !== 'after' || finished} showChars={charMeaning} onHear={hearWord} speaking={speaking} missed={mic === 'off' && !saidRight ? heard?.verdict?.missed : undefined} />
        <div className="flex min-h-[48px] shrink-0 items-center gap-2.5">
          <div className="flex shrink-0 gap-[8px]" role="toolbar" aria-label="Sentence">
            {!finished && <RoundButton icon="skip" name="Skip this sentence" onClick={onSkip} />}
            <MicButton mic={mic} onClick={saying.toggle} />
          </div>
          <div ref={heardBox} className="max-h-[24vh] min-w-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain">
            {sentence.en && <p data-en className={`t-en m-0 text-[calc(1rem*var(--en-size))] leading-snug ${telling ? 'hidden roomy:block' : ''}`}>{sentence.en}</p>}
            {(mic !== 'off' || telling) && (
              <HeardLine saying={saying} />
            )}
          </div>
        </div>
      </div>
      {finished || !step ? (
        <div className="flex min-h-0 flex-1 flex-col items-center [justify-content:safe_center] gap-3 touch-pan-y overflow-y-auto overscroll-contain px-3 pb-3 text-center">
          <p className="m-0 text-xl font-bold" role="status">{allKnown && !saidRight ? 'You know every word here' : written < steps.length || allKnown ? 'Said right!' : slipped.length ? 'Written!' : 'Written without a slip!'}</p>
          {slipped.length > 0 && <p className="m-0 text-base">Slips on <span lang="zh-CN" className="t-zh text-[calc(1.25rem*var(--zh-size))]">{slipped.join(' ')}</span></p>}
          {!saidRight && mic === 'off' && <p className="m-0 text-base text-muted">{allKnown ? 'You have written them all before. Tap the microphone and say the sentence to pass it.' : 'Now tap the microphone and say the whole sentence.'}</p>}
          <Button look="main" className="min-w-44" onClick={() => { if (allKnown) pass(false); onNext(); }}>
            Next sentence
          </Button>
          {allKnown && !saidRight && <Button className="min-w-44" onClick={onWriteAll}>Write it anyway</Button>}
        </div>
      ) : (
        <Board char={step.char} turn={`${sentence.id}:${written}`} outline={strength} leniency={leniency} hintAfter={hintAfter} guides={guides} onDone={charDone} />
      )}
    </div>
  );
}
