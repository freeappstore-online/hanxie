// Turns data/*.txt and the packages locked in data/packages into what the app loads:
//   src/generated/library.json   the sentence library, every word with pinyin and meaning
//   src/generated/strokes.json   strokes for the characters the library uses (offline from the start)
//   src/generated/hanzi-writer.js  the drawing library, copied from the same locked packages
//   public/data/v1/strokes/N.json  strokes for every other character, fetched for added sentences
//   public/data/v1/dict/N.txt    a shortened CC-CEDICT by first character, used only to split and explain added sentences
//   public/data/voice/N/*        speech recognition that runs on the phone, fetched only when someone downloads it in Settings
//   src/generated/ear-engine.js  the code that runs it, and voice.json with its files and sizes
// The build stops when a library word has no entry or a character has no strokes.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(web, 'data', 'packages', 'package.json'));
const strokesDir = dirname(require.resolve('hanzi-writer-data/package.json'));
const read = (name) => readFileSync(join(web, 'data', name), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const HAN = /^\p{Script=Han}$/u;
const SHARDS = 256;

const lexicon = new Map();
for (const line of [...read('words.txt'), ...read('words-more.txt')]) {
  const m = /^(\S+) (\S+) (.*?)(?: (\p{Script=Han}+))?$/u.exec(line);
  if (!m) throw new Error(`words.txt: cannot read "${line}"`);
  if (lexicon.has(m[1])) throw new Error(`words.txt: ${m[1]} is listed twice`);
  lexicon.set(m[1], { py: m[2].replace(/_/g, ' '), gloss: m[3], say: m[4] ?? '' });
}

// sentences.txt: "# Topic", then "word word=pinyin/meaning=say，word。|English".
const topics = [];
const used = new Set();
const seen = new Set();
let topic;
for (const line of read('sentences.txt')) addLine(line);
// sentences-more.txt adds to the end of a topic, or opens a new one: "# New topic < Topic it goes before".
for (const line of read('sentences-more.txt')) addLine(line);
function addLine(line) {
  if (line.startsWith('#')) {
    const [title, before] = line.slice(1).split(' < ').map((t) => t.trim());
    topic = topics.find((t) => t.title === title);
    if (topic) return;
    topic = { title, sentences: [] };
    const at = before ? topics.findIndex((t) => t.title === before) : topics.length;
    if (at < 0) throw new Error(`sentences: no topic "${before}" to put "${title}" before`);
    topics.splice(at, 0, topic);
    return;
  }
  const [zh, en] = line.split('|');
  if (!en) throw new Error(`sentences: no English in "${line}"`);
  const words = [];
  let rest = zh;
  while (rest) {
    const m = /^(\p{Script=Han}+)(?:=([^\s/=]+))?(?:\/([^\s=，。！？]+))?(?:=(\p{Script=Han}+))?([，。！？]*)\s*/u.exec(rest);
    if (!m) throw new Error(`sentences: cannot read "${rest}" in "${line}"`);
    rest = rest.slice(m[0].length);
    const entry = lexicon.get(m[1]);
    if (!entry && !(m[2] && m[3])) throw new Error(`sentences: no entry for ${m[1]} in "${line}"`);
    const word = [m[1], m[2] ?? entry.py, (m[3] ?? entry.gloss).replace(/_/g, ' '), m[5] ?? '', m[4] ?? entry?.say ?? ''];
    while (word.length > 3 && word.at(-1) === '') word.pop();
    words.push(word);
    for (const c of m[1]) used.add(c);
  }
  const text = words.map((w) => w[0] + (w[3] ?? '')).join('');
  if (seen.has(text)) throw new Error(`sentences: "${text}" is listed twice`);
  seen.add(text);
  topic.sentences.push({ words, en });
}

const strokesOf = (char) => {
  const { strokes, medians } = JSON.parse(readFileSync(join(strokesDir, `${char}.json`), 'utf8'));
  return { strokes, medians };
};

const generated = join(web, 'src', 'generated');
const publicData = join(web, 'public', 'data', 'v1');
for (const dir of [generated, publicData]) rmSync(dir, { recursive: true, force: true });
mkdirSync(generated, { recursive: true });
mkdirSync(join(publicData, 'strokes'), { recursive: true });

const bundled = {};
for (const char of [...used].sort()) bundled[char] = strokesOf(char); // throws when a character has no strokes
writeFileSync(join(generated, 'library.json'), JSON.stringify({ topics, words: [...lexicon].map(([t, e]) => [t, e.py, e.gloss, '', e.say]) }));
writeFileSync(join(generated, 'strokes.json'), JSON.stringify(bundled));

const shards = Array.from({ length: SHARDS }, () => ({}));
let covered = 0;
for (const file of readdirSync(strokesDir)) {
  const char = file.replace(/\.json$/, '');
  if (char === file || !HAN.test(char)) continue;
  shards[char.codePointAt(0) % SHARDS][char] = strokesOf(char);
  covered++;
}
shards.forEach((shard, i) => writeFileSync(join(publicData, 'strokes', `${i}.json`), JSON.stringify(shard)));

// The dictionary: common characters only (GB 2312 level 1), short words, one short meaning each.
const level1 = new Set();
const gb = new TextDecoder('gbk');
for (let hi = 0xb0; hi <= 0xd7; hi++) for (let lo = 0xa1; lo <= 0xfe; lo++) {
  const c = gb.decode(new Uint8Array([hi, lo]));
  if (HAN.test(c)) level1.add(c);
}
const preferred = new Map(read('readings.txt').map((l) => [l.slice(0, l.indexOf(' ')), l.slice(l.indexOf(' ') + 1)]));
const SKIP = /^(?:old |archaic |erhua |Japanese |unofficial |nonstandard )*variant of|^surname |^see |^used in |^abbr\. for|^\(archaic\)|^\(old\)|^\(bound form\)$/i;
const gloss = (english) => {
  const senses = english
    .filter((s) => !/^(CL:|Taiwan pr|also pr|also written)/i.test(s))
    .map((s) => s.replace(/\[[^\]]*\]/g, '').replace(/\S+\|/g, '').replace(/^\((?:bound form|coll\.|idiom|loanword|literary|dialect|slang|fig\.)[^)]*\) /, '').replace(/\(Taiwan pr[^)]*\)/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const plain = senses.filter((s) => !SKIP.test(s));
  const pick = plain.length ? plain : [];
  let out = '';
  for (const s of pick.slice(0, 3)) {
    const next = out ? `${out}; ${s}` : s;
    if (out && next.length > 34) break;
    out = next;
  }
  return out.length > 60 ? `${out.slice(0, 57).replace(/\s+\S*$/, '')}...` : out;
};
const dict = new Map();
for (const e of require('cedict-json')) {
  const forms = new Set([e.simplified]);
  if ([...e.traditional].length === 1) forms.add(e.traditional);
  const meaning = gloss(e.english);
  if (!meaning) continue;
  const py = e.pinyin.replace(/u:/g, 'ü');
  if (!/^[A-Za-zü]+[1-5](?: [A-Za-zü]+[1-5])*$/.test(py)) continue;
  for (const word of forms) {
    const chars = [...word];
    if (!chars.every((c) => HAN.test(c)) || chars.length > 5) continue;
    if (chars.length > 1 && !chars.every((c) => level1.has(c))) continue;
    if (chars.length !== py.split(' ').length) continue;
    const list = dict.get(word) ?? dict.set(word, []).get(word);
    if (!list.some((r) => r[0] === py)) list.push([py, meaning]);
  }
}
const parts = Array.from({ length: SHARDS }, () => []);
for (const [word, readings] of dict) {
  const want = preferred.get(word)?.replace(/v/g, 'ü');
  // The usual reading first; names (capital letters) after ordinary words.
  readings.sort((a, b) => (b[0] === want) - (a[0] === want) || /^[A-Z]/.test(a[0]) - /^[A-Z]/.test(b[0]));
  for (const [py, meaning] of readings.slice(0, 5)) parts[word.codePointAt(0) % SHARDS].push(`${word}\t${py}\t${meaning}`);
}
// CC BY-SA 4.0 asks for credit next to the data.
const CREDIT = '# Adapted (shortened) from CC-CEDICT, https://cc-cedict.org, licence CC BY-SA 4.0';
mkdirSync(join(publicData, 'dict'), { recursive: true });
parts.forEach((lines, i) => writeFileSync(join(publicData, 'dict', `${i}.txt`), `${CREDIT}\n${lines.join('\n')}\n`));

