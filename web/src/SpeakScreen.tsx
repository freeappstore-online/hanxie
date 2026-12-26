import { useEffect, useRef, useState } from 'react';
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

/** Saying sentences, with nothing to write. The sentence looks and sits as it does on Write; the microphone takes the board's place. */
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
  const [autoNext] = useSetting<boolean>('autoNext');
  const { hearWord, speaking } = useVoice(sentence, sayStart);
  const passed = useRef(false);
  const saying = useSaying(sentence, {
    instead: 'You can still write sentences on the Write page.',
    onRight: () => {
      if (passed.current) return;
      passed.current = true;
      update((s) => finishSaying(s, opened.id));
    },
    onSettled: () => (autoNext ? onNext() : setFinished(true)),
  });
  const { mic, heard, problem, saidRight } = saying;
  const said = saidRight || finished;

  return (
    <div data-speak className="absolute inset-0 flex touch-pinch-zoom flex-col gap-2 pt-1 pb-3 sm:px-3 short:flex-row-reverse short:gap-3 short:px-3 short:pb-2">
      <div className="flex max-h-[62%] min-h-0 shrink-0 flex-col gap-1.5 px-3 sm:px-0 short:max-h-none short:flex-1 short:justify-center short:px-0">
        <SentenceStrip sentence={sentence} steps={stepsOf(sentence)} written={0} filled={NONE} reading={{ said }} showPinyin={pinyin !== 'after'} showMeaning={meaning !== 'after'} showHanzi showChars={charMeaning} onHear={hearWord} speaking={speaking} missed={mic === 'off' && !said ? heard?.verdict?.missed : undefined} />
        {sentence.en && <p data-en className="t-en m-0 max-h-[24vh] shrink-0 touch-pan-y overflow-y-auto overscroll-contain text-center text-balance text-[calc(1rem*var(--en-size))] leading-snug">{meaning !== 'after' || said ? sentence.en : '?'}</p>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 px-3 sm:px-0">
        <div className="flex min-h-0 flex-1 flex-col touch-pan-y overflow-y-auto overscroll-contain text-center">
          <div className="my-auto">
            {mic !== 'off' || heard || problem ? <HeardLine saying={saying} className="text-base" /> : <p className="m-0 text-base text-muted">Tap the microphone and say the sentence.</p>}
          </div>
        </div>
        <div role="toolbar" aria-label="Sentence" className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4">
          {finished
            ? <Button look="main" className="col-span-3 min-h-[56px] min-w-52 justify-self-center" onClick={onNext}>Next sentence</Button>
            : (
              <>
                <span className="justify-self-end"><RoundButton icon="skip" name="Skip this sentence" onClick={() => { update((s) => skipSaying(s, opened.id)); onNext(); }} /></span>
                <RoundButton large icon={mic === 'off' ? 'mic' : 'stop'} name={mic === 'off' ? 'Say the sentence to pass it' : 'Stop listening'} on={mic !== 'off'} onClick={saying.toggle} />
              </>
            )}
        </div>
      </div>
    </div>
  );
}

const NONE = new Set<number>();
