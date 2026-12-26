// Listens for Mandarin: with the recognizer downloaded to the phone where there is
// one, and otherwise with the browser's own speech recognition (Web Speech API).
import { type Ear, hasEar, openEar } from './ear';
import { type Meter, openMeter } from './level';
import { speak, stopSpeaking } from './speech';

interface Alternative { transcript: string }
interface ResultEvent { results: ArrayLike<ArrayLike<Alternative> & { isFinal: boolean }> }
interface Recognizer {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onstart: (() => void) | null; onsoundstart: (() => void) | null; onspeechstart: (() => void) | null; onend: (() => void) | null;
  onresult: ((e: ResultEvent) => void) | null; onerror: ((e: { error: string }) => void) | null;
}
type Browser = { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };

const ctor = () => (window as unknown as Browser).SpeechRecognition ?? (window as unknown as Browser).webkitSpeechRecognition;
export const canListen = () => typeof window !== 'undefined' && (hasEar() || !!ctor());

/** An iPhone or iPad, where every browser listens through Safari. */
const apple = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** deaf: the microphone opened but no sound came through. unclear: there was sound, but no words. stuck: it never opened. broken: the downloaded recognizer doesn't start. */
export type ListenEnd = 'done' | 'broken' | 'silent' | 'deaf' | 'unclear' | 'stuck' | 'denied' | 'busy' | 'off' | 'network' | 'language' | 'failed';
const ENDS: Record<string, ListenEnd> = {
  'no-speech': 'silent', aborted: 'silent', 'not-allowed': 'denied', 'service-not-allowed': 'off', 'audio-capture': 'busy', network: 'network', 'language-not-supported': 'language',
};

interface Session { long: boolean; rec: Recognizer | null; ear: Ear | null; meter: Meter | null; over: Promise<void>; close: (why: ListenEnd) => void }
let session: Session | null = null;
export const isListening = () => !!session;

/** How loud the microphone's sound is right now, from 0 to 1. Null where the browser keeps the sound to itself, undefined when nothing listens. */
export const soundLevel = (): number | null | undefined => (session ? (session.ear ?? session.meter)?.level() ?? null : undefined);
let sign = 0;
/** When the browser last reported sound or words. */
export const lastSign = () => sign;
/**
 * Whether the page may measure the microphone while the browser's own recognition uses it. On a phone
 * they take it from each other: one of them then gets silence. In Safari that is not certain either.
 */
const canShare = () => !apple() && !/Android/.test(navigator.userAgent) && /Chrome\//.test(navigator.userAgent);

export interface Listener {
  /** Keep listening through pauses, for a sentence said word by word. */
  long?: boolean;
  /** The microphone is open. */
  onReady: () => void;
  /** It is taking long: to open, or to hear a first word. */
  onSlow: (what: 'opening' | 'quiet') => void;
  /** What was heard so far, the likeliest version first. */
  onHeard: (versions: string[]) => void;
  onEnd: (why: ListenEnd) => void;
}

/** Everything heard, with each version of its last part. */
function versionsOf(results: ResultEvent['results']): string[] {
  const parts = Array.from(results);
  const before = parts.slice(0, -1).map((r) => r[0]?.transcript ?? '').join('');
  return [...new Set(Array.from(parts.at(-1) ?? [], (a) => before + a.transcript))].filter((t) => t.trim());
}

const pause = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });

