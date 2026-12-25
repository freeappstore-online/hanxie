// Records the learner's own voice. The recording stays in memory on this device
// and is dropped with the sentence.
export type Recording = { url: string };

let media: { recorder: MediaRecorder; stream: MediaStream } | null = null;
export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
export const isRecording = () => media?.recorder.state === 'recording';

/** Starts recording. `onStop` gets the result, or null when it was cancelled or empty. */
export async function startRecording(onStop: (r: Recording | null) => void): Promise<void> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  const mine = { recorder, stream };
  media = mine;
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    const cancelled = media !== mine;
    if (!cancelled) media = null;
    onStop(cancelled || !chunks.length ? null : { url: URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || 'audio/mp4' })) });
  };
  recorder.start();
  // Nobody needs more than half a minute for one sentence.
  setTimeout(() => { if (media === mine && recorder.state === 'recording') recorder.stop(); }, 30_000);
}

export function stopRecording() {
  if (media?.recorder.state === 'recording') media.recorder.stop();
}

export function cancelRecording() {
  const was = media;
  media = null;
  if (was?.recorder.state === 'recording') was.recorder.stop();
}

let audio: HTMLAudioElement | null = null;
export function stopPlayback() {
  audio?.pause();
  audio = null;
}
export function play(r: Recording): Promise<boolean> {
  stopPlayback();
  const el = new Audio(r.url);
  audio = el;
  return new Promise((resolve) => {
    el.onended = () => resolve(true);
    el.onerror = () => resolve(false);
    el.onpause = () => resolve(false);
    el.play().catch(() => resolve(false));
  });
}
