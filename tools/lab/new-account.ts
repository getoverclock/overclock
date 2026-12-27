import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BrowserContext } from 'playwright';

import { openLabPage, type OpenOptions, type PageLoad } from './browser';
import { withFriendRows } from './derived-friends';
import { LAB_DIR, labOrigin, readFixtureIndex } from './paths';

const FIXTURES_DIR = join(LAB_DIR, 'fixtures');
const CACHE_DIR = join(LAB_DIR, 'cache');

/**
 * An account of this week, made from the saved own profile: no picture, name, place or friends, and no list of years at
 * the activity, which Codeforces' markup has as an optional part.
 */
export interface NewAccount {
  /** The page id of the own profile. The profile as another person sees it has `-seen` after it. */
  readonly id: string;
  readonly handle: string;
  /** The rating after the one rated contest; without it the account is unrated and has no graph. */
  readonly rating?: number;
  /** Active days as [days before today, problems solved]. */
  readonly solves: readonly (readonly [daysAgo: number, solved: number])[];
}

export const NEW_ACCOUNTS = {
  /** Registered and did nothing yet. */
  empty: { id: 'profile-new', handle: 'oc_lab_new', solves: [] },
  /** One rated contest and six solved problems on three days. */
  newbie: {
    id: 'profile-new-newbie',
    handle: 'oc_lab_new_newbie',
    rating: 372,
    solves: [
      [4, 1],
      [2, 3],
      [1, 2],
    ],
  },
} as const satisfies Record<string, NewAccount>;

