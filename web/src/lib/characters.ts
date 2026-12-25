import base from '../../data/characters.txt?raw';
import more from '../../data/characters-more.txt?raw';

/** What each character means by itself: "长", or "长=zhang3" for another reading. */
export const CHARS: Record<string, string> = {};
/** What the characters add to one word, where their usual meanings mislead. */
export const PARTS: Record<string, string[]> = {};

for (const line of `${base}\n${more}`.split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  const [word, parts] = line.split(' = ');
  if (parts) PARTS[word] = parts.trim().split(' + ');
  else for (const item of line.split(' | ')) {
    const at = item.indexOf(' ');
    CHARS[item.slice(0, at)] = item.slice(at + 1).trim();
  }
}
