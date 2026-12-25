import { useCallback, useEffect, useState } from 'react';
import { initApp } from '@freeappstore/sdk';
import { type NavItem, Shell } from '@freeappstore/sdk/ui';
import { About } from './About';
import { AddScreen } from './AddScreen';
import { HistoryScreen } from './HistoryScreen';
import { LibraryScreen } from './LibraryScreen';
import { BottomBar } from './BottomBar';
import { TopNav } from './TopNav';
import { WriteScreen, startSentence } from './WriteScreen';
import { Icon } from './icons';
import { unlockOnFirstTap } from './lib/speech';
import type { Sentence } from './lib/types';
import { useSettingDefinitions } from './settings';

export const fas = initApp({ appId: 'hanxie' });

const NAV: NavItem[] = [
  { label: 'Write', href: '/', title: 'Hanxie', icon: <Icon name="write" size={24} /> },
  { label: 'Sentences', href: '/sentences', title: 'Sentences · Hanxie', icon: <Icon name="list" size={24} /> },
  { label: 'History', href: '/history', title: 'History · Hanxie', icon: <Icon name="history" size={24} /> },
  { label: 'Add mine', href: '/add', title: 'Add mine · Hanxie', icon: <Icon name="plus" size={24} /> },
];

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  const [editing, setEditing] = useState<Sentence | null>(null);
  const settings = useSettingDefinitions();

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
      <Shell app={fas} appName="Hanxie" nav={NAV} navPlacement="top" renderNav={(nav) => <TopNav {...nav} />} headerAppearance={false} onNavigate={open} settings={settings} about={<About />}>
        {path === '/sentences' ? (
          <LibraryScreen onWrite={write} onAdd={() => open('/add')} onEdit={(s) => { setEditing(s); navigate('/add'); }} />
        ) : path === '/history' ? (
          <HistoryScreen onWrite={write} onStart={() => open('/')} />
        ) : path === '/add' ? (
          <AddScreen key={editing?.id ?? 'new'} editing={editing} onDone={(s) => (s ? write(s) : open('/sentences'))} />
        ) : (
          <WriteScreen onHistory={() => open('/history')} onAdd={() => open('/add')} />
        )}
      </Shell>
      <BottomBar />
    </>
  );
}
