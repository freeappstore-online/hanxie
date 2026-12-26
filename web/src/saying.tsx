import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@freeappstore/sdk/ui';
import { Icon } from './icons';
import { loadDict } from './lib/data';
import { type ListenEnd, canListen, finishListening, isListening, listen, stopListening } from './lib/listen';
import { type Judged, type Piece, type Under, follow, judge, pieces } from './lib/match';
import { voiceStep } from './lib/voice';
import { withToneChanges } from './lib/pinyin';
import { update } from './lib/progress';
import { lacksCharMeanings, needsResplit, withCharMeanings } from './lib/segment';
import { speak, stopSpeaking } from './lib/speech';
import { type Sentence, isHan, sentenceText } from './lib/types';
import { useSpeechSettings } from './settings';

/** Whether the screen is still open, for what comes back later. */
function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  return alive;
}

/** The open sentence. One added before characters had their own meanings, or split wrongly after a number, is put right, if the dictionary can load. */
export function useRepaired(opened: Sentence): Sentence {
  const [sentence, setSentence] = useState(opened);
  const alive = useAlive();
  useEffect(() => {
    if (!opened.own || !(opened.words.some(lacksCharMeanings) || needsResplit(opened.words))) return;
    loadDict([...new Set(opened.words.flatMap((w) => [...w.t]).filter(isHan))]).then((dict) => {
      const full = { ...opened, words: withToneChanges(withCharMeanings(opened.words, dict)) };
      update((s) => ({ own: s.own.map((x) => (x.id === opened.id && x.words === opened.words ? full : x)) }));
      if (alive.current) setSentence(full);
    }).catch(() => {});
  }, [opened, alive]);
  return sentence;
}