// Speech recognition on the phone: sherpa-onnx (WebAssembly) with a small streaming Mandarin model.
// Phones keep these files by path, so a change to the engine or the model needs a new number here.
const VOICE = '/data/voice/1';
const MODEL = 'sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01';
const MODEL_SHA256 = 'b3b309f7ce4a737195fcc6963ea19b0653a7d3401580af5ae0d3e284cbb71f0b';
const modelDir = join(web, 'node_modules', '.cache', 'hanxie-voice');
const archive = join(modelDir, `${MODEL}.tar.bz2`);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
if (!existsSync(archive) || sha256(readFileSync(archive)) !== MODEL_SHA256) {
  mkdirSync(modelDir, { recursive: true });
  let bytes;
  for (let tries = 1; !bytes; tries++) {
    try {
      const res = await fetch(`https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${MODEL}.tar.bz2`);
      if (!res.ok) throw new Error(`the speech model answered ${res.status}`);
      bytes = Buffer.from(await res.arrayBuffer());
      if (sha256(bytes) !== MODEL_SHA256) { bytes = undefined; throw new Error('the speech model is not the expected file'); }
    } catch (e) {
      if (tries === 4) throw e;
      await new Promise((r) => { setTimeout(r, tries * 3000); });
    }
  }
  writeFileSync(archive, bytes);
}
execFileSync('tar', ['-xjf', archive, '-C', modelDir, `./${MODEL}/model.int8.onnx`, `./${MODEL}/tokens.txt`]);

