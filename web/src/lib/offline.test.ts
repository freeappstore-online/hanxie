import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { OFFLINE_FILES, missingFiles } from './offline';

describe('offline files', () => {
  it('asks only for what is not kept yet', () => {
    expect(missingFiles([])).toHaveLength(OFFLINE_FILES.length);
    expect(missingFiles(OFFLINE_FILES.map((p) => `https://example.com${p}`))).toEqual([]);
    expect(missingFiles(['https://example.com/a'], ['/a', '/b'])).toEqual(['/b']);
  });
  it('names files that exist', () => {
    expect(OFFLINE_FILES.filter((p) => !existsSync(`public${p}`))).toEqual([]);
  });
});
