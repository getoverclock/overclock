/**
 * A backup of what a person made in Overclock, as one JSON file: notes, practice timers and retry days, unsent
 * drafts, kept tests, their own themes, the posts they saw on home and the settings. Caches and anything Overclock
 * can work out again stay out, and so do unposted comments, which stay on this computer and end after 30 days. Chrome erases an
 * extension's storage when it is removed, so this file is how the data moves to a new profile or computer.
 */
import { browser } from 'wxt/browser';

import {
  countFileSettings,
  getSavedSettings,
  saveSettings,
  type Settings,
  settingsThatDiffer,
  withRenamedSettings,
} from '@/settings/settings';
import { isSavedUserThemeValid, MAX_USER_THEMES, USER_THEMES_KEY } from '@/themes/user-themes';

import { type NoteReview, reviewedAt, wasForgotten } from './notes/saved-notes';
import { isPracticeChoice, type PracticeChoice } from './practice/practice-choices';
import { joinSeenPosts, seenPostsOf } from './seen-posts';
import { STORAGE_KEYS } from './storage-keys';

const FORMAT = 'overclock-backup';
/** Raise it when a kind of record or its shape changes: an older version then refuses the file and says why. */
const VERSION = 1;

/**
 * What an import accepts, far above what a person makes: a file past any of these is refused whole. Without them one
 * file could fill the disk or keep every page busy, because each page reads the notes.
 */
export const IMPORT_LIMITS = {
  /** Drafts stay for good: 3,000 problems with 2.5 KB of code each make a file of about 10 MB. */
  fileBytes: 60 * 1024 * 1024,
  /** Records of one kind; Codeforces has about 12,000 problems. */
  records: 20_000,
  /** Characters of one note, draft or test. */
  textLength: 200_000,
  /** Objects inside each other; a theme file, the deepest record, has about 8. */
  nesting: 32,
} as const;
const FILE_TOO_LARGE = `This file is too large for an Overclock backup: the limit is ${String(IMPORT_LIMITS.fileBytes / 1024 / 1024)} MB. Nothing was imported.`;

/** The kinds of record a backup carries, by the start of their storage key. */
const RECORD_KINDS = {
  notes: STORAGE_KEYS.note(''),
  timers: 'timer:',
  drafts: STORAGE_KEYS.draft(''),
  keptTests: STORAGE_KEYS.keptTests(''),
} as const;
type RecordKind = keyof typeof RECORD_KINDS | 'themes' | 'noteReviews' | 'seenPosts' | 'practiceChoices';

export interface Backup {
  readonly format: typeof FORMAT;
  readonly version: typeof VERSION;
  readonly exportedAt: string;
  readonly extensionVersion: string;
  readonly settings: Partial<Settings>;
  readonly data: Readonly<Record<string, unknown>>;
}

interface ReadBackup extends Backup {
  /** Entries of the file that no reader of this version could use. */
  readonly skipped: number;
}

/**
 * What an import added, by kind, how many entries of the file it could not read, and what became of the settings:
 * 'same' when the file would change none.
 */
export type ImportCounts = Readonly<Record<RecordKind, number>> & {
  readonly skipped: number;
  readonly settings: 'same' | 'kept' | 'taken';
};

/** Asks the person whether `changes`, from the file, may replace the same settings of `saved`. */
export type AskForSettings = (saved: Settings, changes: Partial<Settings>) => Promise<boolean>;

/** What follows a record's prefix: a problem key, or the name of a page's own draft. It becomes part of a link. */
const RECORD_NAME = /^[\w-]{1,40}$/;
/** A timer also names its account. */
const TIMER_NAME = /^[\w-]{1,40}(?::[\w.-]{0,40})?$/;
/** A draft also names its person, whose handle can hold a dot. A draft of version 1 or 2 does not. */
const DRAFT_NAME = /^[\w-]{1,40}(?:@[\w.-]{0,40})?$/;
const NAMES_WITH_HANDLE: Partial<Record<RecordKind, RegExp>> = { timers: TIMER_NAME, drafts: DRAFT_NAME };

