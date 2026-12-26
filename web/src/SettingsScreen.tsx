import { useEffect, useState } from 'react';
import { ProfilePage, type SettingDefinition } from '@freeappstore/sdk/ui';
import { About } from './About';
import { Button } from './Button';
import { fas } from './fas';
import { PARTS, type PartKey, SIZE, fontsFor, loadFont } from './lib/fonts';
import { useTextSetting } from './TextStyle';

/** The store's Settings page, with Fonts and sizes above the other preferences. */
export function SettingsScreen({ settings }: { settings: SettingDefinition[] }) {
  useEffect(() => { document.title = 'Settings · Hanxie'; }, []);
  return (
    <div className="settings-page">
      <ProfilePage app={fas} appName="Hanxie" about={<About />} settings={settings}><TextSettings /></ProfilePage>
    </div>
  );
}

function TextSettings() {
  const [part, setPart] = useState<PartKey>('zh');
  const all = { zh: useTextSetting('zh'), py: useTextSetting('py'), gl: useTextSetting('gl'), en: useTextSetting('en') };
  const { font, setFont, size, setSize } = all[part];
  const label = PARTS.find((p) => p.key === part)!.label;
  const [state, setState] = useState<'ready' | 'loading' | 'failed'>('ready');
  const [attempt, setAttempt] = useState(0);
  const changed = PARTS.some(({ key }) => all[key].font !== 'standard' || all[key].size !== SIZE.default);

  useEffect(() => {
    let gone = false;
    const slow = setTimeout(() => { if (!gone) setState('loading'); }, 150);
    loadFont(part, font).then(() => 'ready' as const, () => 'failed' as const).then((end) => {
      clearTimeout(slow);
      if (!gone) setState(end);
    });
    return () => { gone = true; clearTimeout(slow); };
  }, [part, font, attempt]);

  const step = (by: number) => setSize(Math.min(SIZE.max, Math.max(SIZE.min, size + by * SIZE.step)));
  return (
    <section aria-labelledby="text-settings" className="text-settings mb-4 rounded border border-line bg-panel p-5">
      <h2 id="text-settings" className="m-0 mb-3 font-[inherit] text-[0.9rem] font-bold text-ink">Fonts and sizes</h2>
      <Preview />
      <div role="group" aria-label="Text to change" className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-1 rounded-md bg-paper-deep p-1">
        {PARTS.map((p) => (
          <button key={p.key} type="button" aria-pressed={p.key === part} onClick={() => setPart(p.key)} className={`min-h-11 rounded-sm px-1 text-sm font-semibold ${p.key === part ? 'border border-line-strong bg-panel text-ink' : 'border border-transparent bg-transparent text-muted'}`}>{p.label}</button>
        ))}
      </div>
      <div role="group" aria-label={`Font of ${label.toLowerCase()}`} className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2">
        {fontsFor(part).map((f) => (
          <button key={f.value} type="button" aria-pressed={f.value === font} onClick={() => setFont(f.value)} className={`min-h-11 rounded-sm px-2 text-[0.85rem] ${f.value === font ? 'border-2 border-accent bg-accent-soft font-bold text-accent-deep' : 'border border-line bg-transparent font-medium text-ink'}`}>{f.label}</button>
        ))}
      </div>
      <p role="status" className="m-0 empty:hidden mt-2 text-sm text-muted">
        {state === 'loading' ? 'Loading this font…' : state === 'failed' ? 'This font needs a connection the first time. ' : ''}
        {state === 'failed' && <button type="button" className="min-h-11 border-0 bg-transparent p-0 font-bold text-accent-deep underline" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}
      </p>
      <div role="group" aria-label={`Size of ${label.toLowerCase()}`} className="mt-3 flex items-center gap-2">
        <span className="flex-1 text-sm font-semibold">Size</span>
        <Button aria-label="Smaller" disabled={size <= SIZE.min} onClick={() => step(-1)}><span aria-hidden="true" className="text-sm">A−</span></Button>
        <output className="min-w-14 text-center text-sm font-bold">{size}%</output>
        <Button aria-label="Larger" disabled={size >= SIZE.max} onClick={() => step(1)}><span aria-hidden="true" className="text-lg">A+</span></Button>
      </div>
      {changed && <Button className="mt-3 w-full" onClick={() => PARTS.forEach(({ key }) => { all[key].setFont('standard'); all[key].setSize(SIZE.default); })}>Back to the standard fonts and sizes</Button>}
    </section>
  );
}

const SAMPLE = [
  { t: '我', py: 'wǒ', gl: 'I' },
  { t: '喜欢', py: 'xǐhuan', gl: 'to like' },
  { t: '春天', py: 'chūntiān', gl: 'spring' },
];

/** A sentence as the Write screen shows it. */
function Preview() {
  return (
    <div data-preview className="sticky top-2 z-10 max-h-[40vh] overflow-auto rounded-md border border-line bg-paper p-2" tabIndex={0} role="group" aria-label="Preview">
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
        {SAMPLE.map((w) => (
          <span key={w.t} className="flex flex-col items-center">
            <span className="t-py whitespace-nowrap text-[calc(1rem*var(--py-size))] font-bold leading-snug text-accent-deep">{w.py}</span>
            <span lang="zh-CN" className="t-zh text-[calc(1.75rem*var(--zh-size))] leading-tight">{w.t}</span>
            <span className="t-gl text-[calc(0.75rem*var(--gl-size))] leading-tight text-muted">{w.gl}</span>
          </span>
        ))}
      </div>
      <p className="t-en m-0 mt-1 text-center text-[calc(1rem*var(--en-size))] leading-snug">I like spring.</p>
    </div>
  );
}
