import { useSyncExternalStore } from 'react';

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
let voices: SpeechSynthesisVoice[] = [];
const listeners = new Set<() => void>();

const isMandarin = (v: SpeechSynthesisVoice) => /^(cmn|zh)(-|_|$)/i.test(v.lang) && !/(^|[-_])(HK|MO|yue)/i.test(v.lang) && !/cantonese|粤/i.test(v.name);
const rank = (v: SpeechSynthesisVoice) => (v.localService ? 0 : 2) + (/CN|Hans/i.test(v.lang) ? 0 : 1);

function readVoices() {
  const next = (synth?.getVoices() ?? []).filter(isMandarin).sort((a, b) => rank(a) - rank(b));
  if (next.map((v) => v.voiceURI).join() === voices.map((v) => v.voiceURI).join()) return;
  voices = next;
  listeners.forEach((l) => l());
}
if (synth) {
  readVoices();
  synth.addEventListener?.('voiceschanged', readVoices);
}

/** The phone's Mandarin voices, best first. Empty until the browser has listed them. */
export const useVoices = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => voices, () => voices);

// iPhone lets a page speak only after it has spoken once inside a tap.
let unlocked = false;
export function unlockOnFirstTap() {
  if (!synth) return;
  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    for (const e of EVENTS) document.removeEventListener(e, unlock, true);
    if (synth.speaking || synth.pending) return;
    const quiet = new SpeechSynthesisUtterance(' ');
    quiet.volume = 0;
    synth.speak(quiet);
  };
  const EVENTS = ['touchend', 'pointerup', 'click'] as const;
  for (const e of EVENTS) document.addEventListener(e, unlock, true);
}

export type SpeakResult = 'done' | 'stopped' | 'failed';
// Some browsers drop an utterance (and its events) when nothing refers to it.
let active: { utterance: SpeechSynthesisUtterance; finish: (r: SpeakResult) => void } | null = null;

export function stopSpeaking() {
  const was = active;
  active = null;
  was?.finish('stopped');
  if (synth && (synth.speaking || synth.pending)) synth.cancel();
}

export function speak(text: string, { rate = 0.85, voice = '', volume = 1 }: { rate?: number; voice?: string; volume?: number } = {}): Promise<SpeakResult> {
  if (!synth) return Promise.resolve('failed');
  readVoices();
  const busy = synth.speaking || synth.pending;
  stopSpeaking();
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    const chosen = voices.find((v) => v.voiceURI === voice) ?? voices[0];
    if (chosen) utterance.voice = chosen;
    utterance.lang = chosen?.lang.replace('_', '-') ?? 'zh-CN';
    utterance.rate = rate;
    utterance.volume = volume;
    let timer = 0;
    const me = {
      utterance,
      finish: (r: SpeakResult) => {
        clearTimeout(timer);
        if (active === me) active = null;
        resolve(r);
      },
    };
    active = me;
    // A voice that never starts or never reports its end must not hold up the app.
    timer = window.setTimeout(() => me.finish('failed'), 4000);
    utterance.onstart = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => me.finish('done'), 3000 + (text.length * 700) / rate);
    };
    utterance.onend = () => me.finish('done');
    utterance.onerror = (e) => me.finish(e.error === 'canceled' || e.error === 'interrupted' ? 'stopped' : 'failed');
    const start = () => {
      if (active !== me) return;
      synth.resume();
      synth.speak(utterance);
    };
    // Chrome drops speech queued straight after a cancel; otherwise speak inside the tap.
    if (busy) setTimeout(start, 60);
    else start();
  });
}