function kindOf(key: string): RecordKind | null {
  if (key === USER_THEMES_KEY) return 'themes';
  if (key === STORAGE_KEYS.noteReviews) return 'noteReviews';
  if (key === STORAGE_KEYS.seenPosts) return 'seenPosts';
  if (key === STORAGE_KEYS.practiceChoices) return 'practiceChoices';
  for (const [kind, prefix] of Object.entries(RECORD_KINDS) as [RecordKind, string][]) {
    if (!key.startsWith(prefix)) continue;
    const name = NAMES_WITH_HANDLE[kind] ?? RECORD_NAME;
    return name.test(key.slice(prefix.length)) ? kind : null;
  }
  return null;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isOptional = (value: unknown, type: 'number' | 'boolean'): boolean =>
  value === undefined || typeof value === type;

const isNoteReview = (value: unknown): value is NoteReview =>
  Number.isFinite(value) || (isObject(value) && value.forgot === true && Number.isFinite(value.at));

/** True when no object or list in `value` is deeper than the limit. Without recursion, which hostile depth would overflow. */
function isShallow(value: unknown): boolean {
  let level = [value];
  for (let depth = 0; level.length > 0; depth++) {
    if (depth > IMPORT_LIMITS.nesting) return false;
    level = level.flatMap((item): unknown[] =>
      typeof item === 'object' && item !== null ? Object.values(item).filter((child) => typeof child === 'object') : [],
    );
  }
  return true;
}

const LIMITED_KINDS: Partial<Record<RecordKind, string>> = {
  notes: 'notes',
  timers: 'timers',
  drafts: 'drafts',
  keptTests: 'kept test lists',
  practiceChoices: 'practice plans',
};

/** Throws an error a person can act on when the records pass a limit. */
function refuseOversized(data: Readonly<Record<string, unknown>>): void {
  const counts = new Map<RecordKind, number>();
  const refuseLong = (what: string, ...texts: unknown[]): void => {
    if (texts.some((text) => typeof text === 'string' && text.length > IMPORT_LIMITS.textLength)) {
      const limit = IMPORT_LIMITS.textLength.toLocaleString('en');
      throw new Error(`The ${what} is longer than ${limit} characters. Nothing was imported.`);
    }
  };
  for (const [key, value] of Object.entries(data)) {
    const kind = kindOf(key);
    if (!kind) continue;
    const count = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, count);
    const isList = (kind === 'noteReviews' || kind === 'practiceChoices') && isObject(value);
    if (count > IMPORT_LIMITS.records || (isList && Object.keys(value).length > IMPORT_LIMITS.records)) {
      const limit = IMPORT_LIMITS.records.toLocaleString('en');
      throw new Error(
        `This file has more than ${limit} ${LIMITED_KINDS[kind] ?? 'note reviews'}. Nothing was imported.`,
      );
    }
    if (kind === 'notes' && isObject(value)) refuseLong(`note ${key.slice(5, 25)}`, value.text, value.name);
    if (kind === 'drafts' && isObject(value)) refuseLong(`draft ${key.slice(6, 26)}`, value.code);
    if (kind === 'keptTests' && Array.isArray(value)) {
      if (value.length > IMPORT_LIMITS.records)
        throw new Error('This file has too many kept tests. Nothing was imported.');
      for (const test of value as unknown[]) {
        if (isObject(test)) refuseLong(`kept test of ${key.slice(5, 25)}`, test.input, test.answer, test.from);
      }
    }
  }
}

/** `record` with a save time that is not ahead of `now`: one from the future would win over every later edit. */
const savedByNow = (record: Record<string, unknown>, now: number): Record<string, unknown> =>
  typeof record.t === 'number' && record.t > now ? { ...record, t: now } : record;

