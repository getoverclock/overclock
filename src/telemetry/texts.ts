import type { ErrorReport } from './error-report';
import type { Ping } from './ping';

/**
 * Every sentence about usage data that Overclock shows. Each one stands in the table "Sentences about usage data" of
 * `docs/privacy.md` with the code that keeps it, and `texts.test.ts` fails when one is missing there.
 */

const DAILY =
  'once a day when you have Codeforces open, Overclock sends its developer which of its features you used and how many times, with your rating band, theme, main settings, Overclock and Chrome version, install week and reports of its own errors.';

/** What a daily report holds. The notice, the switch and the store listing say it in the same words. */
export const DAILY_REPORT = `O${DAILY.slice(1)}`;

const NEVER_SENT =
  "never your code, your notes or the addresses of the pages you open. It does count clicks on Overclock's own menu tabs.";

const WHY = 'This shows which features are used and what breaks.';

export const NOTICE = {
  title: 'Overclock counts feature use',
  text: [
    `${DAILY_REPORT} ${WHY}`,
    `No ID, no handle, ${NEVER_SENT}`,
    'Nothing is sent in the first 24 hours. You can change this in Overclock settings, under Usage counts.',
  ],
  link: 'See what is sent',
  no: 'Turn off',
  yes: 'OK',
} as const;

/** The notice where Overclock asks first. */
export const ASK = {
  title: 'May Overclock send anonymous usage counts?',
  text: [
    `If you agree, ${DAILY} ${WHY}`,
    `No ID, no handle, ${NEVER_SENT}`,
    'Nothing is counted before you agree, and nothing is sent in the 24 hours after. Overclock works the same either way. You can change this in Overclock settings, under Usage counts.',
  ],
  link: 'See what is sent',
  no: 'No thanks',
  yes: 'Share counts',
} as const;

/** What the welcome page adds to the question. It shows the title, the three texts and the two answers of `ASK`. */
export const WELCOME = {
  headings: ['What is sent', 'What is never sent', 'When, and how to stop'],
  goOn: 'Skip question',
  states: {
    unset: { title: 'Not answered', text: 'Nothing is counted before you agree.' },
    on: { title: 'Counts on', text: 'Nothing is sent in the first 24 hours.' },
    off: { title: 'Counts off', text: 'Nothing is counted or sent.' },
  },
  reportTitle: 'A daily report',
  example: 'The counts below are invented. The theme and the settings are yours.',
} as const;

const HOW_IT_IS_KEPT =
  "The server keeps your handle encrypted and cannot read it. Only the developer's private key can, and it is not on the server.";
const UNTIL_ONCE = 'until the server has it once';
const RANDOM_NUMBER = 'a random number made for you in this browser';

export const SHARE_WITH_HANDLE = 'Share usage with my handle';

/**
 * The card that asks `handle` for a second, separate yes. It is short enough to be read whole in a phone sized window;
 * the rest stands in the view behind its link, under `PREVIEW_INTRO`.
 */
export const handleCard = (handle: string) =>
  ({
    title: 'Share usage with your handle?',
    text: [
      `If you agree, your daily report also carries ${RANDOM_NUMBER}, while you are signed in as ${handle}, and your handle ${UNTIL_ONCE}. The developer can then see who uses which feature over weeks.`,
      `${HOW_IT_IS_KEPT} Kept for 13 months after your last daily report.`,
      'Still never sent: your code, your notes, problem or contest ids, page addresses. “Delete my data” in Overclock settings removes your handle and that usage at any time. Overclock works the same either way.',
    ],
    link: 'See exactly what is sent',
    no: 'No thanks',
    yes: SHARE_WITH_HANDLE,
  }) as const;

/** What stands first in the view that the question about the handle links to. */
export const PREVIEW_INTRO = [
  'With the random number the developer can link these reports to your handle.',
  'A daily report holds your rating band, Overclock version, theme and everything else below, but no exact times. The server keeps your handle in its own table, apart from the counts.',
] as const;

export const COUNTS_ROW = {
  label: 'Send anonymous usage counts',
  hint: `${DAILY_REPORT} These reports have no ID and no handle, and ${NEVER_SENT}`,
} as const;

const HANDLE_ROW = `the daily report also carries ${RANDOM_NUMBER}, and your Codeforces handle ${UNTIL_ONCE}, so the developer sees who uses which feature over weeks.`;

/** Counts the handles beside the signed-in one. Several people may share a browser, so nobody reads another's name. */
export const otherHandles = (count: number, signedIn: string): string =>
  `${String(count)} ${signedIn ? 'other ' : ''}handle${count === 1 ? '' : 's'}`;

