import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSetting, useToast } from '@freeappstore/sdk/ui';
import { Board, type BoardHandle } from './Board';
import { SentenceStrip } from './SentenceStrip';
import { Button } from './Button';
import { Icon, type IconName } from './icons';
import { filledSteps, finishChar, finishSentence, finishWord, findSentence, getStore, history, openSentence, outlineStrength, pickNext, skipSentence, suggestAgain, update } from './lib/progress';
import { type ListenEnd, canListen, finishListening, isListening, listen, stopListening } from './lib/listen';
import { type Verdict, judge } from './lib/match';
import { speak, stopSpeaking } from './lib/speech';
import { loadDict } from './lib/data';
import { lacksCharMeanings, needsResplit, withCharMeanings } from './lib/segment';
import { withToneChanges } from './lib/pinyin';
import { type Sentence, isHan, sentenceText, stepsOf } from './lib/types';
import { PRECISION, useSpeechSettings } from './settings';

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
          onAgain={(full) => go(sentence, full)}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center [justify-content:safe_center] gap-3 overflow-y-auto p-4 text-center">
          <p className="m-0 text-xl font-bold" role="status">You have done every sentence!</p>
          <p className="m-0 max-w-sm text-base text-muted">Tap Suggest again on the ones you want back, or add new ones of your own.</p>
          <Button look="main" className="min-w-52" onClick={onHistory}>Open History</Button>
          <Button className="min-w-52" onClick={onAdd}>Add mine</Button>
          <Button className="min-w-52" onClick={() => { update((s) => suggestAgain(s, history(s).map((x) => x.id).reverse(), true)); goOn(); }}>Suggest them all again</Button>
        </div>
      )}
    </>
  );
}

const PROBLEMS: Record<Exclude<ListenEnd, 'done'>, string> = {
  silent: 'Nothing was heard. Tap Say and try again. If it stays deaf, close Hanxie fully and open it again.',
  denied: 'The microphone is off for this app. Allow it in your browser’s settings to say the sentence.',
  off: 'Speech recognition is off on this phone. On an iPhone, turn on Dictation in Settings, General, Keyboard.',
  network: 'The browser’s speech service can’t be reached right now. Writing the sentence still passes it.',
  language: 'This browser can’t recognize Mandarin. Writing the sentence still passes it.',
  failed: 'This browser can’t recognize speech. Writing the sentence still passes it.',
};

