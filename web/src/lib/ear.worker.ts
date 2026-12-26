// Recognizes Mandarin on the phone itself, away from the screen's own work.
// One sentence at a time: the sound comes in small pieces, and the words so far go back.
import { type Recognizer, type Stream, createOnlineRecognizer, startEngine } from '../generated/ear-engine';
import VOICE from '../generated/voice.json';

export type ToEar = { type: 'load' } | { type: 'start'; id: number; long: boolean } | { type: 'sound'; id: number; rate: number; sound: Float32Array } | { type: 'finish'; id: number } | { type: 'drop' };
export type FromEar = { type: 'ready' } | { type: 'failed'; why: string } | { type: 'words'; id: number; text: string } | { type: 'end'; id: number };

const post = (m: FromEar) => (self as unknown as Worker).postMessage(m);

/** The sentence is over when nothing new was said for this long, in seconds. */
const QUIET = 1.6;
/** The last word comes out only after some silence, in seconds. */
const TAIL = 1.3;

let recognizer: Recognizer | null = null;
let now: { id: number; long: boolean; stream: Stream; rate: number; text: string; heard: number; changed: number } | null = null;

async function read(name: string) {
  const file = VOICE.files.find((f) => f.name === name)!;
  const res = await (await caches.open(VOICE.cache)).match(file.path);
  if (!res) throw new Error(`${name} is not on this phone`);
  let bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if (bytes.length !== file.raw) throw new Error(`${name} is damaged`);
  return bytes;
}

async function load() {
  const engine = await startEngine({ wasmBinary: await read('engine'), print() {}, printErr() {} });
  engine.FS_createDataFile('/', 'model.onnx', await read('model'), true, false, true);
  engine.FS_createDataFile('/', 'tokens.txt', await read('tokens'), true, false, true);
  recognizer = createOnlineRecognizer(engine, {
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: { zipformer2Ctc: { model: '/model.onnx' }, tokens: '/tokens.txt', numThreads: 1, provider: 'cpu', debug: 0 },
    decodingMethod: 'greedy_search', maxActivePaths: 4, enableEndpoint: 0,
  });
}

function hear(sound: Float32Array, rate: number) {
  if (!now || !recognizer) return;
  if (!now.rate) {
    // A moment of silence first, or a word said at once is missed. The engine ends when the rate changes, so it comes at the microphone's own.
    now.rate = rate;
    now.stream.acceptWaveform(rate, new Float32Array(rate / 2));
  }
  now.heard += sound.length / rate;
  now.stream.acceptWaveform(rate, sound);
  while (recognizer.isReady(now.stream)) recognizer.decode(now.stream);
  const text = recognizer.getResult(now.stream).text.trim();
  if (text === now.text) return;
  now.text = text;
  now.changed = now.heard;
  post({ type: 'words', id: now.id, text });
}

function drop() {
  now?.stream.free();
  now = null;
}

function finish() {
  if (!now) return;
  if (now.rate) hear(new Float32Array(Math.round(now.rate * TAIL)), now.rate);
  const { id } = now;
  drop();
  post({ type: 'end', id });
}

function take(m: ToEar) {
  if (m.type === 'start') {
    drop();
    now = { id: m.id, long: m.long, stream: recognizer!.createStream(), rate: 0, text: '', heard: 0, changed: 0 };
  } else if (m.type === 'sound' && now?.id === m.id) {
    hear(m.sound, m.rate);
    if (!now.long && now.text && now.heard - now.changed > QUIET) finish();
  } else if (m.type === 'finish' && now?.id === m.id) finish();
  else if (m.type === 'drop') drop();
}

// What is said while the engine still starts waits for it.
let waiting: ToEar[] | null = [];
const failed = (e: unknown) => post({ type: 'failed', why: String((e as Error)?.message ?? e) });
self.onmessage = ({ data }: MessageEvent<ToEar>) => {
  if (data.type === 'load') {
    load().then(() => {
      post({ type: 'ready' });
      const all = waiting ?? [];
      waiting = null;
      all.forEach(take);
    }).catch(failed);
  } else if (waiting) waiting.push(data);
  else try { take(data); } catch (e) { failed(e); }
};
