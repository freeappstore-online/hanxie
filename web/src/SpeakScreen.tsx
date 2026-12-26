import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSetting } from '@freeappstore/sdk/ui';
import { Button, RoundButton } from './Button';
import { SentenceStrip } from './SentenceStrip';
import { Icon } from './icons';
import { warmEar } from './lib/ear';
import { finishSaying, findSentence, getStore, history, openToSay, pickNext, skipSaying, suggestAgain, update } from './lib/progress';
import { type Sentence, stepsOf } from './lib/types';
import { useVoiceFiles } from './lib/voice';
import { HeardLine, useRepaired, useSaying, useVoice } from './saying';

function currentSentence(): Sentence | null {
  const s = getStore();
  const kept = s.say.current && findSentence(s.say.current, s);
  if (kept) return kept;
  const next = pickNext(s, null, 'say');
  if (next) update((x) => openToSay(x, next.id));
  return next;
}

/** Saying sentences, with nothing to write. The sentence has the whole page; what was heard stands under its characters. */
export function SpeakScreen({ onHistory, onAdd }: { onHistory: () => void; onAdd: () => void }) {
  const [turn, setTurn] = useState(() => ({ n: 0, sentence: currentSentence() }));
  const { sentence } = turn;
  // The downloaded recognizer takes a few seconds to start, so it starts before the first tap.
  const { step } = useVoiceFiles();
  useEffect(() => { if (step === 'ready') warmEar(); }, [step]);
  const goOn = () => {
    const next = pickNext(getStore(), sentence?.id ?? null, 'say');
    if (next) update((s) => openToSay(s, next.id));
    setTurn((t) => ({ n: t.n + 1, sentence: next }));
  };
  return (
    <>
      <h1 className="sr-only">Say a sentence</h1>
      {sentence ? (
        <Practice key={turn.n} sentence={sentence} onNext={goOn} />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center [justify-content:safe_center] gap-3 overflow-y-auto p-4 text-center">
          <p className="m-0 text-xl font-bold" role="status">You have said every sentence!</p>
          <p className="m-0 max-w-sm text-base text-muted">Tap Suggest again on the ones you want back, or add new ones of your own.</p>
          <Button look="main" className="min-w-52" onClick={onHistory}><Icon name="history" size={18} />Open History</Button>
          <Button className="min-w-52" onClick={onAdd}><Icon name="plus" size={18} />Add sentences</Button>
          <Button className="min-w-52" onClick={() => { update((s) => suggestAgain(s, history(s, 'say').map((x) => x.id).reverse(), true, Date.now(), ['say'])); goOn(); }}>Suggest them all again</Button>
        </div>
      )}
    </>
  );
}

