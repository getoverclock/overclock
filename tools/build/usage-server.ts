import { TELEMETRY_SERVER } from '../../src/telemetry/server';

/**
 * The host that every lab build sends its usage counts to. It is a name and not a port, so a build holds no address
 * that two runs could share: only the browsers of `pnpm lab usage` map it, each run to its own collector
 * (tools/lab/usage-collector.ts), and it leads nowhere in every other lab browser.
 */
export const LAB_USAGE_HOST = 'usage.localhost';

/** The usage counts server a build sends to. Only the store build sends to the real one. */
export function usageServer(env: NodeJS.ProcessEnv, storeServer = TELEMETRY_SERVER): string {
  if (env.OC_STORE === '1') return storeServer;
  return env.OC_LAB === '1' ? `http://${LAB_USAGE_HOST}` : '';
}
