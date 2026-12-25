import { startPwa } from '@freeappstore/sdk/pwa';
import { getStore } from '../lib/progress';
import { isRecording } from '../lib/recorder';

export const pwa = startPwa({ enabled: import.meta.env.PROD });
// An update waits while a sentence is half written or a recording runs.
pwa.addBusyGuard(() => isRecording() || (location.pathname === '/' && (getStore().current?.step ?? 0) > 0));
