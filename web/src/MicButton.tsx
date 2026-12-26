import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { lastSign, soundLevel } from './lib/listen';
import type { Saying } from './saying';

const BARS = 5;
/** How long one bar stands for, in milliseconds. */
const STEP = 80;

/**
 * The microphone. While it is open, its bars and the ring around it follow the sound that really
 * comes in, so silence stays flat. Where the browser keeps the sound to itself, there are no bars,
 * and the ring shows only when the browser reports sound or words.
 */
export function MicButton({ mic, large, onClick }: { mic: Saying['mic']; large?: boolean; onClick: () => void }) {
  const [measured, setMeasured] = useState(false);
  const ring = useRef<HTMLSpanElement>(null);
  const bars = useRef<HTMLSpanElement>(null);
  const on = mic === 'on';

  useEffect(() => {
    if (!on) return setMeasured(false);
    const past = new Array<number>(BARS).fill(0);
    let frame = 0;
    let turned = 0;
    let shown = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const level = soundLevel();
      // Between two sessions of one sentence there is nothing to measure.
      if (level === undefined) return;
      setMeasured(level !== null);
      const loud = level ?? (Date.now() - lastSign() < 700 ? 0.7 : 0);
      if (now - turned >= STEP) {
        turned = now;
        past.shift();
        past.push(0);
      }
      past[BARS - 1] = Math.max(past[BARS - 1], loud);
      // Up at once, down softly.
      shown = Math.max(loud, shown * 0.9);
      if (ring.current) {
        ring.current.style.transform = `scale(${1 + shown * (large ? 0.28 : 0.24)})`;
        ring.current.dataset.level = shown.toFixed(2);
      }
      const row = bars.current?.children;
      if (row) past.forEach((v, i) => { (row[i] as HTMLElement).style.height = `${18 + v * 82}%`; });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [on, large]);

  const name = mic === 'off' ? 'Say the sentence to pass it' : 'Stop listening';
  const look = on ? 'border-danger bg-danger text-paper' : mic === 'opening' ? 'border-danger bg-panel text-danger' : large ? 'border-accent bg-accent text-paper' : 'border-line-strong bg-panel text-ink';
  return (
    <span className="relative inline-flex shrink-0">
      {on && <span ref={ring} data-ring aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full bg-danger opacity-30" />}
      <button type="button" data-mic={mic} className={`relative flex items-center justify-center rounded-full border ${large ? 'h-[80px] w-[80px] short:h-[64px] short:w-[64px]' : 'h-[48px] w-[48px]'} ${look}`} aria-label={name} title={name} onClick={onClick}>
        {on && measured ? (
          <span ref={bars} data-bars aria-hidden="true" className={`flex items-center ${large ? 'h-[40px] gap-[4px]' : 'h-[24px] gap-[2.5px]'}`}>
            {Array.from({ length: BARS }, (_, i) => <span key={i} className={`h-[18%] rounded-full bg-paper ${large ? 'w-[5px]' : 'w-[3.5px]'}`} />)}
          </span>
        ) : <Icon name="mic" size={large ? 36 : 22} />}
      </button>
    </span>
  );
}
