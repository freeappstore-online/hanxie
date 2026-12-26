import { Button } from './Button';
import { OFFLINE_FILES, OFFLINE_MB, getReady, useOffline } from './lib/offline';

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Settings: whether Hanxie can be used with no connection yet. */
export function OfflineStatus() {
  const { step, done } = useOffline();
  const percent = Math.floor((done / OFFLINE_FILES.length) * 100);
  const text = {
    checking: 'Checking what is on this phone…',
    loading: `Getting ready: ${percent}% of about ${OFFLINE_MB} MB. You can keep using Hanxie.`,
    waiting: `${percent}% is on this phone. The rest comes when you are online.`,
    ready: 'Ready. Writing, meanings, your own sentences and the voice work with no connection.',
    full: 'This phone has no room for all of it. Sentences from the library still work, but new characters may not.',
    unavailable: 'This browser can’t keep the app for use with no connection.',
  }[step];
  return (
    <section aria-labelledby="offline" data-offline={step} className="mb-4 rounded border border-line bg-panel p-5">
      <h2 id="offline" className="m-0 mb-2 font-[inherit] text-[0.9rem] font-bold text-ink">Use with no connection</h2>
      <p role="status" className="m-0 text-sm">{text}</p>
      {step === 'loading' && <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-deep"><div className="h-full bg-accent" style={{ width: `${percent}%` }} /></div>}
      {step === 'ready' && !standalone() && <p className="m-0 mt-2 text-sm text-muted">Add Hanxie to your Home Screen, or the browser may clear it after a week without use.</p>}
      {(step === 'waiting' || step === 'full') && <Button className="mt-3 w-full" onClick={() => void getReady()}>Try again</Button>}
    </section>
  );
}
