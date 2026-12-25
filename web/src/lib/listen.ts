// The browser's own speech recognition (Web Speech API), for Mandarin.
import { speak, stopSpeaking } from './speech';

interface Alternative { transcript: string }
interface ResultEvent { results: ArrayLike<ArrayLike<Alternative> & { isFinal: boolean }> }
interface Recognizer {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onstart: (() => void) | null; onspeechstart: (() => void) | null; onend: (() => void) | null;
  onresult: ((e: ResultEvent) => void) | null; onerror: ((e: { error: string }) => void) | null;
}
type Browser = { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };

const ctor = () => (window as unknown as Browser).SpeechRecognition ?? (window as unknown as Browser).webkitSpeechRecognition;
export const canListen = () => typeof window !== 'undefined' && !!ctor();

/** An iPhone or iPad, where every browser listens through Safari. */
const apple = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export type ListenEnd = 'done' | 'silent' | 'denied' | 'off' | 'network' | 'language' | 'failed';
const ENDS: Record<string, ListenEnd> = {
  'no-speech': 'silent', aborted: 'silent', 'not-allowed': 'denied', 'service-not-allowed': 'off', 'audio-capture': 'denied', network: 'network', 'language-not-supported': 'language',
};

interface Session { rec: Recognizer | null; over: Promise<void>; close: (why: ListenEnd) => void }
let session: Session | null = null;
let sessions = 0;
export const isListening = () => !!session;

export interface Listener {
  /** The microphone is open. */
  onReady: () => void;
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

/** Listens for one sentence. Call it from a tap. */
export async function listen({ onReady, onHeard, onEnd }: Listener): Promise<void> {
  stopListening(true);
  const Recognition = ctor();
  if (!Recognition) return onEnd('failed');
  let timer = 0;
  let heard = false;
  let problem: ListenEnd | null = null;
  let resolve = () => {};
  const me: Session = {
    rec: null,
    over: new Promise<void>((r) => { resolve = r; }),
    close: (why) => {
      if (session !== me) return;
      session = null;
      clearTimeout(timer);
      onEnd(why);
      resolve();
    },
  };
  session = me;
  // Newer iPhones can stop hearing after the first time, unless the page has just spoken
  // (WebKit bug 321436). So from the second time on, the voice says "go ahead" first.
  if (apple() && sessions > 0) {
    // Without a voice for it, listening starts all the same.
    await Promise.race([speak('请说', { rate: 1 }), new Promise((r) => setTimeout(r, 1800))]);
    stopSpeaking();
    if (session !== me) return;
  } else stopSpeaking();
  sessions += 1;

  const rec = new Recognition();
  me.rec = rec;
  rec.lang = 'zh-CN';
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 5;
  // Some phones open the microphone and then never answer.
  const wait = (ms: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => { me.close(heard ? 'done' : 'silent'); rec.abort(); }, ms);
  };
  rec.onstart = () => { if (session === me) { wait(12_000); onReady(); } };
  rec.onspeechstart = () => { if (session === me) wait(20_000); };
  rec.onresult = (e) => {
    if (session !== me) return;
    const versions = versionsOf(e.results);
    if (!versions.length) return;
    heard = true;
    wait(8000);
    onHeard(versions);
  };
  rec.onerror = (e) => { problem = ENDS[e.error] ?? 'failed'; };
  rec.onend = () => me.close(heard ? 'done' : problem ?? 'silent');
  // The first time, this also covers the question about the microphone.
  wait(60_000);
  try {
    rec.start();
  } catch {
    me.close('failed');
  }
}

/** Stops now. With `drop`, nothing more is reported. */
export function stopListening(drop = false) {
  const was = session;
  if (!was) return;
  if (drop) {
    session = null;
    was.rec?.abort();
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
  if (apple()) await Promise.race([was.over, new Promise((r) => setTimeout(r, 2500))]);
  if (session === was) { was.close('done'); was.rec?.abort(); }
}
