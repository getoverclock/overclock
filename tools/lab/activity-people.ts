import type { BrowserContext, Page } from 'playwright';

import { openLabPage } from './browser';
import { labOrigin, readFixtureIndex } from './paths';

/** Three invented people for the activity section: almost nothing, about a third of the year, and almost every day. */
export const ACTIVITY_PEOPLE = ['few', 'some', 'most'] as const;
export type ActivityPersonId = (typeof ACTIVITY_PEOPLE)[number];

const PERSON = 'lab_person';
const DATA =
  /(?<=calendar_yearview_blocks\(\{\s*data: )\{(?:\s*"\d{4}-\d\d-\d\d": \{\s*items: \[\s*\d+\s*\]\s*\},?)*\s*\}/;

const pad = (value: number): string => String(value).padStart(2, '0');
export const keyOf = (day: Date): string =>
  `${String(day.getFullYear())}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;

/** A steady number from 0 to 1. */
function steady(index: number, purpose: number): number {
  let value = Math.imul(index + 9000, 374_761_393) + Math.imul(purpose + 17, 668_265_263);
  value = Math.imul(value ^ (value >>> 13), 1_274_126_177);
  value = Math.imul(value ^ (value >>> 15), 2_246_822_519);
  return ((value ^ (value >>> 16)) >>> 0) / 4_294_967_296;
}

/** Runs of active days as [first day, length], counted in days before today: three, 120 and 340 days in 12 months. */
const RUNS: Readonly<Record<ActivityPersonId, readonly (readonly [number, number])[]>> = {
  few: [
    [312, 1],
    [109, 2],
  ],
  some: [
    [361, 2],
    [356, 1],
    [352, 4],
    [345, 3],
    [339, 1],
    [334, 6],
    [325, 2],
    [320, 5],
    [312, 1],
    [308, 3],
    [301, 8],
    [290, 2],
    [285, 4],
    [277, 1],
    [273, 3],
    [266, 5],
    [258, 2],
    [253, 1],
    [199, 2],
    [193, 1],
    [189, 4],
    [182, 3],
    [176, 6],
    [167, 2],
    [162, 1],
    [158, 3],
    [117, 1],
    [113, 3],
    [107, 11],
    [93, 2],
    [88, 4],
    [81, 1],
    [77, 5],
    [69, 2],
    [63, 3],
    [57, 1],
    [51, 4],
    [44, 2],
    [37, 3],
    [20, 1],
    [9, 2],
  ],
  most: [
    [364, 20],
    [342, 33],
    [308, 32],
    [274, 13],
    [260, 37],
    [221, 92],
    [128, 28],
    [97, 14],
    [79, 20],
    [57, 16],
    [40, 11],
    [24, 24],
  ],
};
/** The share of active days in the years before the last 12 months, by how many years ago. */
const EARLIER: Readonly<Record<ActivityPersonId, readonly number[]>> = {
  few: [0.02],
  some: [0.24, 0.31, 0, 0.17],
  most: [0.78, 0.8, 0.45, 0.62, 0.4, 0.22],
};

/** The days with activity of a person, with a level from 1 to 4 each, as Codeforces writes them into the profile. */
export function activityOf(person: ActivityPersonId): Map<string, number> {
  const today = new Date();
  const days = new Map<string, number>();
  const add = (back: number): void => {
    const value = steady(back, 1);
    days.set(
      keyOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - back)),
      value < 0.38 ? 1 : value < 0.68 ? 2 : value < 0.92 ? 3 : 4,
    );
  };
  for (const [start, length] of RUNS[person]) for (let day = 0; day < length; day++) add(start - day);
  for (const [ago, share] of EARLIER[person].entries()) {
    const year = today.getFullYear() - 1 - ago;
    for (
      let day = new Date(year, 0, 1);
      day.getFullYear() === year;
      day = new Date(year, day.getMonth(), day.getDate() + 1)
    ) {
      const back = Math.round((today.getTime() - day.getTime()) / 86_400_000);
      if (back > 380 && steady(back, 2) < share) add(back);
    }
  }
  return days;
}

/** Opens the own profile, which has the privacy choice, with the name and the activity of an invented person. */
export async function openActivityPerson(
  context: BrowserContext,
  person: ActivityPersonId,
  theme: string,
  hash = '',
): Promise<Page> {
  const handle = readFixtureIndex().vars.handle ?? '';
  if (!handle) throw new Error('the fixtures name no own handle');
  const path = `/profile/${handle}`;
  const days = activityOf(person);
  const years = [...new Set([...days.keys()].map((key) => key.slice(0, 4)))].sort().reverse();
  const invent = (html: string): string => {
    if (!DATA.test(html)) throw new Error('the saved profile has no activity data');
    return html
      .replace(
        DATA,
        () => `{${[...days].map(([key, level]) => `"${key}": { items: [ ${String(level)} ] }`).join(',\n')}}`,
      )
      .replace(
        /(<select[^>]*name="yearSelect"[^>]*>\s*<option[^>]*>[^<]*<\/option>)[\s\S]*?(?=<\/select>)/,
        (_, start: string) => start + years.map((year) => `<option value="${year}">${year}</option>`).join('\n'),
      )
      .replaceAll(handle, PERSON);
  };
  const { page } = await openLabPage(context, path + hash, theme, async (tab) => {
    const session = await context.newCDPSession(tab);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    await tab.route(
      (url) => url.origin === labOrigin() && url.pathname === path,
      async (route) => {
        const answer = await route.fetch();
        return route.fulfill({ response: answer, body: invent(await answer.text()) });
      },
    );
  });
  return page;
}