/** Listens for one sentence. Call it from a tap. */
export async function listen({ long = false, onReady, onSlow, onHeard, onEnd }: Listener): Promise<void> {
  stopListening(true);
  const Recognition = ctor();
  if (!Recognition && !hasEar()) return onEnd('failed');
  const timers: number[] = [];
  const clear = () => { timers.splice(0).forEach(clearTimeout); };
  const after = (ms: number, run: () => void) => { timers.push(window.setTimeout(() => { if (session === me) run(); }, ms)); };
  let resolve = () => {};
  const me: Session = {
    long,
    rec: null,
    ear: null,
    meter: null,
    over: new Promise<void>((r) => { resolve = r; }),
    close: (why) => {
      if (session !== me) return;
      session = null;
      me.meter?.stop();
      clear();
      onEnd(why);
      resolve();
    },
  };
  session = me;
  const phone = apple();

  /** With the recognizer on the phone. No sound goes anywhere, and no connection is needed. */
  const here = () => {
    stopSpeaking();
    let heard = false;
    let opened = false;
    const nothing = (): ListenEnd => (!me.ear?.peak() ? 'deaf' : me.ear.peak() < 0.02 ? 'silent' : 'unclear');
    const leave = (why: ListenEnd) => { me.ear?.drop(); me.close(why); };
    after(4000, () => onSlow('opening'));
    after(40_000, () => leave('stuck'));
    me.ear = openEar({
      long,
      onOpen: () => {
        if (session !== me) return;
        opened = true;
        clear();
        onReady();
        after(20_000, () => leave('broken'));
      },
      onReady: () => {
        if (session !== me || !opened || heard) return;
        clear();
        after(4500, () => onSlow('quiet'));
        after(12_000, () => leave(nothing()));
      },
      onWords: (text) => {
        if (session !== me) return;
        heard = true;
        clear();
        if (long) after(20_000, () => leave('silent'));
        else after(12_000, () => leave('done'));
        onHeard([text]);
      },
      onDone: () => me.close(heard ? 'done' : nothing()),
      onFail: (why) => {
        if (session !== me) return;
        clear();
        if (why !== 'engine') return me.close(why);
        me.ear = null;
        if (Recognition) void attempt(false);
        else me.close('broken');
      },
    });
  };

  const attempt = async (again: boolean): Promise<void> => {
    if (phone) {
      // On iOS 26 and 27 recognition hears once, and after that the microphone opens but nothing
      // comes through, even when the page is loaded again, until the browser is closed fully
      // (WebKit bug 321436). It hears again when the page has just spoken, so the voice says a word
      // every time, with its volume at nothing: the phone's sound still changes hands, and nobody
      // hears it. It has to finish by itself: cutting it off brings the fault back.
      const cue = await Promise.race([speak('请说', { rate: 1, volume: 0 }), pause(4500)]);
      if (session !== me) return;
      if (!cue) stopSpeaking();
    } else stopSpeaking();

    let heard = false;
    let sound = false;
    let opened = 0;
    let problem: ListenEnd | null = null;
    let left = false;
    const rec = new Recognition!();
    me.rec = rec;
    const mine = () => session === me && !left;
    const nothing = (): ListenEnd => (sound ? 'unclear' : phone ? 'deaf' : 'silent');
    /** One more try before giving up on a microphone that lets nothing through. */
    const retry = () => {
      left = true;
      clear();
      rec.abort();
      void pause(300).then(() => { if (session === me) void attempt(true); });
    };
    const giveUp = (why: ListenEnd) => { me.close(why); rec.abort(); };
    rec.lang = 'zh-CN';
    // Android repeats itself when it is asked to go on, so there it starts again instead.
    rec.continuous = long && !/Android/.test(navigator.userAgent);
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.onstart = () => {
      if (!mine()) return;
      opened = Date.now();
      clear();
      onReady();
      if (canShare() && !me.meter) openMeter().then((m) => { if (session === me && !me.meter) me.meter = m; else m.stop(); }).catch(() => undefined);
      after(4500, () => onSlow('quiet'));
      // Some phones open the microphone and then never answer.
      if (phone && !again) after(8000, () => (sound ? after(5000, () => giveUp(nothing())) : retry()));
      else after(phone ? 9000 : 12_000, () => (sound ? after(5000, () => giveUp(nothing())) : giveUp(nothing())));
    };
    rec.onsoundstart = rec.onspeechstart = () => { sound = true; sign = Date.now(); };
    rec.onresult = (e) => {
      if (!mine()) return;
      const versions = versionsOf(e.results);
      if (!versions.length) return;
      heard = true;
      sign = Date.now();
      clear();
      after(long ? 15_000 : 8000, () => giveUp(long ? 'silent' : 'done'));
      onHeard(versions);
    };
    rec.onerror = (e) => { problem = ENDS[e.error] ?? 'failed'; };
    rec.onend = () => {
      if (!mine()) return;
      if (heard) return me.close('done');
      // Closed again at once, with no time to say anything.
      if (phone && !again && (!problem || problem === 'silent') && Date.now() - (opened || Date.now()) < 1500) return retry();
      me.close(problem && problem !== 'silent' ? problem : sound ? 'unclear' : 'silent');
    };
    // The first time, the phone may be asking about the microphone meanwhile.
    after(4000, () => onSlow('opening'));
    after(again ? 8000 : 40_000, () => giveUp('stuck'));
    try {
      rec.start();
    } catch {
      me.close('failed');
    }
  };
  if (hasEar()) here();
  else await attempt(false);
}

/** Stops now. With `drop`, nothing more is reported. */
export function stopListening(drop = false) {
  const was = session;
  if (!was) return;
  if (drop) {
    session = null;
    was.meter?.stop();
    was.rec?.abort();
    was.ear?.drop();
  } else if (was.ear) {
    was.ear.finish();
    setTimeout(() => { was.ear?.drop(); was.close('done'); }, 3000);
  } else if (was.rec) {
    was.rec.stop();
    // Some phones never answer a stop.
    setTimeout(() => was.close('done'), 3000);
  }
  else { stopSpeaking(); was.close('done'); }
}

/** Ends a session that has heard enough. An iPhone is left to end it by itself, or it may not hear the next one. */
export async function finishListening(): Promise<void> {
  const was = session;
  if (!was) return;
  if (was.ear) { was.ear.drop(); return was.close('done'); }
  if (was.long) was.rec?.stop();
  if (apple() || was.long) await Promise.race([was.over, new Promise((r) => setTimeout(r, 2500))]);
  if (session === was) { was.close('done'); was.rec?.abort(); }
}
