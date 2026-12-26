import { LIBRARY } from './lib/library';

const link = 'font-semibold text-accent-deep underline';

export function About() {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="m-0">Hanxie teaches you to write whole Chinese sentences by hand, stroke by stroke, with no keyboard. It has {LIBRARY.length} sentences, and you can add your own.</p>
      <p className="m-0">Write and Speak are two ways to practise the same sentences. Each remembers its own: a sentence you only said still comes up to be written. On Speak, what was heard shows under each character. Settings has two ways to speak: the whole sentence at once, or word by word.</p>
      <p className="m-0">Pinyin shows 不 and 一 with the tone you say in the sentence (bú shì, yíge). Other tones are written as in a dictionary, so nǐhǎo is said níhǎo.</p>
      <p className="m-0">The voice is your phone’s own Mandarin voice. Your progress and sentences stay on this device.</p>
      <p className="m-0">Tap the microphone and say the sentence. Hanxie checks the words, not the tones, and keeps no sound. With the speech download from Settings, your speech is recognized on this phone and the sound never leaves it. Without it, your browser turns speech into text and may send the sound to its own service, such as Apple’s or Google’s. While the microphone is open, its button moves with the sound it receives. On a phone it needs the speech download for that. Without it, the button lights up only when words come in.</p>
      <p className="m-0">
        Strokes: <a className={link} href="https://github.com/chanind/hanzi-writer-data" target="_blank" rel="noreferrer">hanzi-writer-data</a> from Make Me a Hanzi, made from Arphic fonts (Arphic Public License), drawn with <a className={link} href="https://hanziwriter.org" target="_blank" rel="noreferrer">Hanzi Writer</a> (MIT).
        Words and characters in added sentences: shortened from <a className={link} href="https://cc-cedict.org" target="_blank" rel="noreferrer">CC-CEDICT</a> (<a className={link} href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>).
        Speech download: <a className={link} href="https://github.com/k2-fsa/sherpa-onnx" target="_blank" rel="noreferrer">sherpa-onnx</a> and a Mandarin model from the same team (Apache 2.0).
        <a className={`${link} ml-1`} href="/licences.txt" target="_blank" rel="noreferrer">Licences</a>
      </p>
      <p className="m-0">Free on <a className={link} href="https://freeappstore.online/apps/hanxie" target="_blank" rel="noreferrer">FreeAppStore</a>.</p>
    </div>
  );
}
