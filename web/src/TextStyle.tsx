import { useEffect } from 'react';
import { type SettingDefinition, useSetting } from '@freeappstore/sdk/ui';
import { PARTS, type PartKey, SIZE, familyOf, fontsFor, loadFont } from './lib/fonts';
import { useStore } from './lib/progress';
import { sentenceText } from './lib/types';

/** Set in Fonts and sizes, at the top of Settings, instead of in the list of preferences. */
export const TEXT_SETTINGS: SettingDefinition[] = PARTS.flatMap(({ key, label }): SettingDefinition[] => [
  { key: `font.${key}`, label: `${label}: font`, type: 'select', options: fontsFor(key).map(({ value, label: name }) => ({ value, label: name })), default: 'standard' },
  { key: `size.${key}`, label: `${label}: size`, type: 'slider', ...SIZE },
]);

export function useTextSetting(part: PartKey) {
  const [font, setFont] = useSetting<string>(`font.${part}`);
  const [size, setSize] = useSetting<number>(`size.${part}`);
  return { font, setFont, size, setSize };
}

/** Puts the chosen fonts and sizes on the page, as the variables that index.css and the screens use. */
export function TextStyle({ typed = '' }: { typed?: string }) {
  const { own } = useStore();
  const chars = [...new Set(own.map(sentenceText).join('') + typed)].join('');
  return <>{PARTS.map(({ key }) => <Part key={key} part={key} chars={key === 'zh' ? chars : ''} />)}</>;
}

function Part({ part, chars }: { part: PartKey; chars: string }) {
  const { font, size } = useTextSetting(part);
  useEffect(() => {
    const root = document.documentElement.style;
    const family = familyOf(part, font);
    if (family) root.setProperty(`--${part}-font`, family);
    else root.removeProperty(`--${part}-font`);
    root.setProperty(`--${part}-size`, String(size / 100));
  }, [part, font, size]);
  // Until it has loaded, or without a connection the first time, the phone's own font stands in.
  useEffect(() => { loadFont(part, font, chars).catch(() => undefined); }, [part, font, chars]);
  return null;
}