const DAY_MS = 86_400_000;
const REGISTERED_DAYS_AGO = 5;
const CONTEST_DAYS_AGO = 2;
const NO_AVATAR = '//codeforces.com/userpic.codeforces.org/no-avatar.jpg';
const NO_TITLE_PHOTO = '//codeforces.com/userpic.codeforces.org/no-title.jpg';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (value: number): string => String(value).padStart(2, '0');
const ago = (days: number, now: Date): Date => new Date(now.getTime() - days * DAY_MS);
const dayOf = (date: Date): string =>
  `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const seconds = (date: Date): number => Math.floor(date.getTime() / 1000);

function replaceOnce(html: string, pattern: RegExp, what: string, replacement: string): string {
  if (!pattern.test(html)) throw new Error(`the saved page has no ${what}`);
  return html.replace(pattern, () => replacement);
}

/**
 * A page saved for the lab's own user as `account` gets it: the handle, the rank and the picture in the header, the
 * aside and the lists. What the page says about other people stays.
 */
export function signedInAs(html: string, ownHandle: string, account: NewAccount): string {
  const [color, title] = account.rating ? ['gray', 'Newbie'] : ['black', 'Unrated'];
  let out = html
    .replaceAll(/<a[^>]*class="__cf_email__"[\s\S]*?<\/a>/g, `${account.handle}@example.com`)
    .replaceAll(
      new RegExp(`title="[A-Z][\\w ]* ${ownHandle}" class="rated-user user-\\w+"`, 'g'),
      `title="${title} ${account.handle}" class="rated-user user-${color}"`,
    )
    .replace(
      new RegExp(`(<a href="/profile/${ownHandle}" style="position: relative;"><img src=)['"][^'"]*['"]`),
      (_, start: string) => `${start}'${NO_AVATAR}'`,
    );
  // The aside gives the rating in its first line; an unrated account has no such line.
  const line = /<li><img[^>]*rating-16x16\.png"[\s\S]*?<\/li>/;
  out = account.rating
    ? out.replace(line, (found) =>
        found.replace(/class="user-\w+">\d+</, `class="user-${color}">${String(account.rating)}<`),
      )
    : out.replace(line, '');
  return out.replaceAll(ownHandle, account.handle);
}

const GRAPH_BOX =
  /\s*<div class="roundbox {2}borderTopRound borderBottomRound" style="padding:2em 1em 0 1em;margin-top:1em;">[\s\S]*?<div id="usersRatingGraphPlaceholder"[^>]*><\/div>\s*<\/div>/;
const GRAPH_SCRIPT =
  /\s*<script data-nocturne="true"> \$\(function \(\) \{\s*\$\("#typeSelectForm select"\)[\s\S]*?\}\); <\/script>/;
const RATING_LINE = /\s*<li>\s*<img[^>]*rating-24x24\.png[\s\S]*?<\/li>/;
const PLACE_LINES =
  /\s*<div style="margin-top: 0\.5em;">\s*(?:<div style="font-size: 0\.8em; color: #777;">[\s\S]*?<\/div>\s*)+<\/div>/;
const YEAR_LIST = /\s*<div class="_UserActivityFrame_selector weeks52">\s*<label>[\s\S]*?<\/div>/;
const ACTIVITY =
  /(?<=calendar_yearview_blocks\(\{\s*data: )\{(?:\s*"\d{4}-\d\d-\d\d": \{\s*items: \[\s*\d+\s*\]\s*\},?)*\s*\}/;

/** The graph with one contest: its row, its peak and an axis that starts below it. */
function oneContest(html: string, rating: number, now: Date): string {
  const rows = /data\.push\((\[[\s\S]*?\])\s*\);/.exec(html)?.[1];
  if (!rows) throw new Error('the saved profile has no rating graph rows');
  const time = ago(CONTEST_DAYS_AGO, now).getTime();
  const [first = []] = JSON.parse(rows) as unknown[][];
  const row = Object.assign([...first], { 0: time, 1: rating, 5: rating });
  return html
    .replace(rows, () => JSON.stringify([row]).replaceAll('</', '<\\/'))
    .replace(/(data\.push\(\[\s*\[\s*)\d+,\s*\d+/, (_, start: string) => `${start}${String(time)}, ${String(rating)}`)
    .replaceAll(/\s*unrated\.push\([^)]*\);/g, '')
    .replace(/min: \d+,(\s*)max: 2000,/, (_, space: string) => `min: ${String(rating - 100)},${space}max: 2000,`);
}

/** The best run of days, all of it in the last month. */
function bestRun(account: NewAccount): number {
  const days = new Set(account.solves.map(([daysAgo]) => daysAgo));
  let best = 0;
  for (const day of days) {
    let run = 0;
    while (days.has(day + run)) run++;
    best = Math.max(best, run);
  }
  return best;
}

/** The own profile of `account`, made from the saved own profile. */
function newAccountProfile(html: string, ownHandle: string, account: NewAccount, now: Date): string {
  const { rating, solves } = account;
  let out = replaceOnce(html, PLACE_LINES, 'lines with the name and the place', '');
  out = replaceOnce(
    out,
    /https:\/\/codeforces\.com\/userpic\.codeforces\.org\/\d+\/title\/\w+\.jpg/,
    'photo',
    NO_TITLE_PHOTO,
  );
  out = replaceOnce(out, /\s*\|\s*<a id="unset-title-photo"[^>]*>[^<]*<\/a>/, 'link to remove the photo', '');
  out = replaceOnce(out, /Friend of: \d+ users/, 'number of friends', 'Friend of: 0 users');
  const registered = ago(REGISTERED_DAYS_AGO, now);
  out = replaceOnce(
    out,
    /title="\w{3}\/\d+\/\d+ \d+:\d+">\d+ years? ago/,
    'registration time',
    `title="${MONTHS[registered.getMonth()] ?? ''}/${pad(registered.getDate())}/${String(registered.getFullYear())} 13:24">${String(REGISTERED_DAYS_AGO)} days ago`,
  );
  out = replaceOnce(
    out,
    /<span class="user-\w+">\w+ <\/span>/,
    'rank',
    rating ? '<span class="user-gray">Newbie </span>' : '<span class="user-black">Unrated </span>',
  );
  if (rating) {
    const value = String(rating);
    out = out.replace(RATING_LINE, (line) =>
      line
        .replaceAll(/user-\w+/g, 'user-gray')
        .replaceAll(/>\d+</g, `>${value}<`)
        .replace(/>[a-z ]+, </, '>newbie, <'),
    );
    out = oneContest(out, rating, now);
  } else {
    out = replaceOnce(out, RATING_LINE, 'contest rating line', '');
    out = replaceOnce(out, GRAPH_BOX, 'rating graph box', '');
    out = replaceOnce(out, GRAPH_SCRIPT, 'rating graph script', '');
  }
  out = replaceOnce(out, YEAR_LIST, 'list of years', '');
  const solved = solves.reduce((sum, [, count]) => sum + count, 0);
  const counts = [
    ...Array<string>(3).fill(`${String(solved)} problems`),
    ...Array<string>(3).fill(`${String(bestRun(account))} days`),
  ];
  const count = counts.values();
  out = out.replaceAll(
    /(_UserActivityFrame_counterValue">)[^<]*/g,
    (_, start: string) => `${start}${count.next().value ?? ''}`,
  );
  const activity = Object.fromEntries(
    solves.map(([daysAgo, n]) => [dayOf(ago(daysAgo, now)), { items: [n] }] as const),
  );
  // The page has the keys of an object without quotes, as Codeforces writes them.
  out = replaceOnce(out, ACTIVITY, 'activity data', JSON.stringify(activity, null, 1).replaceAll('"items"', 'items'));
  return signedInAs(out, ownHandle, account);
}

/** The same profile as the lab's own user sees it: without what only the owner gets, with the star and the message link. */
function seenByAnother(profile: string, ownHandle: string, account: NewAccount): string {
  let out = profile.replaceAll(account.handle, ownHandle);
  const box = out.indexOf('class="userbox"');
  const foot = out.indexOf('<div id="footer">');
  if (box < 0 || foot < 0) throw new Error('the saved profile has no user box');
  let content = out.slice(box, foot).replaceAll(ownHandle, account.handle);
  content = replaceOnce(
    content,
    /<div class="smaller" style="text-align:center;margin-top: 1em;">\s*<a id="change-title-photo"[\s\S]*?<div class="unset-title-photo-form"[\s\S]*?<\/form>\s*<\/div>/,
    'photo forms',
    '',
  );
  for (const [what, mark] of [
    ['own friends', 'My friends'],
    ['settings', 'Change settings'],
    ['email', 'mail.png'],
    ['new entry', 'Write new entry'],
  ] as const) {
    const items = content.match(/<li>[\s\S]*?<\/li>/g) ?? [];
    const item = items.find((one) => one.includes(mark));
    if (!item) throw new Error(`the saved profile has no line for ${what}`);
    content = content.replace(item, '');
  }
  content = content
    .replace('<a href="/usertalk">View my talks</a>', `<a href="/usertalk?other=${account.handle}">Send message</a>`)
    .replaceAll('<a href="/usertalk">', `<a href="/usertalk?other=${account.handle}">`)
    .replace(
      /(<h1[^>]*>[\s\S]*?<\/a>)/,
      (_, name: string) =>
        `${name} <img class="friendStar addFriend" frienduserid="1" src="//codeforces.com/codeforces.org/s/99633/images/icons/star_gray_24.png" alt="Add to friends" title="Add to friends"/>`,
    );
  content = replaceOnce(
    content,
    /\s*<div class="_UserActivityFrame_selector weeks52">\s*<label for="showPrivateActivity">[\s\S]*?<\/div>/,
    'privacy choice',
    '',
  );
  content = content.replace(/(_UserActivityFrame_caption">)\s*/, (_, start: string) => `${start}Only public activity`);
  out = out.slice(0, box) + content + out.slice(foot);
  return out;
}

interface SavedProblem {
  readonly contestId: number;
  readonly rating?: number;
}

/** What the API of Codeforces answers for `account`, by address. */
function answersFor(account: NewAccount, now: Date): Record<string, unknown> {
  const { handle, rating, solves } = account;
  const result = readAnswer('/api/problemset.problems') as { problems: SavedProblem[] };
  const easy = result.problems.filter((problem) => problem.rating === 800).slice(0, 40);
  let id = 390_000_000;
  const status = solves
    .toSorted(([a], [b]) => b - a)
    .flatMap(([daysAgo, count]) => Array.from({ length: count }, () => daysAgo))
    .map((daysAgo, at) => {
      const problem = easy[at];
      if (!problem) throw new Error('the saved list of problems has too few rated 800');
      return {
        id: id++,
        contestId: problem.contestId,
        creationTimeSeconds: seconds(ago(daysAgo, now)) + at * 60,
        relativeTimeSeconds: 2_147_483_647,
        problem,
        author: { contestId: problem.contestId, members: [{ handle }], participantType: 'PRACTICE', ghost: false },
        programmingLanguage: 'C++17 (GCC 7-32)',
        verdict: 'OK',
        testset: 'TESTS',
        passedTestCount: 4,
        timeConsumedMillis: 31,
        memoryConsumedBytes: 0,
      };
    })
    .reverse();
  const contest = {
    contestId: 1551,
    contestName: 'Codeforces Round 734 (Div. 3)',
    handle,
    rank: 10_015,
    ratingUpdateTimeSeconds: seconds(ago(CONTEST_DAYS_AGO, now)),
    oldRating: 0,
    newRating: rating,
  };
  const rank = rating ? { rating, maxRating: rating, rank: 'newbie', maxRank: 'newbie' } : {};
  return {
    [`/api/user.status?handle=${handle}`]: status,
    [`/api/user.rating?handle=${handle}`]: rating ? [contest] : [],
    [`/api/user.info?handles=${handle}`]: [
      {
        handle,
        contribution: 0,
        friendOfCount: 0,
        ...rank,
        avatar: `https:${NO_AVATAR}`,
        titlePhoto: `https:${NO_TITLE_PHOTO}`,
        lastOnlineTimeSeconds: seconds(now),
        registrationTimeSeconds: seconds(ago(REGISTERED_DAYS_AGO, now)),
      },
    ],
  };
}

const cacheKey = (path: string): string => createHash('sha1').update(path).digest('hex');
const readAnswer = (path: string): unknown =>
  (JSON.parse(readFileSync(join(CACHE_DIR, `${cacheKey(path)}.body`), 'utf8')) as { result: unknown }).result;

/** Writes both views of every new account, with today as the last day, and the API answers. Returns their paths. */
export function writeNewAccounts(now = new Date()): string[] {
  const index = readFixtureIndex();
  const own = index.vars.handle;
  if (!own) throw new Error('the fixture index has no own handle');
  const saved = readFileSync(join(FIXTURES_DIR, 'profile.html'), 'utf8');
  const paths: string[] = [];
  const write = (id: string, path: string, html: string): void => {
    writeFileSync(join(FIXTURES_DIR, `${id}.html`), html);
    index.pages[id] = { path, file: `${id}.html`, status: 200 };
    paths.push(path);
  };
  for (const account of Object.values<NewAccount>(NEW_ACCOUNTS)) {
    const profile = newAccountProfile(saved, own, account, now);
    write(account.id, `/profile/${account.handle}`, profile);
    write(`${account.id}-seen`, seenPath(account), seenByAnother(profile, own, account));
    for (const [path, result] of Object.entries(answersFor(account, now))) {
      const key = cacheKey(path);
      writeFileSync(join(CACHE_DIR, `${key}.body`), JSON.stringify({ status: 'OK', result }));
      writeFileSync(
        join(CACHE_DIR, `${key}.json`),
        JSON.stringify({ path, status: 200, contentType: 'application/json;charset=UTF-8' }),
      );
    }
  }
  writeFileSync(join(FIXTURES_DIR, 'index.json'), JSON.stringify(index, null, 2) + '\n');
  return paths;
}

const FRIENDS = '/friends';

/** The profile of `account` as another person sees it; the query keeps it apart from the own profile in the mirror. */
export const seenPath = ({ handle }: NewAccount): string => `/profile/${handle}?seen=1`;

/**
 * Opens a saved page as `account` gets it when signed in. Its own profile is a saved page of its own
 * (`writeNewAccounts`); every other page is the one of the lab's own user with this account in its place, and the list
 * of friends is empty. `edit` changes the page further.
 */
export function openAsNewAccount(
  context: BrowserContext,
  account: NewAccount,
  path: string,
  theme: string,
  { edit = (html) => html, ...options }: OpenOptions & { readonly edit?: (html: string) => string } = {},
): Promise<PageLoad> {
  const own = readFixtureIndex().vars.handle;
  if (!own) throw new Error('the fixture index has no own handle');
  const { pathname } = new URL(path, labOrigin());
  return openLabPage(
    context,
    path,
    theme,
    async (tab) => {
      const session = await context.newCDPSession(tab);
      await session.send('Network.enable');
      await session.send('Network.setBypassServiceWorker', { bypass: true });
      await tab.route(
        (url) => url.origin === labOrigin() && [pathname, FRIENDS].includes(url.pathname),
        async (route) => {
          const isFriends = new URL(route.request().url()).pathname === FRIENDS;
          const answer = await route.fetch();
          const html = signedInAs(await answer.text(), own, account);
          return route.fulfill({ response: answer, body: edit(isFriends ? withFriendRows(html, []) : html) });
        },
      );
    },
    options,
  );
}
