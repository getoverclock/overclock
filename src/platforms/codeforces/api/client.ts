import { OutsideTextError } from '@/core/features/error-log';

import {
  type AskedBy,
  asWorkOfView,
  CodeforcesRests,
  inBackground,
  isRefusal,
  noteAnswer,
  noteFailure,
  noteNo,
  recentNo,
  restLeftMs,
  untilRested,
} from '../request-pace';
import { asWorkOfTab, waitForTurn } from './turn';
import type { ApiMethod, ApiMethods } from './types';

/** How long Codeforces may take to start its answer. */
const ANSWER_TIMEOUT_MS = 15_000;
/** How long the rest of the answer may take: a long submission history is megabytes on a slow connection. */
const BODY_TIMEOUT_MS = 45_000;

type ApiResponse<T> = { status: 'OK'; result: T } | { status: 'FAILED'; comment?: string };
export type ApiParams = Readonly<Record<string, string | number | boolean>>;

let queue: Promise<unknown> = Promise.resolve();

export interface CallOptions {
  /** Drops a call that still waits. A call that was sent runs to its end, because its answer costs nothing more. */
  readonly signal?: AbortSignal | undefined;
  /** Runs when the first request leaves, so a caller can tell a slow Codeforces from a long queue. */
  readonly onSent?: () => void;
  /** A verdict goes before the other calls of its tab and of all tabs. */
  readonly askedBy: AskedBy;
  /** Runs when the turn of the call has come. When it rejects, the call is not sent and rejects with the same error. */
  readonly beforeSend?: (() => Promise<void>) | undefined;
}

/** The rest of the API began while a call waited for its turn. */
class RestBegan extends Error {}

function addressOf(method: ApiMethod, params: ApiParams): string {
  const query = new URLSearchParams(Object.entries(params).map(([name, value]) => [name, String(value)])).toString();
  return `/api/${method}${query && `?${query}`}`;
}

/** Rejects when Codeforces gave a plain no to the same call a moment ago. Only a press and a verdict ask again. */
function throwRecentNo(address: string, askedBy: AskedBy): void {
  const no = askedBy === 'view' || askedBy === 'background' ? recentNo(address) : undefined;
  if (no) throw new OutsideTextError(no.words ?? `Codeforces answered ${String(no.status)}`);
}

/**
 * Sends one request and notes how it went. `null` when Codeforces is busy or gave no answer that can be read. A plain
 * no, such as a 404 or a call that failed, ends only this call.
 */
async function askOnce(address: string): Promise<{ result: unknown } | null> {
  // The calls of the tab wait behind this one, so a request that never ends would stop them all.
  const limit = new AbortController();
  const stop = (): void => {
    limit.abort();
  };
  let timer = setTimeout(stop, ANSWER_TIMEOUT_MS);
  let response: Response | undefined;
  let body: ApiResponse<unknown> | null = null;
  let isOtherText = false;
  try {
    response = await fetch(address, { credentials: 'omit', signal: limit.signal });
    clearTimeout(timer);
    timer = setTimeout(stop, BODY_TIMEOUT_MS);
    if (!isRefusal(response.status)) body = (await response.json()) as ApiResponse<unknown>;
  } catch (error) {
    // Text where JSON should be is a plain no with a 404. With a 200, or cut off halfway, it is no answer.
    isOtherText = error instanceof Error && error.name === 'SyntaxError';
  } finally {
    clearTimeout(timer);
  }
  if (response && response.status >= 400 && isOtherText) body = { status: 'FAILED' };
  if (!response || !body || (body.status !== 'OK' && /limit exceeded/i.test(body.comment ?? ''))) {
    noteFailure('api', response);
    return null;
  }
  noteAnswer('api');
  if (body.status === 'OK') return { result: body.result };
  const words = body.comment ?? `Codeforces answered ${String(response.status)}`;
  // An internal error of Codeforces can be over in a moment, so it is no answer about the thing asked for.
  if (!/internal error/i.test(words)) noteNo(address, { status: response.status, words });
  throw new OutsideTextError(words);
}

/**
 * Asks once. A call that a person waits for goes once more, after the rest that `request-pace.ts` sets; the others
 * leave it to their next occasion.
 */
async function callInTurn<M extends ApiMethod>(
  method: M,
  params: ApiParams,
  { signal, onSent, askedBy, beforeSend }: CallOptions,
): Promise<ApiMethods[M]> {
  const address = addressOf(method, params);
  let triesLeft = askedBy === 'view' || askedBy === 'press' ? 2 : 1;
  let isFirst = true;
  while (triesLeft > 0) {
    const restsAs = askedBy === 'press' && !isFirst ? 'view' : askedBy;
    const mayRest = restsAs === 'view' || restsAs === 'verdict';
    if (mayRest) await untilRested('api', restsAs, signal);
    try {
      await waitForTurn({
        signal,
        isUrgent: askedBy === 'verdict',
        beforeSend: async () => {
          if (mayRest && restLeftMs('api', restsAs) > 0) throw new RestBegan();
          throwRecentNo(address, askedBy);
          await beforeSend?.();
        },
      });
    } catch (error) {
      if (error instanceof RestBegan) continue;
      throw error;
    }
    if (isFirst) onSent?.();
    isFirst = false;
    triesLeft--;
    const answer = await askOnce(address);
    if (answer) return answer.result as ApiMethods[M];
  }
  throw new CodeforcesRests();
}

/**
 * Calls a Codeforces API method from a page on codeforces.com. The calls of a tab wait in one queue, those for a
 * verdict and the background apart, and all tabs share one limit in the order of `turn.ts`: urgent, visible, hidden.
 */
export function callApi<M extends ApiMethod>(
  method: M,
  params: ApiParams,
  options: CallOptions,
): Promise<ApiMethods[M]> {
  const run = (): Promise<ApiMethods[M]> => callInTurn(method, params, options);
  try {
    throwRecentNo(addressOf(method, params), options.askedBy);
  } catch (error) {
    return Promise.reject(error as Error);
  }
  if (options.askedBy === 'background') {
    const { signal, beforeSend } = options;
    return inBackground(() => asWorkOfTab(run), { signal, beforeSend });
  }
  return asWorkOfTab(() => {
    if (options.askedBy === 'verdict') return run();
    const result = asWorkOfView(() => queue.then(run, run));
    queue = result.catch(() => undefined);
    return result;
  });
}
