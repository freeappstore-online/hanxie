// How loud the microphone's sound is, for showing that it comes in.

/** Quieter than this is nothing at all, in decibels. */
const NOTHING = -60;
const LOUD = -10;
/** Speech stands out from the room by at least this much. */
const ABOVE_ROOM = 9;

export const decibels = (sound: Float32Array) => {
  let sum = 0;
  for (const v of sound) sum += v * v;
  return 10 * Math.log10(sum / sound.length + 1e-12);
};

/** Turns decibels into 0 to 1. The steady noise of the room counts as silence: it is learned from the quietest moments. */
export function scale() {
  let room = -50;
  let last = 0;
  return (db: number, now: number) => {
    const passed = last ? Math.min(1, (now - last) / 1000) : 0;
    last = now;
    room = Math.max(NOTHING, Math.min(db, -32, room + 2 * passed));
    const floor = room + ABOVE_ROOM;
    return Math.max(0, Math.min(1, (db - floor) / (LOUD - floor)));
  };
}

/** Measures what passes through it. The node has to stay between the microphone and what uses it. */
export function meter(ctx: AudioContext) {
  const node = ctx.createAnalyser();
  node.fftSize = 2048;
  const sound = new Float32Array(node.fftSize);
  const toLevel = scale();
  return {
    node,
    level: () => {
      if (ctx.state !== 'running') return 0;
      node.getFloatTimeDomainData(sound);
      return toLevel(decibels(sound), performance.now());
    },
  };
}

export interface Meter { level: () => number; stop: () => void }

/** Measures the microphone beside something else that listens to it. */
export async function openMeter(): Promise<Meter> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const ctx = new AudioContext();
  const { node, level } = meter(ctx);
  ctx.createMediaStreamSource(stream).connect(node);
  return { level, stop: () => { stream.getTracks().forEach((t) => t.stop()); void ctx.close().catch(() => undefined); } };
}
