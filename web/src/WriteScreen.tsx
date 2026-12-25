import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSetting, useToast } from '@freeappstore/sdk/ui';
import { Board, type BoardHandle } from './Board';
import { SentenceStrip } from './SentenceStrip';
import { Button } from './Button';
import { Icon, type IconName } from './icons';
import { finishChar, finishSentence, findSentence, getStore, outlineStrength, pickNext, update } from './lib/progress';
import { type Recording, canRecord, cancelRecording, play, startRecording, stopPlayback, stopRecording } from './lib/recorder';
import { speak, stopSpeaking } from './lib/speech';
import { type Sentence, sentenceText, stepsOf } from './lib/types';
import { PRECISION, useSpeechSettings } from './settings';

const NEXT_AFTER = 6;

export function startSentence(id: string) {
  update(() => ({ current: { id, step: 0, slips: {} } }));
}

function currentSentence(): Sentence {
  const s = getStore();
  const kept = s.current && findSentence(s.current.id, s);
  if (kept) return kept;
  const next = pickNext(s, null);
  startSentence(next.id);
  return next;
}

export function WriteScreen() {
  const [turn, setTurn] = useState(() => ({ n: 0, sentence: currentSentence() }));
  const go = useCallback((sentence: Sentence) => {
    startSentence(sentence.id);
    setTurn((t) => ({ n: t.n + 1, sentence }));
  }, []);
  return (
    <>
      <h1 className="sr-only">Write a sentence</h1>
      <Practice
        key={turn.n}
        sentence={turn.sentence}
        onNext={() => go(pickNext(getStore(), turn.sentence.id))}
        onAgain={() => go(turn.sentence)}
      />
    </>
  );
}