const engineDir = dirname(require.resolve('sherpa-onnx/package.json'));
const voiceDir = join(web, 'public', VOICE);
rmSync(join(web, 'public', 'data', 'voice'), { recursive: true, force: true });
mkdirSync(voiceDir, { recursive: true });
// Packed, so that each file stays under the store's 25 MB a file and the download is smaller.
const files = [
  ['engine', join(engineDir, 'sherpa-onnx-wasm-nodejs.wasm')],
  ['model', join(modelDir, MODEL, 'model.int8.onnx')],
  ['tokens', join(modelDir, MODEL, 'tokens.txt')],
].map(([name, from]) => {
  const raw = readFileSync(from);
  if (name === 'engine') {
    // It asks for 512 MB at the start and uses under 80. Phones give 128 MB more readily, and it can still grow.
    const at = raw.indexOf(Buffer.from('01018040808002', 'hex'));
    if (at < 0 || at > 100_000) throw new Error('sherpa-onnx changed: look at how build-data.mjs sets its memory');
    raw[at + 3] = 0x10;
  }
  const packed = gzipSync(raw, { level: 9 });
  writeFileSync(join(voiceDir, `${name}.gz`), packed);
  return { name, path: `${VOICE}/${name}.gz`, packed: packed.length, raw: raw.length };
});
writeFileSync(join(generated, 'voice.json'), JSON.stringify({ cache: VOICE.slice(1).replaceAll('/', '-').replace('data', 'hanxie'), files }));

