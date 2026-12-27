// @vitest-environment node
import type { BrowserContext } from 'playwright';
import { describe, expect, it } from 'vitest';

import { openCoveragePage } from './coverage';
import { inventoryPage } from './inventory';
import { leaksVerdict } from './leaks';

/** A browser whose mirror answers every page with `status`. */
function browserAnswering(status: number): BrowserContext {
  const page = {
    goto: () => Promise.resolve({ status: () => status }),
    waitForLoadState: () => Promise.resolve(),
    waitForTimeout: () => Promise.resolve(),
    evaluate: () => Promise.resolve([]),
    close: () => Promise.resolve(),
  };
  return { newPage: () => Promise.resolve(page) } as unknown as BrowserContext;
}

describe('a page that the mirror does not have', () => {
  it.each([404, 502])('fails the inventory with its path on %i', async (status) => {
    await expect(inventoryPage(browserAnswering(status), '/profile/nobody')).rejects.toThrow(
      `the mirror answered ${String(status)} for /profile/nobody`,
    );
    await expect(inventoryPage(browserAnswering(200), '/profile/nobody')).resolves.toEqual([]);
  });

  it.each([404, 502])('fails the coverage without a build with its path on %i', async (status) => {
    await expect(openCoveragePage(browserAnswering(status), '/profile/nobody', null)).rejects.toThrow(
      `the mirror answered ${String(status)} for /profile/nobody`,
    );
  });
});

describe('leaksVerdict', () => {
  it('fails a run with a failed page and gives the reason', () => {
    expect(leaksVerdict({ home: 'no answer' })).toEqual({ ok: false, failed: { home: 'no answer' } });
    expect(leaksVerdict({}).ok).toBe(true);
  });
});
