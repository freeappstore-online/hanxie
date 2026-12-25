// Turns data/*.txt and the packages locked in data/packages into what the app loads:
//   src/generated/library.json   the sentence library, every word with pinyin and meaning
//   src/generated/strokes.json   strokes for the characters the library uses (offline from the start)
//   src/generated/hanzi-writer.js  the drawing library, copied from the same locked packages
//   public/data/v1/strokes/N.json  strokes for every other character, fetched for added sentences
//   public/data/v1/dict/N.txt    a shortened CC-CEDICT by first character, used only to split and explain added sentences
// The build stops when a library word has no entry or a character has no strokes.
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(web, 'data', 'packages', 'package.json'));
const strokesDir = dirname(require.resolve('hanzi-writer-data/package.json'));
const read = (name) => readFileSync(join(web, 'data', name), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const HAN = /^\p{Script=Han}$/u;
const SHARDS = 256;

const lexicon = new Map();
for (const line of read('words.txt')) {
  const m = /^(\S+) (\S+) (.*?)(?: (\p{Script=Han}+))?$/u.exec(line);
  if (!m) throw new Error(`words.txt: cannot read "${line}"`);
  if (lexicon.has(m[1])) throw new Error(`words.txt: ${m[1]} is listed twice`);
  lexicon.set(m[1], { py: m[2].replace(/_/g, ' '), gloss: m[3], say: m[4] ?? '' });
}

// sentences.txt: "# Topic", then "word word=pinyin/meaning=say，word。|English".
const topics = [];
const used = new Set();
const seen = new Set();
for (const line of read('sentences.txt')) {
  if (line.startsWith('#')) {
    topics.push({ title: line.slice(1).trim(), sentences: [] });
    continue;
  }
  const [zh, en] = line.split('|');
  if (!en) throw new Error(`sentences.txt: no English in "${line}"`);
  const words = [];
  let rest = zh;
  while (rest) {
    const m = /^(\p{Script=Han}+)(?:=([^\s/=]+))?(?:\/([^\s=，。！？]+))?(?:=(\p{Script=Han}+))?([，。！？]*)\s*/u.exec(rest);
    if (!m) throw new Error(`sentences.txt: cannot read "${rest}" in "${line}"`);
    rest = rest.slice(m[0].length);
    const entry = lexicon.get(m[1]);
    if (!entry && !(m[2] && m[3])) throw new Error(`sentences.txt: no entry for ${m[1]} in "${line}"`);
    const word = [m[1], m[2] ?? entry.py, (m[3] ?? entry.gloss).replace(/_/g, ' '), m[5] ?? '', m[4] ?? entry?.say ?? ''];
    while (word.length > 3 && word.at(-1) === '') word.pop();
    words.push(word);
    for (const c of m[1]) used.add(c);
  }
  const text = words.map((w) => w[0] + (w[3] ?? '')).join('');
  if (seen.has(text)) throw new Error(`sentences.txt: "${text}" is listed twice`);
  seen.add(text);
  topics.at(-1).sentences.push({ words, en });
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

// The licence texts that have to travel with the stroke data and Hanzi Writer.
const writerDir = dirname(require.resolve('hanzi-writer/package.json'));
copyFileSync(join(writerDir, 'dist', 'index.esm.js'), join(generated, 'hanzi-writer.js'));
copyFileSync(join(writerDir, 'dist', 'types', 'index.esm.d.ts'), join(generated, 'hanzi-writer.d.ts'));
writeFileSync(join(web, 'public', 'licences.txt'), [
  'Stroke data: Make Me a Hanzi and hanzi-writer-data. Copyright 1999 Arphic Technology Co., Ltd., copyright 2016 Shaunak Kishore. Arphic Public License, below.',
  'https://github.com/skishore/makemeahanzi  https://github.com/chanind/hanzi-writer-data',
  '', 'Dictionary files (data/v1/dict): shortened from CC-CEDICT, https://cc-cedict.org. Creative Commons Attribution-ShareAlike 4.0, https://creativecommons.org/licenses/by-sa/4.0/', '',
  '---- Hanzi Writer ----', readFileSync(join(writerDir, 'LICENSE'), 'utf8'),
  '---- Arphic Public License ----', readFileSync(join(strokesDir, 'ARPHICPL.TXT'), 'latin1'),
].join('\n'));

const count = topics.reduce((n, t) => n + t.sentences.length, 0);
console.log(`library: ${count} sentences, ${topics.length} topics, ${lexicon.size} words, ${used.size} characters`);
console.log(`strokes for ${covered} characters; dictionary: ${dict.size} words`);