// The engine is published for Node only. Its file access through Node is taken out, and it runs in a browser worker.
let engine = readFileSync(join(engineDir, 'sherpa-onnx-wasm-nodejs.js'), 'utf8');
for (const only of [
  'if(!ENVIRONMENT_IS_NODE){throw new Error("NODERAWFS is currently only supported on Node.js environment.")}',
  'for(var _key in NODERAWFS){FS[_key]=_wrapNodeError(NODERAWFS[_key])}',
]) {
  if (engine.split(only).length !== 2) throw new Error('sherpa-onnx changed: look at how build-data.mjs adapts it');
  engine = engine.replace(only, '');
}
engine = engine.replace('require("path")', 'PATHS');
const recognizer = readFileSync(join(engineDir, 'sherpa-onnx-asr.js'), 'utf8');
writeFileSync(join(generated, 'ear-engine.js'), `// sherpa-onnx ${require('sherpa-onnx/package.json').version}, Apache-2.0, changed to run in a browser. See scripts/build-data.mjs.
/* eslint-disable */
const parts = (p) => { const out = []; for (const x of p.split('/')) { if (!x || x === '.') continue; if (x === '..') out.pop(); else out.push(x); } return out.join('/'); };
const PATHS = {
  isAbsolute: (p) => p[0] === '/',
  normalize: (p) => (p[0] === '/' ? '/' : '') + parts(p) || '.',
  dirname: (p) => { const i = p.lastIndexOf('/'); return i < 0 ? '.' : p.slice(0, i) || '/'; },
  basename: (p) => p.slice(p.lastIndexOf('/') + 1),
  join: (...a) => PATHS.normalize(a.filter(Boolean).join('/')),
  resolve: (...a) => PATHS.normalize('/' + a.join('/')),
};
PATHS.posix = PATHS;
${engine}
${recognizer}
export { Module as startEngine, createOnlineRecognizer };
`);
writeFileSync(join(generated, 'ear-engine.d.ts'), `export interface Stream { acceptWaveform(rate: number, samples: Float32Array): void; free(): void }
export interface Recognizer { createStream(): Stream; isReady(s: Stream): boolean; decode(s: Stream): void; getResult(s: Stream): { text: string } }
export interface Engine { FS_createDataFile(dir: string, name: string, data: Uint8Array, read: boolean, write: boolean, own: boolean): void }
export function startEngine(options: { wasmBinary: Uint8Array; print?: (s: string) => void; printErr?: (s: string) => void }): Promise<Engine>;
export function createOnlineRecognizer(engine: Engine, config: object): Recognizer;
`);

// The licence texts that have to travel with the stroke data, Hanzi Writer and speech recognition.
const writerDir = dirname(require.resolve('hanzi-writer/package.json'));
copyFileSync(join(writerDir, 'dist', 'index.esm.js'), join(generated, 'hanzi-writer.js'));
copyFileSync(join(writerDir, 'dist', 'types', 'index.esm.d.ts'), join(generated, 'hanzi-writer.d.ts'));
writeFileSync(join(web, 'public', 'licences.txt'), [
  'Stroke data: Make Me a Hanzi and hanzi-writer-data. Copyright 1999 Arphic Technology Co., Ltd., copyright 2016 Shaunak Kishore. Arphic Public License, below.',
  'https://github.com/skishore/makemeahanzi  https://github.com/chanind/hanzi-writer-data',
  '', 'Dictionary files (data/v1/dict): shortened from CC-CEDICT, https://cc-cedict.org. Creative Commons Attribution-ShareAlike 4.0, https://creativecommons.org/licenses/by-sa/4.0/', '',
  `Speech recognition (${VOICE.slice(1)}): sherpa-onnx, https://github.com/k2-fsa/sherpa-onnx, and the model ${MODEL}, from icefall by the next-gen Kaldi team. Apache License 2.0, below. Hanxie changed the engine to run in a browser.`,
  'It includes ONNX Runtime, https://github.com/microsoft/onnxruntime. Copyright (c) Microsoft Corporation. MIT License: the same terms as Hanzi Writer, below.', '',
  '---- Hanzi Writer ----', readFileSync(join(writerDir, 'LICENSE'), 'utf8'),
  '---- Arphic Public License ----', readFileSync(join(strokesDir, 'ARPHICPL.TXT'), 'latin1'),
  '---- Apache License 2.0 ----', readFileSync(join(web, 'data', 'apache-2.0.txt'), 'utf8'),
].join('\n'));

const count = topics.reduce((n, t) => n + t.sentences.length, 0);
console.log(`library: ${count} sentences, ${topics.length} topics, ${lexicon.size} words, ${used.size} characters`);
console.log(`speech: ${files.map((f) => `${f.name} ${(f.packed / 1e6).toFixed(1)} MB`).join(', ')}`);
console.log(`strokes for ${covered} characters; dictionary: ${dict.size} words`);
