import { useStandalone } from '@freeappstore/sdk/ui';

/**
 * The Shell shows its bottom bar only when the app is installed. In a browser tab this one takes its
 * place, so the board always ends above the edge of the screen, where a phone keeps touches to itself.
 */
export function BottomBar() {
  if (useStandalone()) return null;
  return (
    <footer data-bottom-bar className="flex h-[max(16px,env(safe-area-inset-bottom,0px))] shrink-0 items-start justify-center gap-[4px] overflow-hidden border-t border-line bg-panel px-[8px] text-[10px] leading-[15px] text-muted landscape:pointer-coarse:h-[env(safe-area-inset-bottom,0px)] landscape:pointer-coarse:border-0">
      <span className="font-semibold text-ink">Hanxie</span>
      <span aria-hidden="true">·</span>
      <span className="min-w-0 truncate">{window.location.host}</span>
    </footer>
  );
}
