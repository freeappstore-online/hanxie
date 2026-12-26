// Data files that are too big to ship with the app. A file is kept on the
// device once it has been fetched, so added sentences work offline afterwards.
import type { CharacterJson } from '../generated/hanzi-writer';

export const SHARDS = 256;
export const CACHE = 'hanxie-data-v1';
const memory = new Map<string, Promise<unknown>>();

export async function fetchKept(path: string): Promise<Response> {
  const store = 'caches' in globalThis ? await caches.open(CACHE).catch(() => null) : null;
  const kept = await store?.match(path);
  if (kept) return kept;
  const res = await fetch(path);
  // A missing file can come back as the app's own page.
  if (!res.ok || res.headers.get('content-type')?.includes('text/html')) throw new Error(`Could not load ${path}`);
  await store?.put(path, res.clone()).catch(() => undefined);
  return res;
}

function once<T>(path: string, read: (res: Response) => Promise<T>): Promise<T> {
  let p = memory.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetchKept(path).then(read);
    memory.set(path, p);
    p.catch(() => memory.delete(path));
  }
  return p;
}

export type Strokes = CharacterJson;

let bundled: Promise<Record<string, Strokes>> | null = null;
function bundledStrokes() {
  bundled ??= import('../generated/strokes.json').then((m) => m.default as unknown as Record<string, Strokes>);
  bundled.catch(() => { bundled = null; });
  return bundled;
}

/** Stroke data for a character, or null when there is none for it. */
export async function loadStrokes(char: string): Promise<Strokes | null> {
  const own = (await bundledStrokes())[char];
  if (own) return own;
  const shard = await once(`/data/v1/strokes/${char.codePointAt(0)! % SHARDS}.json`, (r) => r.json() as Promise<Record<string, Strokes>>);
  return shard[char] ?? null;
}

export type Reading = [numbered: string, meaning: string];
export type Dict = Map<string, Reading[]>;

/** The dictionary entries that start with any of these characters. */
export async function loadDict(chars: Iterable<string>): Promise<Dict> {
  const shards = [...new Set([...chars].map((c) => c.codePointAt(0)! % SHARDS))];
  const texts = await Promise.all(shards.map((n) => once(`/data/v1/dict/${n}.txt`, (r) => r.text())));
  const dict: Dict = new Map();
  for (const text of texts) for (const line of text.split('\n')) {
    const [word, py, meaning] = line.split('\t');
    if (!meaning) continue;
    const list = dict.get(word);
    if (list) list.push([py, meaning]);
    else dict.set(word, [[py, meaning]]);
  }
  return dict;
}