function Practice({ sentence, onNext, onAgain }: { sentence: Sentence; onNext: () => void; onAgain: () => void }) {
  const steps = useMemo(() => stepsOf(sentence), [sentence]);
  const text = sentenceText(sentence);
  const [saved] = useState(() => { const c = getStore().current; return c?.id === sentence.id ? c : null; });
  const [written, setWritten] = useState(() => Math.min(saved?.step ?? 0, Math.max(0, steps.length - 1)));
  const [slips, setSlips] = useState<Record<number, number>>(saved?.slips ?? {});
  const [finished, setFinished] = useState(steps.length === 0);
  const [recording, setRecording] = useState(false);
  const [mine, setMine] = useState<Recording | null>(null);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const board = useRef<BoardHandle>(null);
  const toast = useToast();
  const fail = (message: string) => toast.show(message, { variant: 'error' });
  const alive = useRef(true);

  const { rate, voice } = useSpeechSettings();
  const [pinyin] = useSetting<string>('pinyin');
  const [meaning] = useSetting<string>('meaning');
  const [outline] = useSetting<string>('outline');
  const [fadeAfter] = useSetting<string>('fadeAfter');
  const [precision] = useSetting<string>('precision');
  const [guides] = useSetting<string>('guides');
  const [sayStart] = useSetting<boolean>('sayStart');
  const [sayWord] = useSetting<boolean>('sayWord');
  const [autoNext] = useSetting<boolean>('autoNext');

  const say = useCallback(async (what: string, opts: { slow?: boolean; quiet?: boolean } = {}) => {
    const result = await speak(what, { rate: opts.slow ? rate * 0.6 : rate, voice });
    if (result === 'failed' && !opts.quiet && alive.current) fail('No Mandarin voice answered. Add a Chinese voice in your phone’s speech settings.');
    return result;
  }, [rate, voice]);

  // A browser stays silent until the first tap, so the first sentence may start without sound.
  useEffect(() => {
    alive.current = true;
    if (sayStart && written === 0 && !finished && (navigator.userActivation?.hasBeenActive ?? true)) void say(text, { quiet: true });
    return () => {
      alive.current = false;
      stopSpeaking();
      stopPlayback();
      cancelRecording();
    };
    // Only when the sentence opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => { if (mine) URL.revokeObjectURL(mine.url); }, [mine]);

  const hearWord = (i: number) => {
    setCountdown(null);
    stopPlayback();
    const w = sentence.words[i];
    setSpeaking(i);
    void say(w.say || w.t).then(() => { if (alive.current) setSpeaking((s) => (s === i ? null : s)); });
  };
  const hearAll = (slow = false) => {
    setCountdown(null);
    stopPlayback();
    void say(text, { slow });
  };

  const charDone = (count: number) => {
    const step = steps[written];
    const all = { ...slips, [written]: count };
    const next = written + 1;
    setSlips(all);
    update((s) => finishChar(s, step.char, count));
    const wordEnds = steps[next]?.word !== step.word;
    if (next < steps.length) {
      update(() => ({ current: { id: sentence.id, step: next, slips: all } }));
      if (wordEnds && sayWord) void say(sentence.words[step.word].say || sentence.words[step.word].t, { quiet: true });
      // Leave the finished character on the board for a moment.
      setTimeout(() => { if (alive.current) setWritten(next); }, 420);
      return;
    }
    const clean = steps.filter((_, i) => !all[i]).length / steps.length;
    update((s) => finishSentence(s, sentence.id, clean));
    setTimeout(() => {
      if (!alive.current) return;
      setWritten(next);
      setFinished(true);
      void say(text, { quiet: true }).then((r) => { if (alive.current && autoNext && r !== 'stopped') setCountdown(NEXT_AFTER); });
    }, 520);
  };

  useEffect(() => {
    if (countdown === null) return;
    const t = setTimeout(() => (countdown <= 1 ? onNext() : setCountdown(countdown - 1)), 1000);
    return () => clearTimeout(t);
  }, [countdown, onNext]);

  const compare = async (rec: Recording) => {
    setCountdown(null);
    stopPlayback();
    const r = await say(text, { quiet: true });
    if (r === 'stopped' || !alive.current) return;
    if (!(await play(rec)) && alive.current) toast.show('Tap You to hear your recording.');
  };
  const record = async () => {
    setCountdown(null);
    if (recording) return stopRecording();
    stopSpeaking();
    stopPlayback();
    if (!canRecord()) return fail('This browser cannot record sound.');
    try {
      await startRecording((r) => {
        if (!alive.current) { if (r) URL.revokeObjectURL(r.url); return; }
        setRecording(false);
        if (!r) return;
        setMine(r);
        void compare(r);
      });
      if (!alive.current) return cancelRecording();
      setRecording(true);
    } catch {
      fail('The microphone is off for this app. Allow it in your browser’s settings to record yourself.');
    }
  };
  const restart = () => {
    setCountdown(null);
    if (written === 0) return board.current?.restart();
    onAgain();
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
        <SentenceStrip sentence={sentence} steps={steps} written={finished ? steps.length : written} showPinyin={pinyin !== 'after' || finished} showMeaning={meaning !== 'after' || finished} onHear={hearWord} speaking={speaking} />
        {sentence.en && <p className="m-0 shrink-0 text-center text-base leading-snug">{sentence.en}</p>}
        {mine && !recording && (
          <div className="flex shrink-0 flex-wrap items-center justify-center gap-2" role="group" aria-label="Compare your recording">
            <Button onClick={() => void compare(mine)}><Icon name="play" size={18} />Both</Button>
            <Button onClick={() => hearAll()}>Voice</Button>
            <Button onClick={() => { setCountdown(null); stopSpeaking(); void play(mine); }}>You</Button>
          </div>
        )}
        <div className="flex shrink-0 justify-center gap-[min(0.25rem,1vw)]" role="toolbar" aria-label="Sentence">
          <Tool icon="hear" label="Hear" name="Hear the sentence" onClick={() => hearAll()} />
          <Tool icon="slow" label="Slow" name="Hear it slowly" onClick={() => hearAll(true)} />
          <Tool icon={recording ? 'stop' : 'mic'} label={recording ? 'Stop' : 'Record'} name={recording ? 'Stop recording' : 'Record yourself'} on={recording} onClick={() => void record()} />
          {!finished && <Tool icon="hint" label="Hint" name="Show the next stroke" onClick={() => board.current?.hint()} />}
          <Tool icon="redo" label="Redo" name="Write the sentence again" onClick={restart} />
          {!finished && <Tool icon="skip" label="Skip" name="Skip this sentence" onClick={onNext} />}
        </div>
      </div>
      {finished || !step ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto text-center">
          <p className="m-0 text-xl font-bold" role="status">{slipped.length ? 'Written!' : 'Written without a slip!'}</p>
          {slipped.length > 0 && <p className="m-0 text-base">Slips on <span lang="zh-CN" className="font-hanzi text-xl">{slipped.join(' ')}</span></p>}
          <p className="m-0 text-base text-muted">Now say the whole sentence aloud.</p>
          <Button look="main" className="min-w-44" onClick={onNext}>
            Next sentence{countdown !== null && <span aria-hidden="true" className="tabular-nums">({countdown})</span>}
          </Button>
          {countdown !== null && <Button onClick={() => setCountdown(null)}>Stay here</Button>}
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