/** The record as an import may write it, or null when it lacks the shape the readers of its kind rely on. */
function recordWithReaderShape(kind: RecordKind, value: unknown, now: number): unknown {
  switch (kind) {
    case 'notes':
      return isObject(value) && typeof value.text === 'string' && isOptional(value.t, 'number')
        ? savedByNow(value, now)
        : null;
    case 'drafts':
      return isObject(value) && typeof value.code === 'string' && typeof value.t === 'number'
        ? savedByNow(value, now)
        : null;
    case 'timers':
      return isObject(value) &&
        Number.isFinite(value.spent) &&
        (value.since === null || isOptional(value.since, 'number')) &&
        isOptional(value.done, 'boolean') &&
        isOptional(value.solvedIn, 'number')
        ? value
        : null;
    case 'keptTests':
      return Array.isArray(value) &&
        value.every(
          (test: unknown) =>
            isObject(test) &&
            typeof test.input === 'string' &&
            typeof test.answer === 'string' &&
            typeof test.test === 'number' &&
            ['string', 'number'].includes(typeof test.from),
        )
        ? value
        : null;
    case 'themes': {
      if (!isObject(value)) return null;
      const themes = Object.entries(value).filter(([id, file]) => isSavedUserThemeValid(id, file));
      return themes.length ? Object.fromEntries(themes.slice(0, MAX_USER_THEMES)) : null;
    }
    case 'noteReviews': {
      if (!isObject(value)) return null;
      const reviews = Object.entries(value).flatMap(([key, review]): [string, NoteReview][] => {
        if (!RECORD_NAME.test(key) || !isNoteReview(review)) return [];
        const at = Math.min(reviewedAt(review), now);
        return [[key, wasForgotten(review) ? { at, forgot: true } : at]];
      });
      return reviews.length ? Object.fromEntries(reviews) : null;
    }
    case 'seenPosts': {
      const visits = seenPostsOf(value);
      return visits.ids.length ? { ...visits, at: Math.min(visits.at, now) } : null;
    }
    case 'practiceChoices': {
      if (!isObject(value)) return null;
      const choices = Object.entries(value).flatMap(([key, choice]): [string, PracticeChoice][] => {
        if (!RECORD_NAME.test(key) || !isPracticeChoice(choice)) return [];
        const at = Math.min(choice.at, now);
        return [[key, choice.retryOn ? { at, retryOn: choice.retryOn } : { at }]];
      });
      return choices.length ? Object.fromEntries(choices) : null;
    }
  }
}

/** The records of `local` a backup carries. */
export function buildBackup(
  local: Readonly<Record<string, unknown>>,
  settings: Partial<Settings>,
  extensionVersion: string,
  now: Date,
): Backup {
  const data = Object.fromEntries(Object.entries(local).filter(([key]) => kindOf(key) !== null));
  return { format: FORMAT, version: VERSION, exportedAt: now.toISOString(), extensionVersion, settings, data };
}

const NOTHING_TO_READ = 'This file holds nothing that Overclock can read. Nothing was imported.';

/** How many entries of `value` are missing in `record`, what an import takes of it. An empty list lost nothing. */
function skippedOf(kind: RecordKind | null, value: unknown, record: unknown): number {
  if (kind === 'themes' && isObject(value))
    return Object.entries(value).filter(([id, file]) => !isSavedUserThemeValid(id, file)).length;
  if ((kind === 'noteReviews' || kind === 'practiceChoices') && isObject(value))
    return Object.keys(value).length - Object.keys(record ?? {}).length;
  const hasNoPosts = kind === 'seenPosts' && isObject(value) && Array.isArray(value.ids) && !value.ids.length;
  return record || hasNoPosts ? 0 : 1;
}

/**
 * Reads a backup file, or throws an error a person can act on. Records of unknown kinds or of a shape their readers
 * cannot use are dropped; a file past one of the `IMPORT_LIMITS` is refused.
 */