/** The hint of the switch for sharing with a handle. `handle` is empty where no page says who is signed in. */
export function handleRowHint({
  handle,
  sharing,
  countsOn,
}: {
  readonly handle: string;
  readonly sharing: readonly string[];
  readonly countsOn: boolean;
}): string {
  if (!countsOn) return 'Off, because the anonymous usage counts are off.';
  const others = sharing.filter((name) => name !== handle).length;
  const shared = others > 0 ? ` Shared from this browser: ${otherHandles(others, handle)}.` : '';
  if (handle && !sharing.includes(handle)) {
    return `Off. Turn it on to read what is shared and to answer.${shared}`;
  }
  if (handle) return `While you are signed in as ${handle}, ${HANDLE_ROW} ${HOW_IT_IS_KEPT}${shared}`;
  if (shared) return `While you are signed in, ${HANDLE_ROW}${shared} Turning this off stops it for every handle.`;
  return 'Off, because Overclock cannot see a signed-in handle here. To turn it on, open Customize Overclock on a Codeforces page while you are signed in.';
}

export const DELETE_ROW = {
  label: 'Delete my data',
  hint: 'Stops sharing for every handle of this browser and removes the handles and the usage stored under the random numbers from the server.',
  deleted:
    'Deleted. The server removed the handle and the usage stored under the random number, and Overclock no longer shares them.',
  waiting: 'Overclock no longer shares your usage. The deletion will finish when the server answers.',
} as const;

export const VIEW_ROW = {
  label: 'See what Overclock sends',
  hint: 'The exact data of the next daily report and of the last one.',
} as const;

/** What the view says about use of the popup, and above its report while one waits. */
export const POPUP_NOTE = 'Use of the popup is always counted without your number.';
export const POPUP_REPORT =
  'These counts leave on a later day in a report of their own. Besides them it holds only the Overclock version and a mark that it is about the popup:';

/** Under a report whose handle and number are not shown. */
export const HIDDEN_NOTE =
  'The handle and the random number in it are hidden: they belong to another handle, or Overclock cannot see here who is signed in.';

/** What the view says above the report in the preview of the question about the handle. */
export const PREVIEW_REPORT =
  'If you agree, a daily report looks like this. The random number, id, is made for you in this browser when you agree:';

/** What the view says above the next report. */
export const NEXT_REPORT = {
  off: 'Nothing is sent while the counts are off. If you turn them on, a daily report looks like this:',
  noServer: 'This version of Overclock has no server, so nothing leaves this browser. A daily report looks like this:',
  ask: 'Nothing is counted or sent before you answer. A daily report looks like this:',
  notTold:
    'Nothing is counted or sent yet. Counting starts when Overclock has shown you its notice, or when your OK arrives from another browser through Chrome sync. A daily report looks like this:',
} as const;

const DAY_MS = 86_400_000;
const localDay = (time: number): number => new Date(time).setHours(0, 0, 0, 0);
/** Local calendar days from `now` to `time`; rounded, because a day with a clock change has 23 or 25 hours. */
const daysFrom = (now: number, time: number): number => Math.round((localDay(time) - localDay(now)) / DAY_MS);

/** When the next report leaves, in the person's own days: the UTC day the server counts in would mislead. */
export function leavesText(at: number, now: number): string {
  if (at <= now) return 'Leaves today, if you use Overclock.';
  const days = daysFrom(now, at);
  const day = days === 0 ? 'later today' : days === 1 ? 'tomorrow' : `in ${String(days)} days`;
  return `Leaves ${day} at the earliest, if you use Overclock then.`;
}

/** When the last report left, and whether the server confirmed it. */
export function lastReportText(at: number, taken: boolean, now: number): string {
  const days = daysFrom(at, now);
  const day = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${String(days)} days ago`;
  return taken ? `Sent ${day}:` : `Sent ${day}, but the server did not confirm it:`;
}

/** What each short name in a report stands for. A new field of `Ping` does not compile without its words here. */
export const FIELD_NAMES: Readonly<Record<keyof Ping, string>> = {
  v: 'format number of the report',
  ext: 'Overclock version',
  chrome: 'Chrome version',
  look: 'Classic, light or dark',
  theme: 'your theme',
  band: 'your rating band',
  iw: 'the week you installed Overclock',
  new: 'first report ever',
  fw: 'first report of the week',
  fm: 'first report of the month',
  c: 'features you used and how many times',
  s: 'main settings that are on',
  e: "Overclock's own errors",
  id: RANDOM_NUMBER,
  cv: 'version of the text you agreed to',
  h: `your handle, ${UNTIL_ONCE}`,
};

/** The same for the fields of one error report. */
export const ERROR_FIELD_NAMES: Readonly<Record<keyof ErrorReport, string>> = {
  f: 'the feature',
  n: 'the name of the error',
  m: 'a shortened message',
  at: "the place in Overclock's code",
  k: 'how many times',
};

const listed = (names: Readonly<Record<string, string>>, fields: readonly string[]): string =>
  fields.map((field) => `${field}: ${names[field] ?? 'unknown'}`).join('; ');

/** One line that explains the short names in `report`. */
export function shortNamesText(report: Readonly<Record<string, unknown>>): string {
  const errors = Array.isArray(report.e) && report.e.length > 0;
  const inside = errors ? ` (${listed(ERROR_FIELD_NAMES, Object.keys(ERROR_FIELD_NAMES))})` : '';
  return `Short names: ${listed(FIELD_NAMES, Object.keys(report))}${inside}.`;
}
