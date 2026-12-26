// Gets everything the app may need onto the device, so it works with no
// connection: the service worker keeps the app itself, and this keeps the
// strokes and dictionary for words that people add, and the store's fonts.
import { useSyncExternalStore } from 'react';
import { CACHE, SHARDS, fetchKept } from './data';

export const OFFLINE_FILES = Array.from({ length: SHARDS }, (_, n) => [`/data/v1/dict/${n}.txt`, `/data/v1/strokes/${n}.json`]).flat();
/** What the files weigh on the way to the phone. */
export const OFFLINE_MB = 15;

export type OfflineState = { step: 'checking' | 'loading' | 'waiting' | 'ready' | 'full' | 'unavailable'; done: number };
let state: OfflineState = { step: 'checking', done: 0 };
const listeners = new Set<() => void>();
function set(next: Partial<OfflineState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
export const useOffline = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);

/** The files that aren't on the device yet. */
export function missingFiles(kept: Iterable<string>, all = OFFLINE_FILES) {
  const have = new Set([...kept].map((url) => new URL(url, 'https://x').pathname));
  return all.filter((path) => !have.has(path));
}

const keptFiles = async () => (await (await caches.open(CACHE)).keys()).map((r) => r.url);

/** The app's fonts load before its service worker does on a first visit, so they are asked for once more through it. */
async function keepFonts() {
  const urls = new Set(performance.getEntriesByType('resource').map((r) => r.name).filter((u) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)));
  document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet][href^="https://fonts.googleapis.com/"]').forEach((l) => urls.add(l.href));
  await Promise.all([...urls].map((u) => fetch(u, { mode: u.includes('gstatic') ? 'cors' : 'no-cors', credentials: 'omit' }).catch(() => undefined)));
}

/** True once the service worker has kept the app itself and answers for this page. */
async function appKept() {
  if (!navigator.serviceWorker) return false;
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    await new Promise<void>((done) => {
      navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true });
      setTimeout(done, 5000);
    });
  }
  return true;
}

let running = false;
export async function getReady() {
  if (running) return;
  running = true;
  try {
    let missing = missingFiles(await keptFiles());
    const total = OFFLINE_FILES.length;
    set({ step: missing.length ? 'loading' : state.step, done: total - missing.length });
    if (missing.length && !navigator.onLine) return set({ step: 'waiting' });
    let failed = false;
    const next = async () => {
      for (let path = missing.pop(); path && !failed; path = missing.pop()) {
        try {
          await fetchKept(path);
          set({ done: state.done + 1 });
        } catch { failed = true; }
      }
    };
    await Promise.all([next(), next(), next(), next()]);
    if (failed) return set({ step: 'waiting' });
    // Counted again from what is really there: a full phone drops files without an error.
    missing = missingFiles(await keptFiles());
    if (missing.length) return set({ step: 'full', done: total - missing.length });
    if (!(await appKept())) return set({ step: 'unavailable' });
    await keepFonts();
    set({ step: 'ready', done: total });
  } catch {
    set({ step: 'waiting' });
  } finally {
    running = false;
  }
}

/** Starts once the first screen has settled, and goes on whenever the phone is back online. */
export function keepForOffline() {
  if (!('caches' in window) || !import.meta.env.PROD) return set({ step: 'unavailable' });
  const go = () => { if (state.step !== 'ready' && state.step !== 'full') void getReady(); };
  // Asks the browser not to clear the app's data when the phone runs low on space.
  void navigator.storage?.persist?.().catch(() => undefined);
  setTimeout(go, 4000);
  window.addEventListener('online', go);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); });
}
