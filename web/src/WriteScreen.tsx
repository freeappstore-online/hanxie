import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSetting, useToast } from '@freeappstore/sdk/ui';
import { Board } from './Board';
import { SentenceStrip } from './SentenceStrip';
import { Button } from './Button';
import { Icon, type IconName } from './icons';
import { filledSteps, finishChar, finishSentence, finishWord, findSentence, getStore, history, openSentence, outlineStrength, pickNext, skipSentence, suggestAgain, update } from './lib/progress';
import { type ListenEnd, canListen, finishListening, isListening, listen, stopListening } from './lib/listen';
import { type Judged, type Piece, judge, pieces } from './lib/match';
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
          onWriteAll={() => go(sentence, true)}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center [justify-content:safe_center] gap-3 overflow-y-auto p-4 text-center">
          <p className="m-0 text-xl font-bold" role="status">You have done every sentence!</p>
          <p className="m-0 max-w-sm text-base text-muted">Tap Suggest again on the ones you want back, or add new ones of your own.</p>
          <Button look="main" className="min-w-52" onClick={onHistory}><Icon name="history" size={18} />Open History</Button>
          <Button className="min-w-52" onClick={onAdd}><Icon name="plus" size={18} />Add mine</Button>
          <Button className="min-w-52" onClick={() => { update((s) => suggestAgain(s, history(s).map((x) => x.id).reverse(), true)); goOn(); }}>Suggest them all again</Button>
        </div>
      )}
    </>
  );
}

const PROBLEMS: Record<Exclude<ListenEnd, 'done'>, string> = {
  silent: 'No words were heard. Tap the microphone and say the sentence a little louder.',
  deaf: 'No sound is reaching Hanxie. End any call, then close Hanxie fully (swipe it away) and open it again.',
  unclear: 'There was sound, but no words were recognized. Check your connection, then tap the microphone and try again.',
  stuck: 'The microphone didn’t open. End any call, then close Hanxie fully (swipe it away) and open it again.',
  busy: 'The microphone can’t be used right now. End any call or recording, then try again.',
  denied: 'The microphone is off for this app. Allow it in your browser’s settings to say the sentence.',
  off: 'Speech recognition is off on this phone. On an iPhone, turn on Dictation in Settings, General, Keyboard.',
  network: 'The browser’s speech service can’t be reached right now. Writing the sentence still passes it.',
  language: 'This browser can’t recognize Mandarin. Writing the sentence still passes it.',
  failed: 'This browser can’t recognize speech. Writing the sentence still passes it.',
};

function Practice({ sentence: opened, onNext, onSkip, onWriteAll }: { sentence: Sentence; onNext: () => void; onSkip: () => void; onWriteAll: () => void }) {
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
  const [heard, setHeard] = useState<{ pieces: Piece[]; verdict: Judged | null } | null>(null);
  const [slow, setSlow] = useState<'opening' | 'quiet' | null>(null);
  const heardBox = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState('');
  const [saidRight, setSaidRight] = useState(false);
  const [speaking, setSpeaking] = useState<number | null>(null);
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

  const say = useCallback(async (what: string, opts: { quiet?: boolean } = {}) => {
    const result = await speak(what, { rate, voice });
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

  const charDone = (count: number | null) => {
    const step = steps[written];
    const all = { ...slips, [written]: count ?? 0 };
    const next = toWrite(written + 1);
    setSlips(all);
    // The result of an earlier try gives its place back to the translation.
    if (mic === 'off') {
      setHeard(null);
      setProblem('');
    }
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
    setSlow(null);
    setSaidRight(false);
    right.current = false;
    if (!canListen()) return setProblem(PROBLEMS.failed);
    let last: Promise<void> = Promise.resolve();
    let turn = 0;
    setMic('opening');
    void listen({
      onReady: () => { if (alive.current) { setMic('on'); setSlow(null); } },
      onSlow: (what) => { if (alive.current) setSlow(what); },
      onHeard: (versions) => {
        const mine = ++turn;
        if (!alive.current || right.current) return;
        // Shown as it comes in; what fits and what doesn't follows as soon as it is compared.
        setHeard((was) => {
          const now = pieces(versions[0]);
          return { pieces: now.map((p, i) => (was?.pieces[i]?.t === p.t ? was.pieces[i] : p)), verdict: null };
        });
        // Without the dictionary (offline), only the same characters count.
        last = loadDict(new Set([...text, ...versions.join('')].filter(isHan))).catch(() => new Map()).then((dict) => {
          if (!alive.current || right.current || mine !== turn) return;
          const verdict = judge(sentence.words, versions, dict);
          setHeard({ pieces: verdict.heard, verdict });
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
            <RoundButton icon={mic === 'off' ? 'mic' : 'stop'} name={mic === 'off' ? 'Say the sentence to pass it' : 'Stop listening'} on={mic !== 'off'} onClick={sayIt} />
          </div>
          <div ref={heardBox} className="max-h-[24vh] min-w-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain">
            {sentence.en && <p data-en className={`t-en m-0 text-[calc(1rem*var(--en-size))] leading-snug ${mic !== 'off' || heard || problem ? 'hidden roomy:block' : ''}`}>{sentence.en}</p>}
            {(mic !== 'off' || heard || problem) && (
              <p role="status" data-said={saidRight} className={`m-0 text-sm leading-snug ${saidRight ? 'font-semibold text-accent-deep' : 'text-ink'}`}>
                {saidRight ? <span className="mr-2 inline-flex items-center gap-1 align-middle"><Icon name="check" size={18} />That’s right!</span>
                  : problem || (mic === 'opening' ? (slow ? 'Still opening. If your phone asks, allow the microphone and speech recognition.' : 'Opening the microphone…')
                    : mic === 'on' && !heard ? (slow ? 'Listening, but no words yet. Say it a little louder.' : 'Listening. Say the whole sentence')
                      : mic === 'off' ? 'Not quite. ' : '')}
                {heard && !problem && (
                  <span className="text-muted">Heard: <span lang="zh-CN" data-heard className="t-zh text-[calc(1.5rem*var(--zh-size))] font-normal leading-tight text-ink">
                    {heard.pieces.map((p, i) => <span key={i} data-fit={p.fit} className={p.fit === 'right' ? 'text-accent-deep' : p.fit === 'wrong' ? 'bg-danger-soft underline decoration-danger decoration-2 underline-offset-4' : ''}>{p.t}</span>)}
                  </span></span>
                )}
              </p>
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

function RoundButton({ icon, name, on, onClick }: { icon: IconName; name: string; on?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full border ${on ? 'border-danger bg-danger text-paper' : 'border-line-strong bg-panel text-ink'}`} aria-label={name} title={name} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}
