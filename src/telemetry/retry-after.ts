/** A wrong header must not stop the counts for good; the server asks for a day at most. */
const MAX_WAIT_MS = 48 * 60 * 60 * 1000;

/** The wait a `Retry-After` header asks for, in ms: seconds or an HTTP date. 0 without a usable header. */
export function retryAfterMs(header: string | null, now: number): number {
  const value = header?.trim();
  if (!value) return 0;
  const wait = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isFinite(wait) ? Math.min(MAX_WAIT_MS, Math.max(0, wait)) : 0;
}
