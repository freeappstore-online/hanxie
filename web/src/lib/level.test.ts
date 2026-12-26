import { describe, expect, it } from 'vitest';
import { decibels, scale } from './level';

const tone = (size: number) => Float32Array.from({ length: 2048 }, (_, i) => size * Math.sin(i / 5));
/** The level after hearing each sound for a while, ten times a second. */
const hear = (...parts: [number, number][]) => {
  const level = scale();
  let now = 1000;
  return parts.map(([size, seconds]) => {
    let last = 0;
    for (let i = 0; i < seconds * 10; i++) last = level(decibels(tone(size)), now += 100);
    return last;
  });
};

describe('level', () => {
  it('is nothing in silence and grows with the voice', () => {
    const [silence, soft, loud] = hear([0, 2], [0.02, 0.3], [0.25, 0.3]);
    expect(silence).toBe(0);
    expect(soft).toBeGreaterThan(0.1);
    expect(loud).toBeGreaterThan(soft + 0.2);
    expect(loud).toBeLessThanOrEqual(1);
  });
  it('shows a voice at once, with no silence before it', () => {
    expect(hear([0.1, 0.1])[0]).toBeGreaterThan(0.4);
  });
  it('takes the steady noise of a room for silence, and still shows speech over it', () => {
    const [room, voice] = hear([0.012, 10], [0.15, 0.5]);
    expect(room).toBe(0);
    expect(voice).toBeGreaterThan(0.4);
  });
  it('keeps moving through a long sentence', () => {
    expect(hear([0.001, 1], [0.1, 6])[1]).toBeGreaterThan(0.25);
  });
});
