import { expect, it } from 'vitest';
import { PARTS, familyOf, fontsFor } from './fonts';

it('leaves the standard font alone, also when a choice is gone', () => {
  expect(familyOf('zh', 'standard')).toBeUndefined();
  expect(familyOf('zh', 'gone')).toBeUndefined();
  expect(familyOf('en', 'phone')).toBe('system-ui, sans-serif');
});

it('offers the standard font first, and every other one has a family', () => {
  for (const { key } of PARTS) {
    const [first, ...others] = fontsFor(key);
    expect(first.value).toBe('standard');
    expect(others.every((f) => f.css)).toBe(true);
  }
});
