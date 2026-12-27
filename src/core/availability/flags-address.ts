/**
 * Where the remote flags file is (docs/release/flags.md). Empty: nothing is fetched and no flag applies. The
 * host must send `Access-Control-Allow-Origin: *`.
 */
export const FLAGS_ADDRESS = 'https://overclock.page/flags.json';

/**
 * `address` when Overclock may ask it for the flags, else null. Codeforces gets no such request, and a plain http
 * address could be changed on the way; only a development build may use this machine.
 */
export function usableFlagsAddress(address: string): string | null {
  if (!URL.canParse(address)) return null;
  const { protocol, hostname, username, password } = new URL(address);
  if (username || password || /(^|\.)codeforces\.(com|org)$/.test(hostname)) return null;
  // Inside the condition, so that a store build does not hold the names of this machine (release:verify).
  if (import.meta.env.DEV && protocol === 'http:' && (hostname === '127.0.0.1' || hostname.endsWith('.localhost')))
    return address;
  return protocol === 'https:' ? address : null;
}

/** The address of the flags file of this build, or null when it has none. */
export function flagsAddress(): string | null {
  // Lab builds name a host that only the lab leads anywhere (tools/build/flags-address.ts).
  return usableFlagsAddress(import.meta.env.OC_FLAGS_ADDRESS ?? FLAGS_ADDRESS);
}
