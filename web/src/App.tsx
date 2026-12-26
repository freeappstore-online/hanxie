import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type NavItem, Shell } from '@freeappstore/sdk/ui';
import { HistoryScreen } from './HistoryScreen';
import { LibraryScreen } from './LibraryScreen';
import { BottomBar } from './BottomBar';
import { SettingsScreen } from './SettingsScreen';
import { SpeakScreen } from './SpeakScreen';
import { TEXT_SETTINGS, TextStyle } from './TextStyle';
import { TopNav } from './TopNav';
import { WriteScreen, startSentence } from './WriteScreen';
import { Icon } from './icons';
import { fas } from './fas';
import { type Mode, carryOver, getStore, openToSay, update } from './lib/progress';
import { unlockOnFirstTap } from './lib/speech';
import type { Sentence } from './lib/types';
import { useSettingDefinitions } from './settings';

const NAV: NavItem[] = [
  { label: 'Write', href: '/', title: 'Hanxie', icon: <Icon name="write" size={24} /> },
  { label: 'Speak', href: '/speak', title: 'Speak · Hanxie', icon: <Icon name="mic" size={24} /> },
  { label: 'Sentences', href: '/sentences', title: 'Sentences · Hanxie', icon: <Icon name="list" size={24} /> },
  { label: 'History', href: '/history', title: 'History · Hanxie', icon: <Icon name="history" size={24} /> },
];
const modeOf = (path: string): Mode | null => (path === '/' ? 'write' : path === '/speak' ? 'say' : null);

export { fas };

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  const [editing, setEditing] = useState<Sentence | null>(null);
  const preferences = useSettingDefinitions();
  const settings = useMemo(() => [...preferences, ...TEXT_SETTINGS], [preferences]);
  // Where the cross in Settings goes back to.
  const before = useRef('/');
  if (path !== '/settings') before.current = path;

  useEffect(unlockOnFirstTap, []);
  useEffect(() => {
    const sync = () => setPath(window.location.pathname);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const navigate = useCallback((href: string) => {
    window.history.pushState(null, '', href);
    setPath(window.location.pathname);
  }, []);
  const mode = modeOf(path);
  useEffect(() => { if (mode && getStore().mode !== mode) update(() => ({ mode })); }, [mode]);

  const open = (href: string) => {
    const to = modeOf(href);
    if (mode && to && to !== mode) update((s) => carryOver(s, to));
    setEditing(null);
    navigate(href);
  };
  const write = (s: Sentence) => { startSentence(s.id); setEditing(null); navigate('/'); };
  /** A sentence picked from a list opens in the mode that was used last. */
  const practise = (s: Sentence) => {
    if (getStore().mode === 'write') return write(s);
    update((x) => openToSay(x, s.id));
    navigate('/speak');
  };

  return (
    <>
      <Shell app={fas} appName="Hanxie" nav={NAV} navPlacement="top" renderNav={(nav) => <TopNav {...nav} />} headerAppearance={false} onNavigate={open} settings={settings} profileHref="/settings" headerActions={path === '/settings' && <CloseSettings href={before.current} onClose={open} />}>
        <TextStyle />
        {path === '/settings' ? (
          <SettingsScreen settings={preferences} />
        ) : path === '/sentences' || path === '/add' ? (
          <LibraryScreen onPractise={practise} onWrite={write} adding={path === '/add'} editing={editing} onAdd={() => open('/add')} onEdit={(s) => { setEditing(s); navigate('/add'); }} onClose={() => open('/sentences')} />
        ) : path === '/history' ? (
          <HistoryScreen onPractise={practise} onStart={() => open('/')} />
        ) : path === '/speak' ? (
          <SpeakScreen onHistory={() => open('/history')} onAdd={() => open('/add')} />
        ) : (
          <WriteScreen onHistory={() => open('/history')} onAdd={() => open('/add')} />
        )}
      </Shell>
      <BottomBar />
    </>
  );
}

function CloseSettings({ href, onClose }: { href: string; onClose: (href: string) => void }) {
  return (
    <a
      href={href} data-close-settings aria-label="Close settings" title="Close settings" className="flex w-[44px] items-center justify-center rounded-full text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onClose(href);
      }}
    >
      <Icon name="close" size={24} />
    </a>
  );
}
