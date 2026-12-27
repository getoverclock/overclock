import { updateStoredValue } from '@/core/storage/stored-value';

import { fetchNow } from './request-pace';
import { STORAGE_KEYS } from './storage-keys';

/** Codeforces restricts an account that opens about 100 submissions in one hour, so Overclock stops well below that. */
export const SUBMISSION_READS_PER_HOUR = 40;
const HOUR_MS = 3_600_000;

export class SubmissionReadLimitError extends Error {
  constructor(waitMinutes: number) {
    super(
      `You opened ${SUBMISSION_READS_PER_HOUR} submissions in the last hour. Codeforces restricts accounts that open too many, so Overclock pauses here for ${waitMinutes} min.`,
    );
  }
}

/** Codeforces answered without the submission data: a rate limit page, a sign in redirect or a check page. */
export class SubmissionDataUnavailableError extends Error {
  constructor(message = 'Could not load the test. Codeforces did not answer; open the submission page or try again.') {
    super(message);
  }
}

/** The submission data in a Codeforces answer; throws SubmissionDataUnavailableError for anything else. */
export function parseSubmissionData(
  ok: boolean,
  contentType: string | null,
  text: string,
): Record<string, string | undefined> {
  // Only an HTML page is refused by its type: the header Codeforces sends with good JSON is not documented.
  if (!ok || contentType?.includes('html')) throw new SubmissionDataUnavailableError();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SubmissionDataUnavailableError();
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new SubmissionDataUnavailableError();
  return data as Record<string, string | undefined>;
}

/** The reads of the last hour, and the minutes to wait when they already fill the hourly allowance (0 when a read is allowed). */
export function submissionReadAllowance(
  reads: readonly number[],
  now: number,
): { recent: number[]; waitMinutes: number } {
  // A time ahead of now comes from before the clock was set back.
  const recent = reads.filter((at) => at <= now && now - at < HOUR_MS);
  const oldest = recent[0];
  const full = recent.length >= SUBMISSION_READS_PER_HOUR && oldest !== undefined;
  return { recent, waitMinutes: full ? Math.ceil((oldest + HOUR_MS - now) / 60_000) : 0 };
}

/** Whether Codeforces holds exactly `code` for a submission; `null` when its code cannot be read. */
export async function isCodeOfSubmission(submissionId: string, code: string): Promise<boolean | null> {
  try {
    const { source } = await readSubmissionData(submissionId);
    // Spaces are left out, because nobody promises that Codeforces keeps the ends of lines.
    return source === undefined ? null : source.replace(/\s+/g, '') === code.replace(/\s+/g, '');
  } catch {
    return null;
  }
}

/** What Codeforces returns for one submission: its `source` and, for the author, the tests as `input#1`, `answer#1`... */
export async function readSubmissionData(submissionId: string): Promise<Record<string, string | undefined>> {
  let waitMinutes = 0;
  await updateStoredValue<number[]>(STORAGE_KEYS.submissionReads, (reads = []) => {
    // Asked for under the lock: a read that another tab has just stored must not lie ahead of it.
    const now = Date.now();
    const allowance = submissionReadAllowance(reads, now);
    waitMinutes = allowance.waitMinutes;
    return waitMinutes ? allowance.recent : [...allowance.recent, now];
  });
  if (waitMinutes) throw new SubmissionReadLimitError(waitMinutes);
  const csrf = document.querySelector<HTMLMetaElement>('meta[name="X-Csrf-Token"]')?.content ?? '';
  const response = await fetchNow('/data/submitSource', {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-Csrf-Token': csrf },
    body: new URLSearchParams({ submissionId, csrf_token: csrf }),
    signal: AbortSignal.timeout(30_000),
  });
  return parseSubmissionData(response.ok, response.headers.get('content-type'), await response.text());
}
