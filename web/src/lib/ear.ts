// Listening with the recognizer that was downloaded to the phone. No sound leaves it.
import type { FromEar, ToEar } from './ear.worker';
import { meter } from './level';
import { voiceStep } from './voice';

let worker: Worker | null = null;
let ready = false;
let broken = false;
let idle = 0;
let count = 0;
let onMessage: ((m: FromEar) => void) | null = null;

/** Whether speech can be recognized on the phone itself. */
export const hasEar = () => voiceStep() === 'ready' && !broken;

export function closeEar() {
  clearTimeout(idle);
  worker?.terminate();
  worker = null;
  ready = false;
}

/** It takes a lot of memory, so it goes when it isn't used for a while. */
function keepAwhile() {
  clearTimeout(idle);
  idle = window.setTimeout(() => { if (onMessage) keepAwhile(); else closeEar(); }, 120_000);
}

/** Starts the recognizer, which takes a phone a few seconds, ahead of the first sentence. */
export function warmEar() {
  if (!hasEar()) return;
  keepAwhile();
  if (worker) return;
  worker = new Worker(new URL('./ear.worker.ts', import.meta.url));
  const fail = (why: string) => {
    broken = true;
    closeEar();
    onMessage?.({ type: 'failed', why });
  };
  worker.onmessage = ({ data }: MessageEvent<FromEar>) => {
    if (data.type === 'failed') return fail(data.why);
    if (data.type === 'ready') ready = true;
    onMessage?.(data);
  };
  worker.onerror = (e) => fail(e.message);
  send({ type: 'load' });
}
const send = (m: ToEar, move: Transferable[] = []) => worker?.postMessage(m, move);

/** After a new download it may work again. */
export const mendEar = () => { broken = false; };

export interface EarEvents {
  /** Go on after a pause, until it is told to end. */
  long: boolean;
  /** The microphone is open. */
  onOpen: () => void;
  /** The recognizer has started, and hears what was said meanwhile. */
  onReady: () => void;
  onWords: (text: string) => void;
  /** The sentence is over. */
  onDone: () => void;
  onFail: (why: 'denied' | 'busy' | 'engine') => void;
}
export interface Ear {
  /** The loudest sound so far, from 0 to 1. */
  peak: () => number;
  /** How loud it is right now, from 0 to 1. */
  level: () => number;
  /** Takes the last words and ends. */
  finish: () => void;
  /** Ends at once. */
  drop: () => void;
}

/** Opens the microphone and listens for one sentence. */
export function openEar({ long, onOpen, onReady, onWords, onDone, onFail }: EarEvents): Ear {
  const id = ++count;
  let over = false;
  let loudest = 0;
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let level = () => 0;
  /** Gives the microphone back, so the phone plays sound normally again. */
  const mute = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    void audio?.close().catch(() => undefined);
    audio = null;
    level = () => 0;
  };
  const end = () => {
    if (over) return false;
    over = true;
    mute();
    if (onMessage === hear) onMessage = null;
    return true;
  };
  const hear = (m: FromEar) => {
    if (m.type === 'ready') onReady();
    else if (m.type === 'failed') { if (end()) onFail('engine'); }
    else if (m.id !== id) return;
    else if (m.type === 'words') onWords(m.text);
    else if (end()) onDone();
  };
  onMessage = hear;
  warmEar();
  send({ type: 'start', id, long });

  const open = async () => {
    const got = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    stream = got;
    if (over) return mute();
    // Made after the microphone opened: an iPhone then uses its sample rate, and lets the page start it.
    const ctx = audio = new AudioContext();
    await ctx.audioWorklet.addModule('/ear-tap.js');
    if (over) return mute();
    const tap = new AudioWorkletNode(ctx, 'ear-tap');
    tap.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      if (over) return;
      for (const v of data) if (v > loudest) loudest = v;
      send({ type: 'sound', id, rate: ctx.sampleRate, sound: data }, [data.buffer]);
    };
    const silent = ctx.createGain();
    silent.gain.value = 0;
    const measure = meter(ctx);
    level = measure.level;
    ctx.createMediaStreamSource(got).connect(measure.node).connect(tap).connect(silent).connect(ctx.destination);
    if (ctx.state !== 'running') void ctx.resume();
    onOpen();
    if (ready) onReady();
  };
  open().catch((e: unknown) => {
    const { name } = e as Error;
    if (end()) { send({ type: 'drop' }); onFail(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'busy'); }
  });

  return {
    peak: () => loudest,
    level: () => level(),
    finish: () => { mute(); send({ type: 'finish', id }); },
    drop: () => { if (end()) send({ type: 'drop' }); },
  };
}

// A page in the background gives the memory back.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden && !onMessage) closeEar(); });
