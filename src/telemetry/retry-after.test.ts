import { expect, it } from 'vitest';

import { retryAfterMs } from './retry-after';

const NOW = Date.UTC(2027, 1, 1);

it.each([
  [null, 0],
  ['', 0],
  ['soon', 0],
  ['120', 120_000],
  ['99999999', 172_800_000],
  ['Mon, 01 Feb 2027 01:00:00 GMT', 3_600_000],
  ['Sun, 31 Jan 2027 00:00:00 GMT', 0],
])('reads Retry-After %s as %i ms', (header, wait) => {
  expect(retryAfterMs(header, NOW)).toBe(wait);
});
