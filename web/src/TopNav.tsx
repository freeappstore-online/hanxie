import type { NavItem } from '@freeappstore/sdk/ui';

/** The first two are the ways to practise, side by side as one switch. */
const MODES = 2;
const LINK = 'flex items-center justify-center text-muted hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent';

/** The main menu as icons only. Each name stays for screen readers and as a tooltip. */
export function TopNav({ items, currentPath, onNavigate }: { items: NavItem[]; currentPath: string; onNavigate: (href: string) => void }) {
  const at = currentPath.split(/[?#]/)[0];
  // Adding is a popup over the list of sentences.
  const path = at === '/add' ? '/sentences' : at;
  const link = ({ href, label, icon }: NavItem, className: string) => (
    <a
      href={href} aria-label={label} title={label} aria-current={href === path ? 'page' : undefined} className={`${LINK} ${className}`}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onNavigate(href);
      }}
    >
      {icon}
    </a>
  );
  return (
    <nav aria-label="Main" className="top-nav min-w-0 flex-auto">
      <ul className="m-0 flex list-none items-center gap-[4px] p-0">
        <li className="min-w-0 flex-[2.2] sm:flex-none">
          <ul aria-label="Practise by" data-mode-switch className="m-0 flex list-none rounded-full bg-paper-deep p-0 ring-1 ring-line-strong ring-inset">
            {items.slice(0, MODES).map((item) => (
              <li key={item.href} className="min-w-0 flex-1 sm:flex-none">{link(item, 'rounded-full aria-[current=page]:bg-accent aria-[current=page]:text-paper sm:w-[80px]')}</li>
            ))}
          </ul>
        </li>
        {items.slice(MODES).map((item) => (
          <li key={item.href} className="min-w-0 flex-1 sm:flex-none">{link(item, 'rounded-sm aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-deep sm:w-[72px]')}</li>
        ))}
      </ul>
    </nav>
  );
}