function Practice({ sentence: opened, onNext, onSkip, onAgain }: { sentence: Sentence; onNext: () => void; onSkip: () => void; onAgain: (full: boolean) => void }) {
  const [sentence, setSentence] = useState(opened);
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
  const [mic, setMic] = useState<'off' | 'opening' | 'on'>('off');
  const [heard, setHeard] = useState<{ text: string; verdict: Verdict | null } | null>(null);
  const [problem, setProblem] = useState('');
  const [saidRight, setSaidRight] = useState(false);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const board = useRef<BoardHandle>(null);
  const toast = useToast();
  const fail = (message: string) => toast.show(message, { variant: 'error' });
  const alive = useRef(true);
  const passed = useRef(false);
  const right = useRef(false);
  /** A word with a character that was passed over does not count as written. */
  const unwritten = useRef(-1);

  const { rate, voice } = useSpeechSettings();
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

  const say = useCallback(async (what: string, opts: { slow?: boolean; quiet?: boolean } = {}) => {
    const result = await speak(what, { rate: opts.slow ? rate * 0.6 : rate, voice });
    if (result === 'failed' && !opts.quiet && alive.current) fail('No Mandarin voice answered. Add a Chinese voice in your phone’s speech settings.');
    return result;
  }, [rate, voice]);

  // A browser stays silent until the first tap, so the first sentence may start without sound.
  useEffect(() => {
    alive.current = true;
    if (sayStart && written === first && (navigator.userActivation?.hasBeenActive ?? true)) void say(text, { quiet: true });
    return () => {
      alive.current = false;
      stopSpeaking();
      stopListening(true);
    };
    // Only when the sentence opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Sentences added before characters had their own meanings, or split wrongly after a number, are put right now, if the dictionary can load.
  useEffect(() => {
    if (!opened.own || !(opened.words.some(lacksCharMeanings) || needsResplit(opened.words))) return;
    loadDict([...new Set(opened.words.flatMap((w) => [...w.t]).filter(isHan))]).then((dict) => {
      const full = { ...opened, words: withToneChanges(withCharMeanings(opened.words, dict)) };
      update((s) => ({ own: s.own.map((x) => (x.id === opened.id && x.words === opened.words ? full : x)) }));
      if (alive.current) setSentence(full);
    }).catch(() => {});
  }, [opened]);

  const hearWord = (i: number) => {
    if (isListening()) return;
    const w = sentence.words[i];
    setSpeaking(i);
    void say(w.say || w.t).then(() => { if (alive.current) setSpeaking((s) => (s === i ? null : s)); });
  };
  const hearAll = (slow = false) => {
    if (isListening()) return;
    void say(text, { slow });
  };

  const charDone = (count: number | null) => {
    const step = steps[written];
    const all = { ...slips, [written]: count ?? 0 };
    const next = toWrite(written + 1);
    setSlips(all);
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

  const heardRight = async () => {
    right.current = true;
    setSaidRight(true);
    const passes = sayPasses || allKnown;
    if (passes) pass(true);
    const over = finishListening();
    await Promise.all([over, new Promise((done) => setTimeout(done, 900))]);
    if (!alive.current || !(passes || passed.current)) return;
    if (autoNext) return onNext();
    setFinished(true);
  };

  const sayIt = () => {
    if (mic !== 'off') return stopListening();
    setHeard(null);
    setProblem('');
    setSaidRight(false);
    right.current = false;
    if (!canListen()) return setProblem(PROBLEMS.failed);
    let last: Promise<void> = Promise.resolve();
    let turn = 0;
    setMic('opening');
    void listen({
      onReady: () => { if (alive.current) setMic('on'); },
      onHeard: (versions) => {
        const mine = ++turn;
        // Without the dictionary (offline), only the same characters count.
        last = loadDict(new Set([...text, ...versions.join('')].filter(isHan))).catch(() => new Map()).then((dict) => {
          if (!alive.current || right.current || mine !== turn) return;
          const verdict = judge(sentence.words, versions, dict);
          setHeard({ text: verdict.heard, verdict });
          if (verdict.pass) void heardRight();
        });
      },
      onEnd: (why) => {
        if (!alive.current) return;
        void last.then(() => {
          if (!alive.current) return;
          setMic('off');
          if (why !== 'done' && !right.current) setProblem(PROBLEMS[why]);
        });
      },
    });
  };
  const restart = () => {
    if (!finished && written === first && !(written in slips)) return board.current?.restart();
    // Asking to write it again means writing it, also when that made its last word a known one.
    onAgain(!!saved?.full || filledSteps(getStore(), sentence, Number(fillAfter)).size === steps.length);
  };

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
    <div className="absolute inset-0 flex flex-col gap-2 px-3 pt-1 pb-3 short:flex-row-reverse short:gap-3" data-finished={finished}>
      <div className="flex max-h-[62%] min-h-0 shrink-0 flex-col gap-1.5 short:max-h-none short:flex-1 short:justify-center">
        <SentenceStrip sentence={sentence} steps={steps} written={finished ? steps.length : written} filled={filled} showPinyin={pinyin !== 'after' || finished} showMeaning={meaning !== 'after' || finished} showHanzi={hanzi !== 'after' || finished} showChars={charMeaning} onHear={hearWord} speaking={speaking} missed={mic === 'off' && !saidRight ? heard?.verdict?.missed : undefined} />
        {sentence.en && <p className={`m-0 shrink-0 text-center text-base leading-snug ${mic !== 'off' || heard || problem ? 'hidden roomy:block' : ''}`}>{sentence.en}</p>}
        {(mic !== 'off' || heard || problem) && (
          <p role="status" data-said={saidRight} className={`m-0 flex min-h-10 items-center justify-center gap-x-2 rounded-md px-2 py-1 text-center text-sm leading-snug ${mic === 'off' && !saidRight ? 'flex-wrap overflow-y-auto' : 'shrink-0 overflow-hidden whitespace-nowrap'} ${saidRight ? 'bg-accent-soft font-semibold text-accent-deep' : 'text-ink'}`}>
            {saidRight ? <><Icon name="check" size={18} />That’s right!</>
              : problem || (mic === 'opening' ? 'Opening the microphone…' : mic === 'on' && !heard ? 'Say the whole sentence' : mic === 'off' ? <span>Not quite.<span className="hidden roomy:inline"> Tap Say to try again.</span></span> : '')}
            {heard && !problem && <span>Heard: <span lang="zh-CN" className="font-hanzi text-lg">{heard.text}</span></span>}
          </p>
        )}
        <div className="flex shrink-0 justify-center gap-[min(0.25rem,1vw)]" role="toolbar" aria-label="Sentence">
          <Tool icon="hear" label="Hear" name="Hear the sentence" onClick={() => hearAll()} />
          <Tool icon="slow" label="Slow" name="Hear it slowly" onClick={() => hearAll(true)} />
          <Tool icon={mic === 'off' ? 'mic' : 'stop'} label={mic === 'off' ? 'Say' : 'Stop'} name={mic === 'off' ? 'Say the sentence to pass it' : 'Stop listening'} on={mic !== 'off'} onClick={sayIt} />
          {!finished && <Tool icon="hint" label="Hint" name="Show the next stroke" onClick={() => board.current?.hint()} />}
          <Tool icon="redo" label="Redo" name="Write the sentence again" onClick={restart} />
          {!finished && <Tool icon="skip" label="Skip" name="Skip this sentence" onClick={onSkip} />}
        </div>
      </div>
      {finished || !step ? (
        <div className="flex min-h-0 flex-1 flex-col items-center [justify-content:safe_center] gap-3 overflow-y-auto text-center">
          <p className="m-0 text-xl font-bold" role="status">{allKnown && !saidRight ? 'You know every word here' : written < steps.length || allKnown ? 'Said right!' : slipped.length ? 'Written!' : 'Written without a slip!'}</p>
          {slipped.length > 0 && <p className="m-0 text-base">Slips on <span lang="zh-CN" className="font-hanzi text-xl">{slipped.join(' ')}</span></p>}
          {!saidRight && mic === 'off' && <p className="m-0 text-base text-muted">{allKnown ? 'You have written them all before. Tap Say to pass it by saying it.' : 'Now tap Say and say the whole sentence.'}</p>}
          <Button look="main" className="min-w-44" onClick={() => { if (allKnown) pass(false); onNext(); }}>
            Next sentence
          </Button>
          {allKnown && !saidRight && <Button className="min-w-44" onClick={() => onAgain(true)}>Write it anyway</Button>}
        </div>
      ) : (
        <Board ref={board} char={step.char} turn={`${sentence.id}:${written}`} outline={strength} leniency={leniency} hintAfter={hintAfter} guides={guides} onDone={charDone} />
      )}
    </div>
  );
}

function Tool({ icon, label, name, on, onClick }: { icon: IconName; label: ReactNode; name: string; on?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`flex h-12 w-[min(3rem,15vw)] shrink-0 flex-col items-center justify-center gap-0.5 rounded-md border-0 text-[11px] font-semibold leading-none ${on ? 'bg-danger text-paper' : 'bg-transparent text-ink'}`} aria-label={name} title={name} onClick={onClick}>
      <Icon name={icon} />
      <span aria-hidden="true">{label}</span>
    </button>
  );
}
