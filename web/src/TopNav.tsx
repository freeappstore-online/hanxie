import type { NavItem } from '@freeappstore/sdk/ui';

/** The main menu as icons only. Each name stays for screen readers and as a tooltip. */
export function TopNav({ items, currentPath, onNavigate }: { items: NavItem[]; currentPath: string; onNavigate: (href: string) => void }) {
  const path = currentPath.split(/[?#]/)[0];
  return (
    <nav aria-label="Main" className="top-nav min-w-0 flex-auto">
      <ul className="m-0 flex list-none gap-[4px] p-0">
        {items.map(({ href, label, icon }) => (
          <li key={href} className="min-w-0 flex-1 sm:flex-none">
            <a
              href={href} aria-label={label} title={label} aria-current={href === path ? 'page' : undefined}
              className="flex items-center justify-center rounded-sm text-muted hover:text-ink aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-deep focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:w-[72px]"
              onClick={(e) => {
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onNavigate(href);
              }}
            >
              {icon}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
