import { useMemo } from 'react';
import { type SettingDefinition, useSetting } from '@freeappstore/sdk/ui';
import { useVoices } from './lib/speech';

const SHOW = [
  { value: 'always', label: 'Always' },
  { value: 'after', label: 'After I write or say it' },
];

export function useSettingDefinitions(): SettingDefinition[] {
  const voices = useVoices();
  return useMemo(() => [
    { key: 'hanzi', label: 'Show the characters', type: 'select', options: [SHOW[0], { value: 'after', label: 'After I write them' }], default: 'always' },
    { key: 'pinyin', label: 'Show pinyin', type: 'select', options: SHOW, default: 'always' },
    { key: 'meaning', label: 'Show meanings', type: 'select', options: SHOW, default: 'always' },
    { key: 'charMeaning', label: 'Meaning of each character', type: 'toggle', default: true, description: 'Under every character, as well as the meaning of the whole word.' },
    {
      key: 'outline', label: 'Character outline', type: 'select', default: 'fade',
      description: 'The grey character you write over.',
      options: [
        { value: 'fade', label: 'Fades as you learn it' },
        { value: 'always', label: 'Always there' },
        { value: 'never', label: 'Never there' },
      ],
    },
    {
      key: 'fadeAfter', label: 'Outline gone after', type: 'select', default: '3',
      options: [2, 3, 5, 8].map((n) => ({ value: String(n), label: `${n} clean writes` })),
    },
    {
      key: 'precision', label: 'Drawing precision', type: 'select', default: 'normal',
      options: [
        { value: 'relaxed', label: 'Relaxed' },
        { value: 'normal', label: 'Normal' },
        { value: 'strict', label: 'Strict' },
      ],
    },
    {
      key: 'guides', label: 'Guide lines', type: 'select', default: 'clear',
      options: [
        { value: 'strong', label: 'Strong' },
        { value: 'clear', label: 'Clear' },
        { value: 'faint', label: 'Faint' },
      ],
    },
    {
      key: 'fillAfter', label: 'Fill in words I know', type: 'select', default: '5',
      description: 'You write only the others. Changes from the next sentence on.',
      options: [{ value: '0', label: 'Never' }, ...[3, 5, 10, 20].map((n) => ({ value: String(n), label: `Written ${n} times` }))],
    },
    { key: 'sayStart', label: 'Say each new sentence', type: 'toggle', default: true },
    { key: 'sayWord', label: 'Say each word once written', type: 'toggle', default: false, description: 'Off leaves it quiet while you say the words yourself.' },
    { key: 'speed', label: 'Speech speed', type: 'slider', min: 0.5, max: 1.2, step: 0.05, default: 0.85 },
    ...(voices.length > 1
      ? [{ key: 'voice', label: 'Voice', type: 'select', default: '', options: [{ value: '', label: 'Best on this phone' }, ...voices.map((v) => ({ value: v.voiceURI, label: `${v.name} (${v.lang})` }))] } satisfies SettingDefinition]
      : []),
    {
      key: 'speakBy', label: 'How to speak', type: 'select', default: 'sentence',
      description: 'On the Speak page. Word by word waits at each word until you say it right.',
      options: [
        { value: 'sentence', label: 'The whole sentence' },
        { value: 'word', label: 'Word by word' },
      ],
    },
    { key: 'sayPasses', label: 'Saying it right passes the sentence', type: 'toggle', default: true, description: 'On the Write page. Off lets you say it and then finish writing it.' },
    { key: 'autoNext', label: 'Go straight to the next sentence', type: 'toggle', default: true, description: 'Off stops after each sentence, to show slips and let you say it.' },
  ], [voices]);
}

export const PRECISION: Record<string, { leniency: number; hintAfter: number }> = {
  strict: { leniency: 1, hintAfter: 3 },
  normal: { leniency: 1.5, hintAfter: 3 },
  relaxed: { leniency: 2.2, hintAfter: 2 },
};

export function useSpeechSettings() {
  const [speed] = useSetting<number>('speed');
  return { rate: Number(speed) || 0.85, voice: useVoiceSetting() };
}

// The voice choice is declared only when the phone has several, so it is read from storage safely.
function useVoiceSetting(): string {
  const voices = useVoices();
  const [voice] = useSetting<string>(voices.length > 1 ? 'voice' : 'pinyin');
  return voices.length > 1 ? voice : '';
}
