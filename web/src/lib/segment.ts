import type { Dict } from './data';
import { KNOWN, NO_MEANING, charMeaning, partsOf } from './library';
import { wordPinyin } from './pinyin';
import { type Word, isHan } from './types';

const LONGEST = 5;
export const MAX_SENTENCE = 60;

/** Splits pasted text into sentences at 。！？ and line ends. */
export function splitSentences(text: string): string[] {
  return (text.match(/[^。！？!?\n]+[。！？!?]*["”’」』）)]*/g) ?? []).map((s) => s.trim()).filter((s) => [...s].some(isHan));
}

/** Everyday words the dictionary only has without their 儿, or explains badly. */
const EXTRA: Record<string, [numbered: string, gloss: string]> = {
  一次: ['yi1 ci4', 'once; one time'],
  一点儿: ['yi1 dian3 r5', 'a little'],
  差点儿: ['cha4 dian3 r5', 'almost'],
  好玩儿: ['hao3 wan2 r5', 'fun'],
  一块儿: ['yi1 kuai4 r5', 'together'],
  小孩儿: ['xiao3 hai2 r5', 'child'],
  聊天儿: ['liao2 tian1 r5', 'to chat'],
  老头儿: ['lao3 tou2 r5', 'old man'],
  快点儿: ['kuai4 dian3 r5', 'hurry up; faster'],
  慢点儿: ['man4 dian3 r5', 'slow down; slower'],
};
const withR = (t: string) => t in EXTRA;

/** Pinyin and meaning for a word: the library's wording first, then the dictionary's. */
export function explain(t: string, dict: Dict): Word {
  const known = KNOWN.get(t);
  if (t === '一') return { t, py: 'yī', gloss: 'one', after: '' };
  if (known) return { ...known };
  const first = EXTRA[t] ?? dict.get(t)?.[0];
  const chars = partsOf(t, first?.[0], dict);
  // A character on its own is a word whose meaning is the character's.
  const own = first && [...t].length === 1 && charMeaning(t, first[0], dict);
  return { t, py: first ? wordPinyin(t, first[0]) : '', gloss: own && own !== NO_MEANING ? own : first?.[1] ?? '', after: '', ...(chars ? { chars } : {}) };
}

/** Brings words saved by an earlier version up to date: split right, with what each character means. */
export function withCharMeanings(words: Word[], dict: Dict): Word[] {
  return resplit(words, dict).map((w) => {
    if (w.chars) return w;
    const entries = dict.get(w.t) ?? [];
    const chars = partsOf(w.t, (entries.find(([n]) => wordPinyin(w.t, n) === w.py) ?? entries[0])?.[0], dict);
    return chars ? { ...w, chars } : w;
  });
}
export const lacksCharMeanings = (w: Word) => !w.chars && [...w.t].length > 1 && [...w.t].every(isHan);

/** Every reading the dictionary has, for the word editor. */
export function readingsOf(t: string, dict: Dict): Pick<Word, 'py' | 'gloss' | 'chars'>[] {
  const list = [explain(t, dict), ...(dict.get(t) ?? []).map(([n, gloss]) => ({ py: wordPinyin(t, n), gloss, chars: partsOf(t, n, dict) }))];
  return list.filter((r, i) => r.py && list.findIndex((o) => o.py === r.py) === i).map(({ py, gloss, chars }) => ({ py, gloss, chars }));
}

// After a number, a counting character stands by itself: 十一 / 个 / 人, not 十一 / 个人.
const NUMBER = /^(?:[零〇一二两三四五六七八九十百千万亿半几]+|第[一二三四五六七八九十百几]+|好?几|多少|\d[\d.,:]*)$/;
const NOT_NUMBERS = new Set(['万一', '千万', '十分', '一一', '百万', '万千']);
const COUNTS = new Set('个本家口位名条件张只双块杯瓶碗天年岁次遍门点分层座台辆棵头间套斤句段片份场首号种');
/** Words that do follow a number whole. */
const AFTER_NUMBER = new Set(['年级', '年代', '年前', '年后', '年来', '年间', '年多', '天前', '天后', '天来', '天内', '分钟', '分之', '点钟', '点半', '块钱', '口子', '口人', '号线', '号楼', '门课', '个半', '本书']);
const PEOPLE = new Set(['个人', '家人']);
/** Dictionary entries that mislead far more often than they help: 我去 is there as "what the…!", 几号 as "heroin". */
const APART = new Set((
  '我去 你我 我人 我等 他用 他国 几号 几近 不想 不会 不带 不比 不月 不和 不问 不加 不等 不在了 不行了 不用找 三次 三人行 三小 三不 三包 三七 三门 五七 五五 五加 五号 四大 四近 八老 八开 '
  + '两会 上水 上书 上都 上口 上好 上行 书会 书号 买好 人大 人行 人肉 人师 会水 会要 会车 会门 会师 住海边 你真行 做大 做小 做人家 做活 先有 先头 先师 再不 再四 再就是 '
  + '别看 别说 别有 别字 到了 到家 到得 加和 加国 包长 去国 去得 去重 号头 吃人 吃水 吃重 听会 听头 听来 和会 和歌 喝高 哪知道 在下面 坏了 坐关 坐药 多累 多用 多肉 多头 '
  + '大过 大都 大有 大要 大用 大能 大我 大月 大拐 大头 大号 大和 天和 天人 天车 天门 天问 太上 太学 太师 太过 太半 头大 头重 头风 好去 好走 好过 好不 好学 家去 家小 对上 对本 对过 对开 对家 '
  + '小号 小过 小我 小开 小三 小包 小头 小本 小的 就口 就要 就学 带过 带累 开先 往岁 很是 得看 得要 得票 得可以 快钱 怎么说呢 慢用 慢说 慢走 慢长 找头 晚近 明天见 有了 有加 有别 有水 本就 本我 本本 '
  + '来得 比来 母上 没了 没口 没药 没说的 活好 活口 点大 点见 点水 爱爱 爱问 狗带 用人 用字 看过 看头 看得过 真个 真书 祝好 等比 老到 老去 老小 老老 老黑 老等 老几 '
  + '自找 自要 自给 自比 行好 行头 要人 要件 要得 要看 要说 要闻 要钱 见说 见爱 见天 见长 读头 说上 走水 走字 走风 走你 走人 起大 车带 车把 过得 过人 过猫 过活 还口 还本 '
  + '把门 如一 国人 得很 一百一 这不 这就 那是 那个人 进学 远天 重听 重水 长多 长开 长肉 长号 门人 门到门 门对 闻人 闻见 问住 难行 雨人 风口 风头 高头 高就 高看 高见 黑人 黑水'
).split(' '));

/** What a word that starts here costs more, after the word before it. */
function awkward(before: string, word: string): number {
  if (before === '你好' && word.startsWith('一点')) return 3;
  if (before === '一下' && /^[雨雪班课车]/.test(word)) return 3;
  if ([...word].length < 2) return 0;
  if (PEOPLE.has(word) && /^[这那哪每某各]$/.test(before)) return 3;
  // 一 / 下雨 and 一个半 / 小时, not 一下 / 雨 and 一个 / 半小时.
  if (/个$/.test(before) && word === '半小时') return 3;
  if (before === '第' && word[0] === '一') return 3;
  if (!NUMBER.test(before) || NOT_NUMBERS.has(before)) return 0;
  if (COUNTS.has(word[0]) && !AFTER_NUMBER.has(word)) return 3;
  // 二十 / 一 / 号, not 二 / 十一 / 号.
  if (word[0] === '十' && /[一二两三四五六七八九几]$/.test(before)) return 3;
  // 四十 / 一 / 个 / 人, not 四十 / 一个人.
  return /[十百千万亿]$/.test(before) && word[0] === '一' && COUNTS.has(word[1]) ? 3 : 0;
}

/** Fewest words wins; between equal splits, words from the library win. `before` is the word ahead of the run. */
function splitWords(run: string[], dict: Dict, before = ''): string[] {
  // The cheapest way to reach each place, for every word that can end there: what fits next depends on that word.
  const ends: { word: string; cost: number; prev: number; from: number }[][] = [[{ word: before, cost: 0, prev: -1, from: 0 }]];
  for (let end = 1; end <= run.length; end++) {
    ends[end] = [];
    for (let from = Math.max(0, end - LONGEST); from < end; from++) {
      const word = run.slice(from, end).join('');
      const known = KNOWN.has(word);
      if (end - from > 1 && !known && (APART.has(word) || !(dict.has(word) || withR(word)))) continue;
      const cost = known ? 1 : end - from === 1 ? 1.3 : 1.1;
      let best = { word, cost: Infinity, prev: -1, from };
      ends[from].forEach((e, prev) => {
        const total = e.cost + cost + awkward(e.word, word);
        if (total < best.cost) best = { word, cost: total, prev, from };
      });
      ends[end].push(best);
    }
  }
  const words: string[] = [];
  let at = run.length;
  let pick = ends[at].reduce((a, b) => (b.cost < a.cost ? b : a));
  while (at > 0) {
    words.unshift(pick.word);
    at = pick.from;
    pick = ends[at][pick.prev];
  }
  return words;
}

/** Words added before the splitting was right: 十一 / 个人, or 11个人 left as one piece. Everything else stays as it was. */
const badPeople = (words: Word[], i: number, dict?: Dict) =>
  words[i].t === '个人' && i > 0 && !words[i - 1].after && NUMBER.test(words[i - 1].t) && !NOT_NUMBERS.has(words[i - 1].t)
  && (!dict || words[i].gloss === explain('个人', dict).gloss);
const badPiece = (w: Word) => !w.py && !w.gloss && [...w.t].some(isHan) && [...w.t].some((c) => !isHan(c));
export const needsResplit = (words: Word[]) => words.some((w, i) => badPeople(words, i) || badPiece(w));
export function resplit(words: Word[], dict: Dict): Word[] {
  return words.flatMap((w, i) => {
    if (!badPeople(words, i, dict) && !badPiece(w)) return [w];
    const parts = badPiece(w) ? analyse(w.t, dict) : [...w.t].map((c) => explain(c, dict));
    return parts.map((p, at) => (at === parts.length - 1 ? { ...p, after: w.after } : p));
  });
}

/** Turns typed or pasted Chinese into words, before 不 and 一 change tone. */
export function analyse(text: string, dict: Dict): Word[] {
  const words: Word[] = [];
  const pieces = text.replace(/\s+/g, ' ').trim().match(/\p{Script=Han}+|(?:(?!\p{Script=Han})[\p{L}\p{N}])+(?:['’.,:%-](?:(?!\p{Script=Han})[\p{L}\p{N}])+)*%?|[^\p{L}\p{N}]+/gu) ?? [];
  for (const piece of pieces) {
    if (isHan([...piece][0])) for (const t of splitWords([...piece], dict, words.at(-1)?.after ? '' : words.at(-1)?.t)) words.push(explain(t, dict));
    else if (/[\p{L}\p{N}]/u.test(piece)) words.push({ t: piece, py: '', gloss: '', after: '' });
    else {
      const mark = piece.replace(/\s+/g, '');
      if (words.length) words[words.length - 1].after += mark;
    }
  }
  return words;
}