/** Reads the sentence and its words aloud. With `atStart`, it reads the sentence when it opens. */
export function useVoice(sentence: Sentence, atStart: boolean) {
  const { rate, voice } = useSpeechSettings();
  const [speaking, setSpeaking] = useState<number | null>(null);
  const toast = useToast();
  const alive = useAlive();
  const text = sentenceText(sentence);

  const say = useCallback(async (what: string, opts: { quiet?: boolean } = {}) => {
    const result = await speak(what, { rate, voice });
    if (result === 'failed' && !opts.quiet && alive.current) toast.show('No Mandarin voice answered. Add a Chinese voice in your phone’s speech settings.', { variant: 'error' });
    return result;
    // The toast does not change what is said.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rate, voice]);

  // A browser stays silent until the first tap, so the first sentence may start without sound.
  useEffect(() => {
    if (atStart && (navigator.userActivation?.hasBeenActive ?? true)) void say(text, { quiet: true });
    return () => {
      stopSpeaking();
      stopListening(true);
    };
    // Only when the sentence opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hearWord = (i: number) => {
    if (isListening()) return;
    const w = sentence.words[i];
    setSpeaking(i);
    void say(w.say || w.t).then(() => { if (alive.current) setSpeaking((s) => (s === i ? null : s)); });
  };
  return { say, hearWord, speaking };
}

const PROBLEMS: Record<Exclude<ListenEnd, 'done'>, string> = {
  silent: 'No words were heard. Tap the microphone and say the sentence a little louder.',
  deaf: 'No sound is reaching Hanxie. End any call, then close Hanxie fully (swipe it away) and open it again.',
  unclear: 'There was sound, but no words were recognized. Tap the microphone and try again.',
  stuck: 'The microphone didn’t open. End any call, then close Hanxie fully (swipe it away) and open it again.',
  busy: 'The microphone can’t be used right now. End any call or recording, then try again.',
  denied: 'The microphone is off for this app. Allow it in your browser’s settings to say the sentence.',
  off: 'Speech recognition is off on this phone. On an iPhone, turn on Dictation in Settings, General, Keyboard.',
  network: 'The browser’s speech service can’t be reached right now.',
  language: 'This browser can’t recognize Mandarin.',
  failed: 'This browser can’t recognize speech.',
  broken: 'The downloaded speech recognition didn’t start. Remove it in Settings, then download it again.',
};
/** Nothing the person does here makes these work, so they are told what does. */
const HOPELESS = new Set<ListenEnd>(['network', 'language', 'failed']);
/** These don't happen with the recognizer that can be downloaded, which also needs no connection. */
const HELPED = new Set<ListenEnd>(['deaf', 'unclear', 'stuck', 'off', 'network', 'language', 'failed']);

export interface Saying {
  mic: 'off' | 'opening' | 'on';
  heard: {
    pieces: Piece[];
    verdict: Judged | null;
    /** What was heard for each character, by "word:place". */
    under: Record<string, Under[]>;
  } | null;
  problem: string;
  slow: 'opening' | 'quiet' | null;
  saidRight: boolean;
  /** Said word by word: the word to say now. */
  word: number;
  /** Leaves the word to say now, and goes on with the next. */
  skipWord: () => void;
  /** Starts listening, or stops. */
  toggle: () => void;
  /** Takes the result of the last try away. */
  clear: () => void;
}

export interface SayingOptions {
  /** One word after the other: it goes on only when a word was said right. */
  byWord?: boolean;
  /** All words were said or skipped, and at least one was skipped. */
  onSkipped?: () => void;
  /** What still helps when speech can't be recognized at all. */
  instead: string;
  /** The sentence was said right. */
  onRight: () => void;
  /** The same, once the microphone has closed and the result could be seen. */
  onSettled: () => void;
}

/** Before the dictionary is there, only the same character is known to be right; the others may still turn out to sound the same. */
const notCompared = (under: Record<string, Under[]>) =>
  Object.fromEntries(Object.entries(under).map(([k, v]) => [k, v.map((u): Under => (u.fit === 'right' ? u : { ...u, fit: 'around' }))]));

/** Listens to the sentence and compares what was heard, as it comes in. */
export function useSaying(sentence: Sentence, { instead, onRight, onSettled, byWord = false, onSkipped }: SayingOptions): Saying {
  const [mic, setMic] = useState<Saying['mic']>('off');
  const [heard, setHeard] = useState<Saying['heard']>(null);
  const [slow, setSlow] = useState<Saying['slow']>(null);
  const [problem, setProblem] = useState('');
  const [saidRight, setSaidRight] = useState(false);
  const alive = useAlive();
  const right = useRef(false);
  const [word, setWord] = useState(0);
  // Where the words said so far end, in the sentence and in what this opening of the microphone heard.
  const at = useRef({ word: 0, used: 0 });
  const skipped = useRef(false);
  const stopped = useRef(false);
  const lastHeard = useRef(0);
  const text = sentenceText(sentence);
  const settled = useRef(onSettled);
  settled.current = onSettled;

  const explain = (why: Exclude<ListenEnd, 'done'>) => {
    const canGet = HELPED.has(why) && ['none', 'stopped', 'loading'].includes(voiceStep());
    if (canGet && !navigator.onLine) return setProblem('Speaking needs a connection, or the speech download in Settings.');
    setProblem(PROBLEMS[why] + (canGet ? `${HOPELESS.has(why) ? ' Get' : ' Or get'} the speech download in Settings.` : HOPELESS.has(why) ? ` ${instead}` : ''));
  };

  const heardRight = async () => {
    right.current = true;
    setSaidRight(true);
    onRight();
    await Promise.all([finishListening(), new Promise((done) => setTimeout(done, 900))]);
    if (alive.current) settled.current();
  };

  /** All words are behind it. */
  const wordsOver = () => {
    if (right.current) return;
    if (!skipped.current) return void heardRight();
    right.current = true;
    onSkipped?.();
    void finishListening().then(() => { if (alive.current) settled.current(); });
  };

  const moveTo = (next: { word: number; used: number }) => {
    at.current = next;
    setWord(next.word);
    if (next.word >= sentence.words.length) wordsOver();
  };

  const skipWord = () => {
    if (right.current) return;
    skipped.current = true;
    const from = at.current.word;
    setHeard((was) => was && { ...was, under: Object.fromEntries(Object.entries(was.under).filter(([k]) => !k.startsWith(`${from}:`))) });
    moveTo({ word: from + 1, used: lastHeard.current });
  };

  /** Listens on through pauses. Words that were said right stay, also when the microphone closes and is opened again. */
  const listenByWord = (again: boolean) => {
    let last: Promise<void> = Promise.resolve();
    let any = false;
    at.current = { ...at.current, used: 0 };
    lastHeard.current = 0;
    if (!again) setMic('opening');
    void listen({
      long: true,
      onReady: () => { if (alive.current) { setMic('on'); setSlow(null); } },
      onSlow: (what) => { if (alive.current && !again) setSlow(what); },
      onHeard: (versions) => {
        if (!alive.current || right.current) return;
        any = true;
        lastHeard.current = pieces(versions[0]).length;
        last = loadDict(new Set([...text, ...versions.join('')].filter(isHan))).catch(() => new Map()).then((dict) => {
          if (!alive.current || right.current) return;
          const from = at.current;
          const now = follow(sentence.words, from, versions, dict);
          setHeard((was) => ({
            pieces: pieces(versions[0]),
            verdict: null,
            under: { ...Object.fromEntries(Object.entries(was?.under ?? {}).filter(([k]) => +k.split(':')[0] < from.word)), ...now.under },
          }));
          if (now.word > from.word) moveTo({ word: now.word, used: now.used });
        });
      },
      onEnd: (why) => {
        if (!alive.current) return;
        void last.then(() => {
          if (!alive.current || right.current) return;
          // Phones close the microphone after a pause; while words are coming, it opens again.
          if (why === 'done' && any && !stopped.current) return listenByWord(true);
          setMic('off');
          if (why !== 'done' && !(again && why !== 'silent')) explain(why);
        });
      },
    });
  };

  const toggle = () => {
    if (mic !== 'off') {
      stopped.current = true;
      return stopListening();
    }
    stopped.current = false;
    setProblem('');
    setSlow(null);
    if (byWord) return canListen() ? listenByWord(false) : explain('failed');
    setHeard(null);
    setSaidRight(false);
    right.current = false;
    if (!canListen()) return explain('failed');
    let last: Promise<void> = Promise.resolve();
    let turn = 0;
    let compared = false;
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
          return {
            pieces: now.map((p, i) => (was?.pieces[i]?.t === p.t ? was.pieces[i] : p)),
            verdict: null,
            under: compared ? was?.under ?? {} : notCompared(judge(sentence.words, versions, new Map()).under),
          };
        });
        // Without the dictionary (offline), only the same characters count.
        last = loadDict(new Set([...text, ...versions.join('')].filter(isHan))).catch(() => new Map()).then((dict) => {
          if (!alive.current || right.current || mine !== turn) return;
          const verdict = judge(sentence.words, versions, dict);
          compared = true;
          setHeard({ pieces: verdict.heard, verdict, under: verdict.under });
          if (verdict.pass) void heardRight();
        });
      },
      onEnd: (why) => {
        if (!alive.current) return;
        void last.then(() => {
          if (!alive.current) return;
          setMic('off');
          if (why !== 'done' && !right.current) explain(why);
        });
      },
    });
  };

  return { mic, heard, problem, slow, saidRight, word, skipWord, toggle, clear: () => { setHeard(null); setProblem(''); } };
}

