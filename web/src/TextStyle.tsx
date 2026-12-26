import { useEffect } from 'react';
import { type SettingDefinition, useSetting } from '@freeappstore/sdk/ui';
import { PARTS, type PartKey, SIZE, familyOf, fontsFor } from './lib/fonts';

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
export function TextStyle() {
  return <>{PARTS.map(({ key }) => <Part key={key} part={key} />)}</>;
}

function Part({ part }: { part: PartKey }) {
  const { font, size } = useTextSetting(part);
  useEffect(() => {
    const root = document.documentElement.style;
    const name = part === 'zh' ? '--font-hanzi' : `--${part}-font`;
    const family = familyOf(part, font);
    if (family) root.setProperty(name, family);
    else root.removeProperty(name);
    root.setProperty(`--${part}-size`, String(size / 100));
  }, [part, font, size]);
  return null;
}