export function parseBackup(text: string, now = Date.now()): ReadBackup {
  if (new Blob([text]).size > IMPORT_LIMITS.fileBytes) throw new Error(FILE_TOO_LARGE);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This file is not an Overclock backup: it is not JSON.');
  }
  if (!isObject(parsed) || parsed.format !== FORMAT) throw new Error('This file is not an Overclock backup.');
  if (parsed.version !== VERSION) {
    throw new Error('This backup comes from a newer Overclock. Update Overclock, then import it again.');
  }
  if (!isShallow(parsed))
    throw new Error('This file is nested too deeply for an Overclock backup. Nothing was imported.');
  const data = isObject(parsed.data) ? parsed.data : {};
  refuseOversized(data);
  const settings = isObject(parsed.settings) ? withRenamedSettings(parsed.settings) : {};
  const { readable, unreadable } = countFileSettings(settings);
  const brokenParts = [parsed.settings, parsed.data].filter((part) => part !== undefined && !isObject(part));
  let skipped = unreadable + brokenParts.length;
  const records = Object.entries(data).flatMap(([key, value]): [string, unknown][] => {
    const kind = kindOf(key);
    const record = kind && recordWithReaderShape(kind, value, now);
    skipped += skippedOf(kind, value, record);
    return record ? [[key, record]] : [];
  });
  const holdsSomething = skipped > 0 || Object.keys(settings).length > 0;
  if (!readable && !records.length && holdsSomething) throw new Error(NOTHING_TO_READ);
  return {
    format: FORMAT,
    version: VERSION,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    extensionVersion: typeof parsed.extensionVersion === 'string' ? parsed.extensionVersion : '',
    settings,
    data: Object.fromEntries(records),
    skipped,
  };
}

const savedAt = (value: unknown): number => (isObject(value) && typeof value.t === 'number' ? value.t : 0);
const timeSpent = (value: unknown): number =>
  isObject(value) ? (value.done ? Infinity : typeof value.spent === 'number' ? value.spent : 0) : 0;

const reviewTime = (review: unknown): number => (isNoteReview(review) ? reviewedAt(review) : 0);

/** The reviews of `incoming` that are later than the ones in `here`. */
const laterReviews = (here: Record<string, unknown>, incoming: Record<string, unknown>): [string, unknown][] =>
  Object.entries(incoming).filter(([key, review]) => reviewTime(review) > reviewTime(here[key]));

const chosenAt = (choice: unknown): number => (isPracticeChoice(choice) ? choice.at : 0);

/** The choices of `incoming` that are later than the ones in `here`. */
const laterChoices = (here: Record<string, unknown>, incoming: Record<string, unknown>): [string, unknown][] =>
  Object.entries(incoming).filter(([key, choice]) => chosenAt(choice) > chosenAt(here[key]));

/** The record to keep when this browser and the backup both have one, or null to keep this browser's. */
function mergeRecord(kind: RecordKind, here: unknown, incoming: unknown): unknown {
  switch (kind) {
    case 'notes':
    case 'drafts':
      return savedAt(incoming) > savedAt(here) ? incoming : null;
    case 'timers':
      return timeSpent(incoming) > timeSpent(here) ? incoming : null;
    case 'keptTests': {
      if (!Array.isArray(here) || !Array.isArray(incoming)) return null;
      const inputs = new Set(here.map((test: unknown) => (isObject(test) ? test.input : undefined)));
      const added = incoming.filter((test: unknown) => isObject(test) && !inputs.has(test.input));
      return added.length ? [...(here as unknown[]), ...(added as unknown[])] : null;
    }
    case 'themes': {
      if (!isObject(here) || !isObject(incoming)) return null;
      const room = MAX_USER_THEMES - Object.keys(here).length;
      const added = Object.entries(incoming).filter(([id]) => !(id in here));
      return added.length && room > 0 ? { ...here, ...Object.fromEntries(added.slice(0, room)) } : null;
    }
    case 'noteReviews': {
      if (!isObject(here) || !isObject(incoming)) return null;
      const later = laterReviews(here, incoming);
      return later.length ? { ...here, ...Object.fromEntries(later) } : null;
    }
    case 'seenPosts':
      return joinSeenPosts(here, incoming);
    case 'practiceChoices': {
      if (!isObject(here) || !isObject(incoming)) return null;
      const later = laterChoices(here, incoming);
      return later.length ? { ...here, ...Object.fromEntries(later) } : null;
    }
  }
}

