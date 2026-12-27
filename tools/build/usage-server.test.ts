import { describe, expect, it } from 'vitest';

import { TELEMETRY_SERVER } from '../../src/telemetry/server';
import { usageServer } from './usage-server';

const REAL = 'https://real.example';

describe('usageServer', () => {
  it('gives the real server to the store build only', () => {
    expect(usageServer({ OC_STORE: '1' }, REAL)).toBe(REAL);
    expect(usageServer({}, REAL)).toBe('');
  });

  it('gives a lab build a name on this machine without a port, so no two runs share one', () => {
    expect(usageServer({ OC_LAB: '1' }, REAL)).toBe('http://usage.localhost');
  });

  it('sends to an own name, because a workers.dev address shows the name of the account', () => {
    expect(new URL(TELEMETRY_SERVER).hostname).toMatch(/\.overclock\.page$/);
  });
});
