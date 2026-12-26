import { startPwa } from '@freeappstore/sdk/pwa';
import { getStore } from '../lib/progress';
import { isListening } from '../lib/listen';
import { voiceStep } from '../lib/voice';

export const pwa = startPwa({ enabled: import.meta.env.PROD });
// An update waits while a sentence is half written or the microphone is on.
pwa.addBusyGuard(() => isListening() || voiceStep() === 'loading' || (location.pathname === '/' && (getStore().current?.step ?? 0) > 0));
