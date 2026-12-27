import { OutsideTextError } from '@/core/features/error-log';

/** One kind of error in a ping. The server checks the same limits. */
export interface ErrorReport {
  /** The feature that failed, or `background`, `popup`, `unknown`. */
  readonly f: string;
  /** Error name, letters only. */
  readonly n: string;
  /** Scrubbed message. */
  readonly m: string;
  /** Up to 3 places in Overclock's own files, `file:line:column`. */
  readonly at: readonly string[];
  /** Times seen since the last ping. */
  readonly k: number;
}

const MAX_KINDS = 10;
const MAX_TIMES = 20;
const MAX_FRAMES = 3;
const MAX_MESSAGE = 80;
const MAX_NAME = 40;

/**
 * Removes what an error message may quote. The cut at the first quote comes first: a parse error quotes its input
 * after it, and the later steps would leave parts of that input.
 */
export function scrubMessage(message: string): string {
  return message
    .replace(/["'`\u2018\u2019\u201c\u201d].*$/s, '')
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S*/gi, '')
    .replace(/\d{3,}/g, '#')
    .replace(/[^A-Za-z0-9 .,:()_#-]/g, '')
    .slice(0, MAX_MESSAGE)
    .trim();
}

/** The places of a stack in the files under `packageUrl`; null when the error did not start in one of them. */
function ownFrames(stack: string, packageUrl: string): string[] | null {
  const frames = stack
    .split('\n')
    .filter((line) => /^\s*at /.test(line) && !line.includes('<anonymous>'))
    .map((line) => /([^\s(]+):(\d+):(\d+)\)?$/.exec(line));
  if (!frames[0]?.[1]?.startsWith(packageUrl)) return null;
  return frames.flatMap((frame) => {
    const [, url, line, column] = frame ?? [];
    if (!url?.startsWith(packageUrl)) return [];
    const place = `${url.slice(packageUrl.length).split(/[?#]/, 1)[0] ?? ''}:${line ?? ''}:${column ?? ''}`;
    return /^[\w./-]{1,80}:\d{1,7}:\d{1,7}$/.test(place) ? [place] : [];
  });
}

/** The report of `error`, or null when it did not start in a file of the extension at `packageUrl`. */
export function errorReport(source: string, error: unknown, packageUrl: string): ErrorReport | null {
  if (!(error instanceof Error)) return null;
  const at = ownFrames(error.stack ?? '', packageUrl);
  if (!at) return null;
  return {
    f: /^[A-Za-z][A-Za-z-]{0,39}$/.test(source) ? source : 'unknown',
    n: error.name.replace(/[^A-Za-z]/g, '').slice(0, MAX_NAME),
    m: error instanceof OutsideTextError ? '' : scrubMessage(error.message),
    at: at.slice(0, MAX_FRAMES),
    k: 1,
  };
}

const kindOf = ({ f, n, m, at }: ErrorReport): string => JSON.stringify([f, n, m, at]);

/** Adds reports to a list: equal ones share one entry, a new kind is dropped once the list is full. */
export function addErrors(known: readonly ErrorReport[], added: readonly ErrorReport[]): ErrorReport[] {
  const list = [...known];
  for (const report of added) {
    const at = list.findIndex((entry) => kindOf(entry) === kindOf(report));
    const entry = list[at];
    if (entry) list[at] = { ...entry, k: Math.min(MAX_TIMES, entry.k + report.k) };
    else if (list.length < MAX_KINDS) list.push(report);
  }
  return list;
}

/** What is left of `known` after a ping carried `sent`: errors seen while it was on its way stay for the next one. */
export function withoutSent(known: readonly ErrorReport[], sent: readonly ErrorReport[]): ErrorReport[] {
  const times = new Map(sent.map((report) => [kindOf(report), report.k]));
  return known.flatMap((report) => {
    const k = report.k - (times.get(kindOf(report)) ?? 0);
    return k > 0 ? [{ ...report, k }] : [];
  });
}
