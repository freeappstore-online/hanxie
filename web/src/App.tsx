import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type NavItem, Shell } from '@freeappstore/sdk/ui';
import { AddScreen } from './AddScreen';
import { HistoryScreen } from './HistoryScreen';
import { LibraryScreen } from './LibraryScreen';
import { BottomBar } from './BottomBar';
import { SettingsScreen } from './SettingsScreen';
import { TEXT_SETTINGS, TextStyle } from './TextStyle';
import { TopNav } from './TopNav';
import { WriteScreen, startSentence } from './WriteScreen';
import { Icon } from './icons';
import { fas } from './fas';
import { unlockOnFirstTap } from './lib/speech';
import type { Sentence } from './lib/types';
import { useSettingDefinitions } from './settings';

const NAV: NavItem[] = [
  { label: 'Write', href: '/', title: 'Hanxie', icon: <Icon name="write" size={24} /> },
  { label: 'Sentences', href: '/sentences', title: 'Sentences · Hanxie', icon: <Icon name="list" size={24} /> },
  { label: 'History', href: '/history', title: 'History · Hanxie', icon: <Icon name="history" size={24} /> },
  { label: 'Add mine', href: '/add', title: 'Add mine · Hanxie', icon: <Icon name="plus" size={24} /> },
];

export { fas };

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  const [editing, setEditing] = useState<Sentence | null>(null);
  const [typed, setTyped] = useState('');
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
  const open = (href: string) => { setEditing(null); navigate(href); };
  const write = (s: Sentence) => { startSentence(s.id); open('/'); };

  return (
    <>
      <Shell app={fas} appName="Hanxie" nav={NAV} navPlacement="top" renderNav={(nav) => <TopNav {...nav} />} headerAppearance={false} onNavigate={open} settings={settings} profileHref="/settings" headerActions={path === '/settings' && <CloseSettings href={before.current} onClose={open} />}>
        <TextStyle typed={typed} />
        {path === '/settings' ? (
          <SettingsScreen settings={preferences} />
        ) : path === '/sentences' ? (
          <LibraryScreen onWrite={write} onAdd={() => open('/add')} onEdit={(s) => { setEditing(s); navigate('/add'); }} />
        ) : path === '/history' ? (
          <HistoryScreen onWrite={write} onStart={() => open('/')} />
        ) : path === '/add' ? (
          <AddScreen key={editing?.id ?? 'new'} editing={editing} onTyped={setTyped} onDone={(s) => (s ? write(s) : open('/sentences'))} />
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
