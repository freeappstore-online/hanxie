import { Button } from './Button';
import { VOICE_MB, cancelVoice, downloadVoice, removeVoice, useVoiceFiles } from './lib/voice';
import { closeEar, mendEar } from './lib/ear';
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
    ready: 'Ready. Writing, meanings, your own sentences and the voice work with no connection. Speaking has its own download, below.',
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

/** Settings: gets speech recognition onto the phone, so saying sentences works with no connection. */
export function VoiceDownload() {
  const { step, done } = useVoiceFiles();
  const text = {
    checking: 'Checking what is on this phone…',
    none: `Hanxie can recognize what you say on the phone itself, with no connection, and show on the microphone how your voice comes in. The download is about ${VOICE_MB} MB.`,
    loading: `Downloading: ${done}% of about ${VOICE_MB} MB. You can keep using Hanxie, but keep it open.`,
    ready: 'Ready. What you say is recognized on this phone, with no connection. The sound never leaves it.',
    stopped: 'The download stopped. Check your connection, then try again.',
    full: `This phone has no room for the download. Free up about ${VOICE_MB * 2} MB, then try again.`,
    unsupported: 'This browser can’t recognize speech by itself, so saying sentences needs a connection.',
  }[step];
  const get = () => { mendEar(); void downloadVoice(); };
  return (
    <section aria-labelledby="speech-download" data-voice={step} className="mb-4 rounded border border-line bg-panel p-5">
      <h2 id="speech-download" className="m-0 mb-2 font-[inherit] text-[0.9rem] font-bold text-ink">Speaking with no connection</h2>
      <p role="status" className="m-0 text-sm">{text}</p>
      {step === 'loading' && <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-deep"><div className="h-full bg-accent" style={{ width: `${done}%` }} /></div>}
      {step === 'none' && <Button look="main" className="mt-3 w-full" onClick={get}>Download ({VOICE_MB} MB)</Button>}
      {(step === 'stopped' || step === 'full') && <Button className="mt-3 w-full" onClick={get}>Try again</Button>}
      {step === 'loading' && <Button className="mt-3 w-full" onClick={cancelVoice}>Stop</Button>}
      {step === 'ready' && <Button className="mt-3 w-full" onClick={() => { closeEar(); void removeVoice(); }}>Remove the download</Button>}
    </section>
  );
}
