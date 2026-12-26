// The files that recognize speech on the phone itself. They are fetched only
// when someone asks for them in Settings, and kept until they are removed.
import { useSyncExternalStore } from 'react';
import voice from '../generated/voice.json';

export const VOICE = voice;
export const VOICE_BYTES = voice.files.reduce((n, f) => n + f.packed, 0);
export const VOICE_MB = Math.round(VOICE_BYTES / 1e6);

export type VoiceState = { step: 'checking' | 'none' | 'loading' | 'ready' | 'stopped' | 'full' | 'unsupported'; done: number };
let state: VoiceState = { step: 'checking', done: 0 };
const listeners = new Set<() => void>();
function set(next: Partial<VoiceState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
export const useVoiceFiles = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);
export const voiceStep = () => state.step;

export const voiceSupported = () => typeof window !== 'undefined' && 'caches' in window && 'DecompressionStream' in window && 'AudioWorkletNode' in window
  && 'WebAssembly' in window && 'Worker' in window && !!navigator.mediaDevices?.getUserMedia;

/** Looks whether everything is on the phone, and clears what an earlier version left. */
export async function checkVoice() {
  if (!voiceSupported()) return set({ step: 'unsupported' });
  try {
    for (const name of await caches.keys()) if (/^hanxie-voice-/.test(name) && name !== VOICE.cache) await caches.delete(name);
    const store = await caches.open(VOICE.cache);
    const kept = await Promise.all(VOICE.files.map((f) => store.match(f.path)));
    if (state.step === 'checking') set({ step: kept.every(Boolean) ? 'ready' : 'none' });
  } catch { set({ step: 'unsupported' }); }
}

let stop: AbortController | null = null;
export async function downloadVoice() {
  if (stop) return;
  const mine = stop = new AbortController();
  set({ step: 'loading', done: 0 });
  let bytes = 0;
  try {
    void navigator.storage?.persist?.().catch(() => undefined);
    const store = await caches.open(VOICE.cache);
    for (const f of VOICE.files) {
      const before = bytes;
      if (!(await store.match(f.path))) {
        const res = await fetch(f.path, { signal: mine.signal });
        // A missing file can come back as the app's own page.
        if (!res.ok || !res.body || res.headers.get('content-type')?.includes('text/html')) throw new Error(`Could not load ${f.path}`);
        const parts: Uint8Array[] = [];
        let size = 0;
        const reader = res.body.getReader();
        for (let r = await reader.read(); !r.done; r = await reader.read()) {
          parts.push(r.value);
          size += r.value.length;
          const done = Math.floor(((before + Math.min(size, f.packed)) / VOICE_BYTES) * 100);
          if (done !== state.done) set({ done });
        }
        // A server may unpack it on the way.
        if (size !== f.packed && size !== f.raw) throw new Error(`${f.path} came in part`);
        await store.put(f.path, new Response(new Blob(parts as BlobPart[])));
      }
      bytes = before + f.packed;
      set({ done: Math.floor((bytes / VOICE_BYTES) * 100) });
    }
    // Looked at again: a full phone can drop files without an error.
    const kept = await Promise.all(VOICE.files.map((f) => store.match(f.path)));
    set({ step: kept.every(Boolean) ? 'ready' : 'full' });
  } catch (e) {
    if (mine.signal.aborted) set({ step: 'none', done: 0 });
    else set({ step: (e as Error)?.name === 'QuotaExceededError' ? 'full' : 'stopped' });
  } finally {
    if (stop === mine) stop = null;
  }
}

export const cancelVoice = () => stop?.abort();

export async function removeVoice() {
  await caches.delete(VOICE.cache).catch(() => false);
  set({ step: 'none', done: 0 });
}
