/**
 * The remote flags file: a short list of features and settings that a version of Overclock switches off (D131). It
 * holds names and one plain sentence, never code, markup, selectors or addresses. A file that breaks one rule is
 * refused as a whole, so a bad file switches nothing.
 */
export const FLAGS_KEY = 'remoteFlags';

export const MAX_FLAGS_BYTES = 4096;
export const MAX_NOTICE_LENGTH = 160;

/** Draws every page as Classic, with the saved theme kept. */
export const SKIN_FLAG = 'skin';
/** Everything off, as with a pause that the person cannot end. */
export const ALL_FLAG = 'all';
export const featureFlag = (name: string): string => `feature:${name}`;
export const adapterFlag = (name: string): string => `adapter:${name}`;
export const settingFlag = (key: string): string => `setting:${key}`;

interface FlagRule {
  readonly off: readonly string[];
  /** The last version the rule is for; null is every version. */
  readonly upTo: string | null;
}

export interface FlagsFile {
  readonly notice: string;
  readonly rules: readonly FlagRule[];
}

/** What extension storage keeps: when the file was last asked for, and the last good file. */
export interface StoredFlags {
  readonly askedAt: number;
  readonly file: FlagsFile | null;
}

const VERSION = /^\d{1,5}(?:\.\d{1,5}){0,3}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseRule(value: unknown, isKnown: (name: string) => boolean): FlagRule | null {
  if (!isRecord(value) || !Array.isArray(value.off)) return null;
  const { off, upTo = null } = value;
  if (!off.every((name) => typeof name === 'string')) return null;
  if (upTo !== null && (typeof upTo !== 'string' || !VERSION.test(upTo))) return null;
  return { off: [...new Set(off.filter(isKnown))], upTo };
}

/**
 * The file in `text`, or null for one to refuse. Names that this version does not know are dropped, since a file is
 * written for newer and older versions too.
 */
export function parseFlags(text: string, isKnown: (name: string) => boolean): FlagsFile | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(json) || json.v !== 1 || !Array.isArray(json.rules)) return null;
  const { notice = '' } = json;
  if (typeof notice !== 'string' || notice.length > MAX_NOTICE_LENGTH) return null;
  const rules = json.rules.map((rule) => parseRule(rule, isKnown));
  return rules.every((rule) => rule !== null) ? { notice: notice.trim(), rules } : null;
}

/** True when `version` is `last` or older. Missing parts count as 0, as in Chrome. */
export function isUpTo(version: string, last: string): boolean {
  const [a, b] = [version.split('.').map(Number), last.split('.').map(Number)];
  for (let part = 0; part < Math.max(a.length, b.length); part++) {
    const difference = (a[part] ?? 0) - (b[part] ?? 0);
    if (difference !== 0) return difference < 0;
  }
  return true;
}

/** What is switched off in one version, and what the popup says about it. */
export interface SwitchedOff {
  readonly off: ReadonlySet<string>;
  readonly notice: string;
}

export const NOTHING_OFF: SwitchedOff = { off: new Set(), notice: '' };

/** What `stored` switches off in `version`. The notice belongs to a rule, so without one there is none. */
export function switchedOffIn(stored: unknown, version: string): SwitchedOff {
  const file = isRecord(stored) ? (stored as Partial<StoredFlags>).file : null;
  if (!file) return NOTHING_OFF;
  const off = file.rules.flatMap((rule) => (rule.upTo === null || isUpTo(version, rule.upTo) ? rule.off : []));
  return off.length > 0 ? { off: new Set(off), notice: file.notice } : NOTHING_OFF;
}
