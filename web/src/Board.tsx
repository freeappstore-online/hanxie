import HanziWriter from './generated/hanzi-writer';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from './Button';
import { loadStrokes } from './lib/data';

export interface BoardProps {
  char: string;
  /** Changes for every new character to write, also when it is the same one again. */
  turn: string;
  /** 0 hides the outline, 1 shows it fully. */
  outline: number;
  leniency: number;
  hintAfter: number;
  guides: string;
  /** Gets the number of slips, or null when there was nothing to write on. */
  onDone: (slips: number | null) => void;
}

const GUIDES: Record<string, { opacity: number; width: number }> = {
  strong: { opacity: 0.6, width: 1 },
  clear: { opacity: 0.36, width: 0.7 },
  faint: { opacity: 0.16, width: 0.5 },
};
const LARGEST = 520;

interface Size { width: number; height: number }
const squareIn = ({ width, height }: Size) => Math.min(width, height, LARGEST);
/** The character keeps its shape and a small margin inside the square, however tall the area is. */
const fitted = (size: Size) => ({ ...size, padding: (Math.min(size.width, size.height) - squareIn(size)) / 2 + squareIn(size) * 0.07 });

function themeColor(name: string, alpha = 1): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
  if (!hex) return value || 'rgb(0, 0, 0)';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
const outlineColor = (strength: number) => themeColor('--outline', Math.max(0, Math.min(1, strength)));

export function Board({ char, turn, outline, leniency, hintAfter, guides, onDone }: BoardProps) {
  const area = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  /** The whole area takes strokes; the character stands in the largest square in its middle. */
  const [size, setSize] = useState({ width: 0, height: 0 });
  const latest = useRef(size);
  latest.current = size;
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [theme, setTheme] = useState('');

  // The newest callback, without restarting the character when it changes.
  const done = useRef(onDone);
  useLayoutEffect(() => { done.current = onDone; });

  // The board fills the free space, so the page never needs to scroll.
  useLayoutEffect(() => {
    const el = area.current!;
    const fit = () => {
      const [width, height] = [el.clientWidth, el.clientHeight].map((n) => Math.max(120, Math.floor(n)));
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const watch = new MutationObserver(() => setTheme(root.dataset.theme ?? ''));
    watch.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => watch.disconnect();
  }, []);

  // A new size redraws the character and keeps the strokes drawn so far.
  useEffect(() => {
    if (size.width) writer.current?.updateDimensions(fitted(size));
  }, [size]);

  // One writer for all characters: each new one would leave listeners on the page.
  useEffect(() => {
    if (!size.width || !target.current) return;
    let gone = false;
    setState('loading');
    const colors = {
      strokeColor: themeColor('--ink'),
      drawingColor: themeColor('--accent'),
      highlightColor: themeColor('--accent'),
      outlineColor: outlineColor(outline),
    };
    void (async () => {
      let data;
      try {
        data = await loadStrokes(char);
      } catch {
        if (!gone) setState('failed');
        return;
      }
      if (gone) return;
      if (!data) return setState('missing');
      let w = writer.current;
      if (w) {
        for (const [name, value] of Object.entries(colors)) void w.updateColor(name as keyof typeof colors, value, { duration: 0 });
        if (outline > 0) void w.showOutline({ duration: 0 });
        else void w.hideOutline({ duration: 0 });
      } else {
        w = new HanziWriter(target.current!, {
          ...colors,
          ...fitted(size),
          showCharacter: false,
          showOutline: outline > 0,
          highlightCompleteColor: themeColor('--success'),
          drawingWidth: 26,
          drawingFadeDuration: 200,
          strokeFadeDuration: 120,
          strokeHighlightSpeed: 1.2,
          charDataLoader: (c, ok, bad) => { loadStrokes(c).then((d) => (d ? ok(d) : bad(new Error(`No strokes for ${c}`))), bad); },
        });
        writer.current = w;
      }
      await w.setCharacter(char);
      // The board may have changed size while the strokes were loading.
      w.updateDimensions(fitted(latest.current));
      if (gone) return;
      await w.quiz({
        leniency,
        showHintAfterMisses: hintAfter,
        highlightOnComplete: true,
        onComplete: (d) => { if (!gone) done.current(d.totalMistakes); },
      });
      if (!gone) setState('ready');
    })();
    return () => {
      gone = true;
      writer.current?.cancelQuiz();
    };
    // `outline` and `size` are read when the character starts; later changes must not wipe its strokes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [char, turn, attempt, theme, leniency, hintAfter, size.width > 0]);

  const g = GUIDES[guides] ?? GUIDES.clear;
  return (
    <div ref={area} className="relative min-h-0 min-w-0 flex-1 self-stretch">
      <div
        className="absolute inset-0 touch-none select-none overflow-hidden bg-panel sm:rounded-lg short:rounded-lg"
        data-board={state}
        data-char={char}
        role="application"
        aria-label={`Write ${char} with your finger`}
      >
        <svg data-square aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 -translate-1/2 text-guide" width={squareIn(size)} height={squareIn(size)} viewBox="0 0 100 100" stroke="currentColor" strokeWidth={g.width} strokeDasharray="3 2.5" opacity={g.opacity}>
          <path d="M50 0V100M0 50H100M0 0L100 100M100 0L0 100" fill="none" />
          <path d="M0 0H100V100H0z" fill="none" strokeDasharray="none" />
        </svg>
        <div ref={target} className="absolute inset-0 cursor-crosshair touch-none" />
        <div className="pointer-events-none absolute inset-0 border-t-2 border-line-strong sm:rounded-lg sm:border-2 short:rounded-lg short:border-2" />
        {(state === 'failed' || state === 'missing') && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-panel p-4 text-center">
            <p className="m-0 text-5xl" lang="zh-CN">{char}</p>
            <p className="m-0 text-sm">{state === 'failed' ? 'The strokes for this character could not load. Check your connection.' : 'There are no strokes for this character yet.'}</p>
            <div className="flex gap-2">
              {state === 'failed' && <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}
              <Button onClick={() => onDone(null)}>Go on without it</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
