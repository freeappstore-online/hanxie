import { describe, expect, it } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VOICE, VOICE_MB } from './voice';

describe('speech download', () => {
  it('lists files that exist, each small enough for the store', () => {
    for (const f of VOICE.files) {
      const size = statSync(`public${f.path}`).size;
      expect(size).toBe(f.packed);
      expect(size).toBeLessThan(25 * 1024 * 1024);
      expect(gunzipSync(readFileSync(`public${f.path}`)).length).toBe(f.raw);
    }
    expect(VOICE_MB).toBeGreaterThan(20);
    expect(VOICE_MB).toBeLessThan(30);
  });
});