/** What the microphone is doing and what it heard: right in green, wrong in red. */
export function HeardLine({ saying: { mic, heard, problem, slow, saidRight }, className = 'text-sm' }: { saying: Saying; className?: string }) {
  return (
    <p role="status" data-said={saidRight} className={`m-0 leading-snug ${className} ${saidRight ? 'font-semibold text-accent-deep' : 'text-ink'}`}>
      {saidRight ? <span className="mr-2 inline-flex items-center gap-1 align-middle"><Icon name="check" size={18} />That’s right!</span>
        : problem || (mic === 'opening' ? (slow ? 'Still opening. If your phone asks, allow the microphone and speech recognition.' : <span className="sr-only">Opening the microphone</span>)
          : mic === 'on' && !heard ? (slow ? 'No words yet. Say it a little louder.' : <span className="sr-only">Microphone on</span>)
            : mic === 'off' && heard ? (heard.verdict ? 'Not quite. ' : 'Tap the microphone to go on. ') : '')}
      {heard && !problem && (
        <span className="text-muted">Heard: <span lang="zh-CN" data-heard className="t-zh text-[calc(1.5rem*var(--zh-size))] font-normal leading-tight text-ink">
          {heard.pieces.map((p, i) => <span key={i} data-fit={p.fit} className={p.fit === 'right' ? 'text-accent-deep' : p.fit === 'wrong' ? 'bg-danger-soft underline decoration-danger decoration-2 underline-offset-4' : ''}>{p.t}</span>)}
        </span></span>
      )}
    </p>
  );
}
