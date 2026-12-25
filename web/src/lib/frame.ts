/**
 * The page is pinned by index.css, but an iPhone still pushes it up to show the field being typed in,
 * and may leave it there once the keyboard closes. This puts it back.
 */
export function keepFrameStill() {
  const typing = () => document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') ?? false;
  const back = () => { if (!typing() && (window.scrollX || window.scrollY)) window.scrollTo(0, 0); };
  window.addEventListener('scroll', back, { passive: true });
  window.addEventListener('focusout', () => setTimeout(back, 60));
  window.addEventListener('orientationchange', () => setTimeout(back, 60));
  window.visualViewport?.addEventListener('resize', back);
}
