/**
 * Swaps every person on a lab page for an invented one before the browser sees the page, so a store picture shows no
 * real handle, name, photo or place. It changes the answers of the mirror, not the page, so Codeforces' own scripts and
 * Overclock both read the invented people everywhere.
 */
import type { BrowserContext, Route } from 'playwright';

import { labOrigin, readFixtureIndex } from '../lab/paths';

export interface InventedPerson {
  readonly handle: string;
  readonly name: string;
  readonly rating: number;
}

/** The signed-in person of every picture. */
export const OWNER = {
  handle: 'copper_heron',
  name: 'Nora Vale',
  rating: 1918,
  peak: 1918,
  city: 'Fernmouth',
  organization: 'Northlake Institute',
  solved: 612,
  friendOf: 138,
} as const;

/** The people the owner follows: the palette finds them, and they stand where a page names real ones. */
export const FRIENDS: readonly InventedPerson[] = [
  { handle: 'lantern_moth', name: 'Theo Marlow', rating: 2154 },
  { handle: 'paper_lantern7', name: 'Iris Holloway', rating: 1932 },
  { handle: 'tidy_walnut', name: 'Milo Ashgrove', rating: 1655 },
  { handle: 'slow_comet9', name: 'Ada Fenwick', rating: 1488 },
];

const FIRST = [
  'amber',
  'brisk',
  'cedar',
  'dusty',
  'early',
  'fuzzy',
  'gentle',
  'hollow',
  'ivory',
  'jolly',
  'keen',
  'lunar',
];
const SECOND = [
  'anvil',
  'badger',
  'candle',
  'drum',
  'engine',
  'ferry',
  'goose',
  'harbor',
  'island',
  'jacket',
  'kettle',
];

/** The n-th invented handle after the friends. The number keeps each one apart from a handle somebody may have. */
const inventedHandle = (n: number): string =>
  `${FIRST[n % FIRST.length] ?? ''}_${SECOND[n % SECOND.length] ?? ''}${String(10 + n)}`;

const LAST_CONTEST = Date.parse('2026-12-13T17:05:00Z');
const DAY = 86_400_000;

/**
 * The owner's invented rating after each contest, with real ups and downs. The last one is the first at 1900 or more:
 * `NEW_RANK` and the picture of the new rank show that step.
 */
// prettier-ignore
const RATING_HISTORY: readonly number[] = [
  782, 861, 934, 902, 1011, 1068, 1032, 1121, 1190, 1158, 1236, 1301, 1267, 1342, 1405, 1371,
  1448, 1412, 1339, 1296, 1352, 1430, 1489, 1451, 1528, 1590, 1547, 1621, 1583, 1652, 1698, 1661,
  1722, 1764, 1719, 1658, 1692, 1611, 1564, 1602, 1533, 1481, 1526, 1498, 1560, 1617, 1575, 1540,
  1588, 1634, 1592, 1551, 1509, 1562, 1603, 1649, 1610, 1668, 1702, 1758, 1811, 1784, 1872, 1918,
];
const RATINGS = RATING_HISTORY.length;
const contestTime = (i: number): number => LAST_CONTEST - (RATINGS - 1 - i) * 15 * DAY;

/** The promotion that the last contest of the history brought, as Overclock keeps it. */
export const NEW_RANK = {
  best: 1900,
  since: 100,
  last: {
    was: RATING_HISTORY[RATINGS - 2] ?? 0,
    now: OWNER.rating,
    from: 1600,
    to: 1900,
    contest: 'Practice Round 1141 (Div. 2)',
    contestAt: LAST_CONTEST / 1000,
  },
} as const;

const peakTime = contestTime(RATING_HISTORY.indexOf(OWNER.peak));
const change = (i: number): number => (RATING_HISTORY[i] ?? 0) - (RATING_HISTORY[i - 1] ?? 0);

const escaped = (text: string): string => text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

export const rankOf = (rating: number): readonly [title: string, color: string] => {
  if (rating >= 2100) return ['Master', 'orange'];
  if (rating >= 1900) return ['Candidate Master', 'violet'];
  if (rating >= 1600) return ['Expert', 'blue'];
  return ['Specialist', 'cyan'];
};

