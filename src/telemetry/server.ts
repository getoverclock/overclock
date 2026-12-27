/**
 * The telemetry server (repo `overclock-telemetry`). While it is empty nothing is sent and everything else
 * works. Only the store build sends: `usageServer()` in `tools/build/usage-server.ts` puts the address into the build.
 */
export const TELEMETRY_SERVER = 'https://counts.overclock.page';

/** The server this build sends to; empty in a build that sends nothing. */
export const sendingServer = (): string => import.meta.env.OC_USAGE_SERVER ?? '';
