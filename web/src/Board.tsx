import HanziWriter from './generated/hanzi-writer';
import { type Ref, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Button } from './Button';
import { loadStrokes } from './lib/data';

export interface BoardHandle {
  /** First call flashes the next stroke, the second shows the whole outline. */
  hint: () => void;
  restart: () => void;
}

export interface BoardProps {
  ref?: Ref<BoardHandle>;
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
  onStroke?: (left: number) => void;
}

const GUIDES: Record<string, { opacity: number; width: number }> = {
  strong: { opacity: 0.6, width: 1 },
  clear: { opacity: 0.36, width: 0.7 },
  faint: { opacity: 0.16, width: 0.5 },
};
const LARGEST = 520;

function themeColor(name: string, alpha = 1): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
  if (!hex) return value || 'rgb(0, 0, 0)';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
const outlineColor = (strength: number) => themeColor('--outline', Math.max(0, Math.min(1, strength)));

export function Board({ ref, char, turn, outline, leniency, hintAfter, guides, onDone, onStroke }: BoardProps) {
  const area = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const strokeIndex = useRef(0);
  const hints = useRef(0);
  const [size, setSize] = useState(0);
  const latest = useRef(size);
  latest.current = size;
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [theme, setTheme] = useState('');

  // The newest callbacks, without restarting the character when they change.
  const calls = useRef({ onDone, onStroke });
  useLayoutEffect(() => { calls.current = { onDone, onStroke }; });
  const start = useRef(outline);
  if (hints.current === 0) start.current = outline;

  // The board fills the free space, so the page never needs to scroll.
  useLayoutEffect(() => {
    const el = area.current!;
    const fit = () => setSize(Math.max(120, Math.floor(Math.min(el.clientWidth, el.clientHeight, LARGEST))));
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
    if (size) writer.current?.updateDimensions({ width: size, height: size, padding: size * 0.07 });
  }, [size]);

  // One writer for all characters: each new one would leave listeners on the page.
  useEffect(() => {
    if (!size || !target.current) return;
    let gone = false;
    setState('loading');
    strokeIndex.current = 0;
    hints.current = 0;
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
          width: size,
          height: size,
          padding: size * 0.07,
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
      w.updateDimensions({ width: latest.current, height: latest.current, padding: latest.current * 0.07 });
      if (gone) return;
      await w.quiz({
        leniency,
        showHintAfterMisses: hintAfter,
        highlightOnComplete: true,
        onCorrectStroke: (d) => {
          strokeIndex.current = d.strokeNum + 1;
          calls.current.onStroke?.(d.strokesRemaining);
        },
        onComplete: (d) => { strokeIndex.current = -1; if (!gone) calls.current.onDone(d.totalMistakes + hints.current); },
      });
      if (!gone) setState('ready');
    })();
    return () => {
      gone = true;
      writer.current?.cancelQuiz();
    };
    // `outline` and `size` are read when the character starts; later changes must not wipe its strokes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [char, turn, attempt, theme, leniency, hintAfter, size > 0]);

  useImperativeHandle(ref, () => ({
    hint: () => {
      const w = writer.current;
      // After the last stroke there is nothing left to show.
      if (!w || state !== 'ready' || strokeIndex.current < 0) return;
      hints.current += 1;
      if (hints.current > 1) {
        void w.updateColor('outlineColor', outlineColor(1), { duration: 0 });
        void w.showOutline({ duration: 200 });
      }
      void w.highlightStroke(strokeIndex.current);
    },
    restart: () => setAttempt((n) => n + 1),
  }), [state]);

  const g = GUIDES[guides] ?? GUIDES.clear;
  return (
    <div ref={area} className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center self-stretch">
      <div
        className="absolute touch-none select-none rounded-lg border-2 border-line-strong bg-panel"
        style={{ width: size, height: size }}
        data-board={state}
        data-char={char}
        role="application"
        aria-label={`Write ${char} with your finger`}
      >
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full text-guide" viewBox="0 0 100 100" stroke="currentColor" strokeWidth={g.width} strokeDasharray="3 2.5" opacity={g.opacity}>
          <path d="M50 0V100M0 50H100M0 0L100 100M100 0L0 100" fill="none" />
        </svg>
        <div ref={target} className="absolute inset-[-2px] cursor-crosshair touch-none" />
        {(state === 'failed' || state === 'missing') && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-lg bg-panel p-4 text-center">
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