function Practice({ sentence: opened, onNext }: { sentence: Sentence; onNext: () => void }) {
  const sentence = useRepaired(opened);
  const [finished, setFinished] = useState(false);
  const [pinyin] = useSetting<string>('pinyin');
  const [meaning] = useSetting<string>('meaning');
  const [charMeaning] = useSetting<boolean>('charMeaning');
  const [sayStart] = useSetting<boolean>('sayStart');
  const [speakBy] = useSetting<string>('speakBy');
  const byWord = speakBy === 'word';
  const [autoNext] = useSetting<boolean>('autoNext');
  const { hearWord, speaking } = useVoice(sentence, sayStart);
  const passed = useRef(false);
  const saying = useSaying(sentence, {
    byWord,
    onSkipped: () => update((s) => skipSaying(s, opened.id)),
    instead: 'You can still write sentences on the Write page.',
    onRight: () => {
      if (passed.current) return;
      passed.current = true;
      update((s) => finishSaying(s, opened.id));
    },
    onSettled: () => (autoNext ? onNext() : setFinished(true)),
  });
  const { mic, heard, problem, slow, saidRight } = saying;
  const said = saidRight || finished;

  const area = useFit(sentence);
  // What stands under the characters says how it went; words are only needed when something keeps it from working.
  const waiting = !!slow && !heard && !problem;

  return (
    <div data-speak className="absolute inset-0 flex touch-pinch-zoom flex-col gap-2 px-1 pt-1 pb-3 sm:px-3 short:flex-row-reverse short:gap-3 short:px-3 short:pb-2">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        <div ref={area} className="flex min-h-0 flex-1 flex-col justify-center gap-2">
          <SentenceStrip sentence={sentence} steps={stepsOf(sentence)} written={0} filled={NONE} reading={{ said, under: heard?.under ?? {}, ended: !byWord && mic === 'off' && !said && !!heard && !problem, word: byWord && !said ? saying.word : undefined }} showPinyin={pinyin !== 'after'} showMeaning={meaning !== 'after'} showHanzi showChars={charMeaning} onHear={hearWord} speaking={speaking} />
          {sentence.en && <p data-en className="t-en m-0 max-h-[24vh] shrink-0 touch-pan-y overflow-y-auto overscroll-contain text-center text-balance text-[calc(1rem*var(--en-size))] leading-snug">{meaning !== 'after' || said ? sentence.en : '?'}</p>}
        </div>
        {/* A hint while listening lies over the translation, so the characters don't move. */}
        <div className={problem ? 'max-h-[45%] shrink-0 overflow-y-auto overscroll-contain rounded-md bg-danger-soft px-3 py-2 text-center' : waiting ? 'absolute inset-x-0 bottom-0 rounded-md border border-line-strong bg-panel px-3 py-2 text-center' : 'sr-only'}>
          <HeardLine saying={saying} className="text-base" />
        </div>
      </div>
      <div role="toolbar" aria-label="Sentence" className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 short:flex short:flex-col-reverse short:justify-center">
        {finished
          ? <Button look="main" className="col-span-3 min-h-[56px] min-w-52 justify-self-center short:min-w-0" onClick={onNext}>Next sentence</Button>
          : (
            <>
              <span className="justify-self-end">{byWord && mic !== 'off' && !said
                ? <RoundButton icon="skip" name="Skip this word" onClick={saying.skipWord} />
                : <RoundButton icon="skip" name="Skip this sentence" onClick={() => { if (!passed.current) update((s) => skipSaying(s, opened.id)); onNext(); }} />}</span>
              {said
                ? <RoundButton large icon="check" name="That’s right" onClick={() => {}} />
                : <RoundButton large icon={mic === 'off' ? 'mic' : 'stop'} name={mic === 'off' ? 'Say the sentence to pass it' : 'Stop listening'} on={mic !== 'off'} onClick={saying.toggle} />}
            </>
          )}
      </div>
    </div>
  );
}

/** Makes the sentence as large as the page allows, the characters most of all. */
function useFit(sentence: Sentence) {
  const area = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = area.current;
    const strip = el?.querySelector<HTMLElement>('[data-strip]');
    if (!el || !strip) return;
    const root = document.documentElement;
    const grow = (g: number) => {
      const own = getComputedStyle(root);
      const more = Math.max(0, g - 1);
      const less = Math.min(1, g);
      for (const [name, k] of [['--zh-size', g], ['--py-size', less * (1 + more * 0.45)], ['--gl-size', less * (1 + more * 0.35)], ['--en-size', less * (1 + more * 0.25)]] as const) {
        el.style.setProperty(name, String((parseFloat(own.getPropertyValue(name)) || 1) * k));
      }
    };
    const fits = () => {
      if (strip.scrollHeight > strip.clientHeight || strip.scrollWidth > strip.clientWidth) return false;
      // The characters of one word stay side by side.
      return [...strip.querySelectorAll('button')].every((word) => new Set([...word.querySelectorAll<HTMLElement>('[data-now]')].map((c) => c.offsetTop)).size <= 1);
    };
    const fit = () => {
      let low = SMALLEST;
      let high = LARGEST;
      grow(high);
      if (fits()) return;
      for (let i = 0; i < 7; i++) {
        const mid = (low + high) / 2;
        grow(mid);
        if (fits()) low = mid;
        else high = mid;
      }
      grow(low);
    };
    fit();
    const size = new ResizeObserver(fit);
    size.observe(el);
    // Sizes and fonts from Settings are put on the page's root.
    const style = new MutationObserver(fit);
    style.observe(root, { attributes: true, attributeFilter: ['style', 'data-text'] });
    let open = true;
    void document.fonts?.ready.then(() => { if (open) fit(); });
    return () => { open = false; size.disconnect(); style.disconnect(); };
  }, [sentence]);
  return area;
}
const SMALLEST = 0.6;
const LARGEST = 5;

const NONE = new Set<number>();
