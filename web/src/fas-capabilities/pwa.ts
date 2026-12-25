import { startPwa } from '@freeappstore/sdk/pwa';
import { getStore } from '../lib/progress';
import { isListening } from '../lib/listen';

export const pwa = startPwa({ enabled: import.meta.env.PROD });
// An update waits while a sentence is half written or the microphone is on.
pwa.addBusyGuard(() => isListening() || (location.pathname === '/' && (getStore().current?.step ?? 0) > 0));