/** Real handles by the invented one that stands for each. */
class HandleBook {
  readonly #inventedByReal = new Map<string, string>();
  readonly #owner: string;

  constructor(owner: string) {
    this.#owner = owner;
    this.#inventedByReal.set(owner, OWNER.handle);
  }

  learn(text: string): void {
    const found = text.matchAll(
      /\/profile\/([\w.-]+)|class="rated-user[^>]*>(?:<span[^>]*>[^<]*<\/span>)?([\w.-]+)<|"handle":"([\w.-]+)"/g,
    );
    for (const [, a, b, c] of found) {
      const handle = a ?? b ?? c ?? '';
      if (handle.length < 3 || this.#inventedByReal.has(handle)) continue;
      if ([...this.#inventedByReal.values()].includes(handle)) continue;
      const n = this.#inventedByReal.size - 1;
      this.#inventedByReal.set(handle, FRIENDS[n]?.handle ?? inventedHandle(n));
    }
  }

  replaceIn(text: string): string {
    const longestFirst = [...this.#inventedByReal.keys()].sort((a, b) => b.length - a.length);
    const pattern = new RegExp(`(?<![\\w-])(?:${longestFirst.map(escaped).join('|')})(?![\\w-])`, 'g');
    return text.replaceAll(pattern, (real) => this.#inventedByReal.get(real) ?? real);
  }

  /** The address the mirror knows for an address with invented handles. */
  realAddress(address: string): string {
    return address.replaceAll(OWNER.handle, this.#owner);
  }

  realHandles(): string[] {
    return [...this.#inventedByReal.keys()];
  }
}

const INVENTED_MAIL = `${OWNER.handle}@example.com`;

/**
 * A page without e-mail addresses. Cloudflare writes an address as numbers (`data-cfemail`, or after `#` in a link), and
 * its script on the page turns them back into the real address, so no search for `@` in the answer finds it.
 */
export const withoutMail = (html: string): string =>
  html
    .replaceAll(/<(a|span)\b[^>]*\bdata-cfemail="[^"]*"[^>]*>[\s\S]*?<\/\1>/g, INVENTED_MAIL)
    .replaceAll(/\/cdn-cgi\/l\/email-protection#[\da-f]+/gi, `mailto:${INVENTED_MAIL}`)
    .replaceAll(/[\w.+-]+@(?:[\w-]+\.)+[a-z]{2,}\b/gi, INVENTED_MAIL);

/**
 * A page without the names in its frame and its statement. The submit form leads to the submissions of the contest, where
 * Codeforces ends up after it took one; the capture answers there, because the mirror takes no POST.
 */
const withoutNames = (html: string): string =>
  html
    .replaceAll(/<meta property="og:[^>]*>/g, '')
    .replaceAll(/(\(c\) Copyright [\d-]+)[^<]*/g, '$1')
    .replaceAll('Yousef', 'Vesna')
    .replaceAll('He can perform', 'She can perform')
    .replaceAll('<form method="post" action="?csrf_token=', '<form method="post" action="/contest/2294/my?csrf_token=');

/** The numbers over the activity of the profile: solved, then days in a row, each for all time, a year and a month. */
const ACTIVITY = [`${String(OWNER.solved)} problems`, '231 problems', '19 problems', '41 days', '33 days', '6 days'];

function ownerPage(html: string): string {
  const activity = ACTIVITY.values();
  const [title, color] = rankOf(OWNER.rating);
  const rows = /data\.push\((\[[\s\S]*?\])\s*\);/.exec(html)?.[1];
  let page = html
    .replaceAll(
      /(<div style="font-size: 0\.8em; color: #777;">)[^<]*, <a href="\/ratings\/country[\s\S]*?<\/div>/g,
      `$1${OWNER.name}, ${OWNER.city}</div>`,
    )
    .replaceAll(
      /From <a href="\/ratings\/organization\/\d+">[^<]*<\/a>/g,
      `From <a href="/ratings/organization/999999">${OWNER.organization}</a>`,
    )
    .replaceAll(/Friend of: \d+ users/g, `Friend of: ${String(OWNER.friendOf)} users`)
    .replaceAll(/\bSpecialist\b/g, title)
    .replaceAll(/\bspecialist, /g, `${title.toLowerCase()}, `)
    .replaceAll('user-cyan', `user-${color}`)
    .replaceAll('>1424<', `>${String(OWNER.rating)}<`)
    .replaceAll('>1527<', `>${String(OWNER.peak)}<`)
    .replaceAll(
      /(_UserActivityFrame_counterValue">)[^<]*/g,
      (_, start: string) => `${start}${activity.next().value ?? ''}`,
    );
  if (rows) {
    const invented = (JSON.parse(rows) as unknown[][])
      .slice(-RATINGS)
      .map((row, i) => Object.assign([...row], { 0: contestTime(i), 1: RATING_HISTORY[i], 5: change(i) }));
    page = page
      .replace(rows, () => JSON.stringify(invented).replaceAll('</', String.raw`<\/`))
      .replace(/(data\.push\(\[\s*\[\s*)\d+,\s*1527/, `$1${String(peakTime)}, ${String(OWNER.peak)}`)
      .replaceAll(/unrated\.push\(\[[^\]]*\]\);/g, '');
  }
  return page;
}

const personAnswer = (handle: string): Record<string, unknown> => {
  const owner = handle === OWNER.handle;
  const person = owner ? OWNER : FRIENDS.find((friend) => friend.handle === handle);
  const rating = person?.rating ?? 1500;
  const [firstName = '', lastName = ''] = (person?.name ?? '').split(' ');
  return {
    handle,
    firstName,
    lastName,
    rating,
    maxRating: owner ? OWNER.peak : rating + 40,
    rank: rankOf(rating)[0].toLowerCase(),
    maxRank: rankOf(rating)[0].toLowerCase(),
    ...(owner ? { organization: OWNER.organization, city: OWNER.city } : {}),
    contribution: 0,
    friendOfCount: OWNER.friendOf,
    registrationTimeSeconds: 1_700_000_000,
    lastOnlineTimeSeconds: Math.floor(Date.now() / 1000),
    avatar: `${labOrigin()}/invented/${handle}.svg`,
    titlePhoto: `${labOrigin()}/invented/${handle}-photo.svg`,
  };
};

function ratingAnswer(saved: readonly object[]): object[] {
  return saved.slice(-RATINGS).map((entry, i) => ({
    ...entry,
    handle: OWNER.handle,
    ratingUpdateTimeSeconds: contestTime(i) / 1000,
    oldRating: RATING_HISTORY[i - 1] ?? 0,
    newRating: RATING_HISTORY[i] ?? 0,
  }));
}

/** An evening by a lake, drawn: the owner's profile picture. */
const OWNER_PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3a67"/><stop offset=".55" stop-color="#e58a6b"/><stop offset="1" stop-color="#f6c98a"/></linearGradient>
<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9a27c"/><stop offset="1" stop-color="#27355c"/></linearGradient></defs>
<rect width="300" height="400" fill="url(#s)"/><circle cx="196" cy="196" r="34" fill="#ffe3b0"/>
<path d="M0 232 52 168l38 40 58-84 70 96 32-34 50 58v40H0z" fill="#54486f"/><path d="M0 252l70-44 62 36 74-52 94 60v24H0z" fill="#3a3a62"/>
<rect y="262" width="300" height="138" fill="url(#w)"/><path d="M162 272h68M150 288h92M168 306h56M158 326h76" stroke="#ffe3b0" stroke-opacity=".55" stroke-width="4" stroke-linecap="round"/>
<g fill="none" stroke="#141a33" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M92 396V338M106 396V338"/><path d="M84 262c-18 14-10 34 6 42 12 6 10 18 2 28"/></g>
<path d="M66 352c2-32 34-44 62-24 14 10 24 24 34 36-28 6-86 14-96-12z" fill="#141a33"/><path d="M80 250c10-6 22-2 24 8l-52 4z" fill="#141a33"/><path d="M96 250l-24-10 10 14z" fill="#141a33"/></svg>`;

const AVATAR_COLORS = [
  ['#3f6fd8', '#bfe0ff'],
  ['#c2553d', '#ffd9b8'],
  ['#2d8a6a', '#c8f2d6'],
  ['#7a4fc0', '#e8d5ff'],
] as const;

/** A drawn picture for a person: hills under a sun, in colours that follow the handle. */
function avatarOf(handle: string): string {
  const seed = Array.from(handle).reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  const [dark, light] = AVATAR_COLORS[seed % AVATAR_COLORS.length] ?? AVATAR_COLORS[0];
  const x = 24 + (seed % 5) * 12;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${light}"/><circle cx="${String(x)}" cy="34" r="13" fill="#fff"/><path d="M0 74 30 44l22 22 18-16 30 28v22H0z" fill="${dark}"/><path d="M0 88c30-14 60-14 100 0v12H0z" fill="${dark}" fill-opacity=".6"/></svg>`;
}

const jsonp = (route: Route, result: unknown): Promise<void> => route.fulfill({ json: { status: 'OK', result } });

/**
 * Puts the invented people between the mirror and the pages of `context`. The returned function gives every real
 * handle that was replaced, for a check that a finished page holds none. `rewritePage` changes the rest of a page.
 */
export async function replacePeople(
  context: BrowserContext,
  rewritePage: (path: string, html: string) => string = (_path, html) => html,
): Promise<() => string[]> {
  const owner = readFixtureIndex().vars.handle ?? '';
  const book = new HandleBook(owner);
  const mirror = new RegExp(`^${escaped(labOrigin())}/`);

  // From the second load on, the service worker of Codeforces would answer past the routes below.
  await context.addInitScript(() => {
    ServiceWorkerContainer.prototype.register = () => new Promise(() => undefined);
  });
  await context.route(mirror, async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (/userpic|\/invented\//.test(pathname)) {
      const handle = /\/invented\/([\w.-]+?)(?:-photo)?\.svg/.exec(pathname)?.[1];
      const isOwner = handle ? handle === OWNER.handle : true;
      const isWhole = /\/title\/|-photo\.svg/.test(pathname);
      const photo = isWhole ? OWNER_PHOTO : OWNER_PHOTO.replace('0 0 300 400', '20 130 250 250');
      await route.fulfill({
        contentType: 'image/svg+xml',
        body: isOwner ? photo : avatarOf(handle ?? pathname),
      });
      return;
    }
    if (pathname === '/data/handles') return route.fulfill({ contentType: 'text/plain', body: '' });
    if (request.method() !== 'GET') return route.fallback();
    if (pathname === '/api/user.info') {
      const handles = (searchParams.get('handles') ?? '').split(';').filter(Boolean);
      return jsonp(route, handles.map(personAnswer));
    }
    const isPage = request.resourceType() === 'document' || request.resourceType() === 'fetch';
    // The lists of problems and contests name nobody.
    if (/^\/api\/(?:problemset\.problems|contest\.list)$/.test(pathname)) return route.fallback();
    if (!isPage && request.resourceType() !== 'xhr') return route.fallback();
    const answer = await route.fetch({ url: book.realAddress(request.url()), maxRedirects: 0 });
    const type = answer.headers()['content-type'] ?? '';
    if (!/html|json|text\/plain/.test(type) || !answer.ok()) return route.fulfill({ response: answer });
    let body = await answer.text();
    if (pathname === '/api/user.rating' && searchParams.get('handle') === OWNER.handle) {
      return jsonp(route, ratingAnswer((JSON.parse(body) as { result: object[] }).result));
    }
    if (type.includes('html')) body = rewritePage(pathname, ownerPage(withoutNames(withoutMail(body))));
    book.learn(body);
    await route.fulfill({ response: answer, body: book.replaceIn(body) });
  });
  return () => book.realHandles();
}

/** The friend list Overclock keeps for the page, with the invented friends. Runs in the page. */
export const friendList = (): string =>
  JSON.stringify({ owner: OWNER.handle, readAt: Date.now(), handles: FRIENDS.map(({ handle }) => handle) });