/** The writes that bring the backup's records into `local`. Nothing is deleted, and a newer copy here is kept. */
export function mergeBackup(
  local: Readonly<Record<string, unknown>>,
  backup: Backup,
): { writes: Record<string, unknown>; counts: Record<RecordKind, number> } {
  const writes: Record<string, unknown> = {};
  const counts: Record<RecordKind, number> = {
    notes: 0,
    timers: 0,
    drafts: 0,
    keptTests: 0,
    themes: 0,
    noteReviews: 0,
    seenPosts: 0,
    practiceChoices: 0,
  };
  for (const [key, incoming] of Object.entries(backup.data)) {
    const kind = kindOf(key);
    if (!kind) continue;
    const write = key in local ? mergeRecord(kind, local[key], incoming) : incoming;
    if (write === null) continue;
    writes[key] = write;
    if (kind === 'noteReviews' && isObject(incoming)) {
      const here = local[key];
      counts.noteReviews = laterReviews(isObject(here) ? here : {}, incoming).length;
      continue;
    }
    if (kind === 'practiceChoices' && isObject(incoming)) {
      const here = local[key];
      counts.practiceChoices = laterChoices(isObject(here) ? here : {}, incoming).length;
      continue;
    }
    counts[kind] +=
      kind === 'themes' && isObject(write) && isObject(local[key])
        ? Object.keys(write).length - Object.keys(local[key]).length
        : kind === 'themes' && isObject(write)
          ? Object.keys(write).length
          : 1;
  }
  return { writes, counts };
}

/** The backup file's name and text, for a download. */
export async function exportBackup(now = new Date()): Promise<{ fileName: string; text: string }> {
  const [local, settings] = await Promise.all([browser.storage.local.get(null), getSavedSettings()]);
  const backup = buildBackup(local, settings, browser.runtime.getManifest().version, now);
  const day = now.toISOString().slice(0, 10);
  return { fileName: `overclock-backup-${day}.json`, text: `${JSON.stringify(backup, null, 2)}\n` };
}

/** Imports a file a person picked, which is not read at all when it is too large. */
export async function importBackupFile(file: File, askForSettings: AskForSettings): Promise<ImportCounts> {
  if (file.size > IMPORT_LIMITS.fileBytes) throw new Error(FILE_TOO_LARGE);
  return importBackup(await file.text(), askForSettings);
}

/**
 * Adds a backup's records to this browser, and its settings when the person agrees: all of it, or nothing when a part
 * fails. Nothing is written before the answer.
 */
export async function importBackup(text: string, askForSettings: AskForSettings): Promise<ImportCounts> {
  const backup = parseBackup(text);
  // A file may turn the usage counts off here, but consent is given by the person at this browser, never by a file.
  const { usageCounts, ...rest } = backup.settings;
  const saved = await getSavedSettings();
  const changes = settingsThatDiffer(usageCounts === 'off' ? { ...rest, usageCounts } : rest, saved);
  const isDifferent = Object.keys(changes).length > 0;
  const isTaken = isDifferent && (await askForSettings(saved, changes));
  const local = await browser.storage.local.get(Object.keys(backup.data));
  const { writes, counts } = mergeBackup(local, backup);
  await browser.storage.local.set(writes);
  if (isTaken) {
    try {
      await saveSettings(changes);
    } catch (error) {
      const written = Object.keys(writes);
      const replaced = written.filter((key) => local[key] !== undefined && local[key] !== null);
      await browser.storage.local.set(Object.fromEntries(replaced.map((key) => [key, local[key]])));
      await browser.storage.local.remove(written.filter((key) => !replaced.includes(key)));
      throw error;
    }
  }
  return { ...counts, skipped: backup.skipped, settings: !isDifferent ? 'same' : isTaken ? 'taken' : 'kept' };
}
