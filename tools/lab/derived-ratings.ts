import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { LAB_OWNER, labName, userInfoAddresses } from './derived-friends';
import { LAB_DIR, readFixtureIndex } from './paths';

const FIXTURES_DIR = join(LAB_DIR, 'fixtures');
const CACHE_DIR = join(LAB_DIR, 'cache');

const COUNTRY = LAB_OWNER.country;
const CITY = LAB_OWNER.city;
/** A country that is wider than high, and one with too few cities for a map of all of them. */
const WIDE_COUNTRY = 'United States';
const SMALL_COUNTRY = 'Sri Lanka';
/** A city with more than 5 organizations in and around it, for the closed and the opened list "Nearby". */
const LARGE_CITY = 'Pune';
/** An organization that Codeforces lists under many spellings: the largest one, and one a few people use. */
const OTHER_ORGANIZATION = /^IIT BHU Varanasi, \d{4}$/u;
const RARE_SPELLING = /^IIT \(BHU\) Varanasi, \d+$/u;
const FIRST_YEAR = 2012;
const YEARS = 14;
const PAGE_ROWS = 200;

/** One invented row of a rating list. */
interface RatedPerson {
  readonly handle: string;
  readonly rating: number;
  /** Set for a person who was in no rated contest of the last 6 months. The list of a place has them last, without a place. */
  readonly inactive?: true;
}

/** The invented people in the friend list of the lab user, for the rating pages. A check puts them into the page's storage. */
const isLabRatingFriend = (at: number): boolean => at % 17 === 3;

/** `count` invented people from the rating `top` down to `bottom`; `letter` keeps the people of two lists apart. */
export function ratedPeople(letter: string, count: number, top: number, bottom: number): RatedPerson[] {
  return Array.from({ length: count }, (_, at) => ({
    handle: `oc_lab_${letter}${String(at + 1).padStart(3, '0')}`,
    rating: Math.round(top - (top - bottom) * (at / Math.max(1, count - 1)) ** 0.7),
  }));
}

/** `active` people and after them `inactive` ones, from the highest rating again, as in the list of a place. */
function withInactive(letter: string, active: readonly RatedPerson[], inactive: number, top: number): RatedPerson[] {
  const others = ratedPeople(letter, active.length + inactive, 2, 1).slice(active.length);
  const ratings = ratedPeople(letter, inactive, top, 700);
  return [
    ...active,
    ...others.map(({ handle }, at) => ({ handle, rating: ratings[at]?.rating ?? 0, inactive: true as const })),
  ];
}

/** Every invented friend, whatever list they are in. */
export const labRatingFriends = (): string[] =>
  ['w', 'c', 't', 'g', 'o', 's'].flatMap((letter) =>
    ratedPeople(letter, PAGE_ROWS, 2, 1)
      .filter((_, at) => isLabRatingFriend(at))
      .map(({ handle }) => handle),
  );

/** The lab user takes the place their rating gives. */
function withOwner(people: readonly RatedPerson[], owner: RatedPerson): RatedPerson[] {
  const at = people.findIndex(({ rating }) => rating < owner.rating);
  return [...people.slice(0, at), owner, ...people.slice(at)];
}

function replaceOnce(html: string, pattern: RegExp, what: string, replacement: string): string {
  if (!pattern.test(html)) throw new Error(`ratings.html has no ${what}`);
  return html.replace(pattern, () => replacement);
}

function selectOf(html: string, name: string): { start: number; end: number } {
  const start = html.indexOf(`<select name="${name}"`);
  const end = html.indexOf('</select>', start);
  if (start < 0 || end < 0) throw new Error(`ratings.html has no select ${name}`);
  return { start, end };
}

/** The page with one option of the native select `name` chosen, as Codeforces sends a filtered page. */
export function withChosenOption(html: string, name: string, isChosen: (text: string) => boolean): string {
  const { start, end } = selectOf(html, name);
  let chosen = 0;
  const select = html
    .slice(start, end)
    .replace(/(<option\b[^>]*?)\s+selected(?:="[^"]*")?/g, '$1')
    .replace(/<option value="([^"]*)"([^>]*)>([^<]*)/g, (whole, value: string, rest: string, text: string) => {
      if (chosen > 0 || !value || !isChosen(text.replace(/\s+/g, ' ').trim())) return whole;
      chosen++;
      return `<option value="${value}"${rest} selected="selected">${text}`;
    });
  if (chosen === 0) throw new Error(`ratings.html has no option of ${name} to choose`);
  return html.slice(0, start) + select + html.slice(end);
}

/**
 * The page with a select that names only its chosen option, as Codeforces sends the country and the city of a filtered
 * page: a country page lists no other country and no city at all.
 */
export function withOnlyOption(html: string, name: string, any: string, chosen: string | null): string {
  const { start, end } = selectOf(html, name);
  const open = html.slice(start, html.indexOf('>', start) + 1).replace(/\s+disabled(?:="[^"]*")?/, '');
  const value = chosen?.replace(/, \d+$/, '') ?? '';
  const options = chosen
    ? `<option value="">${any}</option><option value="${value}" selected="selected">${chosen}</option>`
    : `<option value="" selected>${any}</option>`;
  return html.slice(0, start) + open + options + html.slice(end);
}

const RANKS = [
  [3000, 'Legendary Grandmaster', 'legendary'],
  [2600, 'International Grandmaster', 'red'],
  [2400, 'Grandmaster', 'red'],
  [2300, 'International Master', 'orange'],
  [2100, 'Master', 'orange'],
  [1900, 'Candidate Master', 'violet'],
  [1600, 'Expert', 'blue'],
  [1400, 'Specialist', 'cyan'],
  [1200, 'Pupil', 'green'],
  [0, 'Newbie', 'gray'],
] as const;
const FLAGS = ['cn', 'us', 'jp', 'in', 'pl', 'ru', 'kr', 'ua'];

/** A row as Codeforces writes it: without the closing `</tr>`, and without a picture for a person with no country. */
function row({ handle, rating, inactive }: RatedPerson, place: number, flag: string | null, isPlace: boolean): string {
  const cell = inactive ? '-' : isPlace ? `${String(place)}&nbsp;(${String(3223 + place * 37)})` : String(place);
  const [, rank, color] = RANKS.find(([min]) => rating >= min) ?? RANKS[9];
  const label =
    color === 'legendary'
      ? `<span class="legendary-user-first-letter">${handle.charAt(0)}</span>${handle.slice(1)}`
      : handle;
  const picture = flag
    ? `<img class="standings-flag" src="//codeforces.com/codeforces.org/s/99633/images/flags-16/${flag}.png"\n         alt="" title=""/>`
    : '';
  return `<tr >
    <td>
            ${cell}
    </td>
    <td style="text-align:left;padding-left:1em;">
${picture}<a href="/profile/${handle}" title="${rank} ${handle}" class="rated-user user-${color}">${label}</a>    </td>
    <td>
        ${String(5 + ((place * 37) % 170))}
    </td>
    <td>
        ${String(rating)}
    </td>
`;
}

/**
 * The page with the rows of `people` in place of its own, numbered from `first`. In the list of a place each rank also
 * has the place in the world in brackets.
 */
export function withPeople(
  html: string,
  people: readonly RatedPerson[],
  first = 1,
  flag: string | null = null,
  isPlace = false,
): string {
  const start = html.indexOf('<table', html.indexOf('class="datatable ratingsDatatable"'));
  const end = html.indexOf('</table>', start);
  const head = html.indexOf('<tr >', start);
  if (start < 0 || end < 0 || head < 0) throw new Error('ratings.html has no leaderboard');
  const rows = people.map((person, at) =>
    row(person, first + at, flag ?? (at % 9 === 4 ? null : (FLAGS[at % 8] ?? null)), isPlace),
  );
  return html.slice(0, head) + rows.join('') + html.slice(end);
}

/** The pager as Codeforces draws it for page `page` of `pages` of the list at `path`; nothing for a list of one page. */
export function withPager(html: string, path: string, page: number, pages: number): string {
  const shown = [1, 2, 3, page - 1, page, page + 1, pages - 1, pages].filter((at) => at >= 1 && at <= pages);
  if (pages === 1 && !html.includes('class="pagination"')) return html;
  const items = [...new Set(shown)]
    .sort((a, b) => a - b)
    .flatMap((at, index, all) => [
      ...(index > 0 && at - (all[index - 1] ?? at) > 1 ? ['<li>...</li>'] : []),
      `<li><span class="page-index${at === page ? ' active' : ''}" pageIndex="${String(at)}"><a href="${path}/page/${String(at)}">${String(at)}</a></span></li>`,
    ]);
  const arrow = (to: number, sign: string): string =>
    to < 1 || to > pages
      ? `<span class="inactive">${sign}</span>`
      : `<li><a href="${path}/page/${String(to)}" class="arrow">${sign}</a></li>`;
  const pager = `<div class="pagination">\n    <ul>${arrow(page - 1, '&larr;')}${items.join('\n')}${arrow(page + 1, '&rarr;')}</ul>\n</div>`;
  return replaceOnce(html, /<div class="pagination">[\s\S]*?<\/ul>\s*<\/div>/, 'pager', pages > 1 ? pager : '');
}

const chosenId = (html: string): string => {
  const { start, end } = selectOf(html, 'organizationId');
  const id = /<option value="(\d+)"[^>]* selected="selected">/.exec(html.slice(start, end))?.[1];
  if (!id) throw new Error('the organization page has no chosen option');
  return id;
};

/** What people write as their organization: known ones, a long name, one of nobody else, none, and three schools. */
export const LAB_ORGANIZATIONS = [
  'IIT Guwahati',
  'Tsinghua University',
  'National Research University Higher School of Economics',
  '',
  'IIT (BHU) Varanasi',
  'Orrin Polytechnic of Lab Pages',
  'Google',
  'Moscow School 57',
  'University of Warsaw',
  '',
  'Kestrel Institute of Applied Sciences and Very Long Names of Lab Pages',
  'Delhi Public School R.K.Puram',
  'NIT Silchar',
  'none',
  'University of Tokyo',
  'Marlow High School of Lab Pages',
] as const;
/** How far the highest rating is over the one of today: a record, a little, and often another rank. */
const OVER_TODAY = [0, 41, 186, 0, 327];

/** The people of a saved page, as its rows name them. */
function peopleOfPage(html: string): RatedPerson[] {
  const table = html.slice(html.indexOf('class="datatable ratingsDatatable"'));
  return [
    ...table.matchAll(/<a href="\/profile\/([^"]+)"[\s\S]*?<\/td>\s*<td>\s*\d+\s*<\/td>\s*<td>\s*(\d+)\s*<\/td>/g),
  ].map(([, handle = '', rating]) => ({ handle, rating: Number(rating) }));
}

function saveAnswers(people: readonly RatedPerson[], owner: string): void {
  const joined = (at: number): number => Date.UTC(FIRST_YEAR + ((at * 5) % YEARS), 7, 15) / 1000;
  const users = new Map<string, object>(
    people.map(({ handle, rating }, at) => [
      handle,
      {
        handle,
        rating,
        maxRating: rating + (OVER_TODAY[at % OVER_TODAY.length] ?? 0),
        ...(LAB_ORGANIZATIONS[at % LAB_ORGANIZATIONS.length]
          ? { organization: LAB_ORGANIZATIONS[at % LAB_ORGANIZATIONS.length] }
          : {}),
        ...labName(at),
        ...(at % 5 === 4 ? {} : { registrationTimeSeconds: joined(at) }),
        ...(at % 3 === 0 ? { country: COUNTRY, city: ['Pune', 'Bengaluru', 'New Delhi'][at % 3] } : {}),
      },
    ]),
  );
  users.set(owner, {
    handle: owner,
    ...LAB_OWNER,
    maxRating: LAB_OWNER.rating + 129,
    registrationTimeSeconds: joined(3),
  });
  const handles = people.map(({ handle }) => handle);
  // A profile that knows the lab user from an earlier page asks for the other people only.
  const asked = [handles, handles.filter((handle) => handle !== owner), [owner]];
  for (const address of asked.flatMap(userInfoAddresses)) {
    const answer = join(CACHE_DIR, createHash('sha1').update(address.path).digest('hex'));
    const result = address.handles.map((handle) => users.get(handle));
    writeFileSync(`${answer}.body`, JSON.stringify({ status: 'OK', result }));
    writeFileSync(
      `${answer}.json`,
      JSON.stringify({ status: 200, contentType: 'application/json;charset=UTF-8', path: address.path }),
    );
  }
}

/**
 * Writes the rating lists of places from the saved ratings page, all with invented people: everyone of any time, the
 * country, the city and the organization of the lab user, two other countries, the organization of somebody else and a
 * rare spelling of it. The friends rating gets invented people too, and the people of the saved world page get an
 * answer with an invented peak and organization.
 * Their selects have the real shapes. Registers them in the fixture index and not in `LAB_PAGES`, as the derived
 * profiles are.
 */
export function writeDerivedRatings(): string[] {
  const index = readFixtureIndex();
  const source = readFileSync(join(FIXTURES_DIR, 'ratings.html'), 'utf8');
  const handle = index.vars.handle;
  if (!handle) throw new Error('the fixture index names no signed-in handle');
  const owner = { handle, rating: LAB_OWNER.rating };

  const caption = 'Rating:&nbsp;users&nbsp;participated&nbsp;in&nbsp;recent&nbsp;6&nbsp;months';
  if (!source.includes(caption)) throw new Error('ratings.html has no caption of the last 6 months');
  // The list of a place holds everyone, so its caption is "Rating" alone.
  const everyone = source.replace(caption, 'Rating');
  const countryPage = (name: string, people: number): string =>
    withOnlyOption(
      withOnlyOption(everyone, 'countryName', 'any country', `${name}, ${String(people)}`),
      'cityName',
      'any city',
      null,
    );
  const country = countryPage(COUNTRY, 106423);
  const city = withOnlyOption(country, 'cityName', 'any city', `${CITY}, 1660`);
  const organization = (option: RegExp): string =>
    withChosenOption(everyone, 'organizationId', (text) => option.test(text));
  const own = organization(new RegExp(`^${LAB_OWNER.organization}, \\d{4}$`, 'u'));
  const other = organization(OTHER_ORGANIZATION);
  const rare = organization(RARE_SPELLING);
  const ids = { own: chosenId(own), other: chosenId(other), rare: chosenId(rare) };
  Object.assign(index.vars, { 'own-organization': ids.own, organization: ids.other, spelling: ids.rare });

  const countryPath = `/ratings/country/${COUNTRY}`;
  const ownPath = `/ratings/organization/${ids.own}`;
  const ownPeople = withInactive('g', withOwner(ratedPeople('g', 519, 2480, 1620), owner), 4 * PAGE_ROWS - 560, 2380);
  const friends = readFileSync(join(FIXTURES_DIR, 'ratings-friends.html'), 'utf8');
  const lists = [
    {
      id: 'ratings-friends',
      path: '/ratings/friends/true',
      html: friends,
      people: withOwner(ratedPeople('f', 60, 3240, 1130), owner),
      pages: 1,
      isPlace: true,
    },
    {
      id: 'ratings-any-time',
      path: '/ratings/all/true',
      html: everyone,
      people: ratedPeople('w', PAGE_ROWS, 3720, 2790),
      pages: 2960,
    },
    {
      id: 'ratings-country',
      path: countryPath,
      html: country,
      people: ratedPeople('c', PAGE_ROWS, 3140, 2120),
      pages: 58,
      flag: 'in',
      isPlace: true,
    },
    {
      id: 'ratings-wide-country',
      path: `/ratings/country/${encodeURIComponent(WIDE_COUNTRY)}`,
      html: countryPage(WIDE_COUNTRY, 15204),
      people: ratedPeople('u', PAGE_ROWS, 3560, 1980),
      pages: 11,
      flag: 'us',
      isPlace: true,
    },
    {
      id: 'ratings-small-country',
      path: `/ratings/country/${encodeURIComponent(SMALL_COUNTRY)}`,
      html: countryPage(SMALL_COUNTRY, 812),
      people: withInactive('l', ratedPeople('l', 64, 2340, 610), 22, 1710),
      pages: 1,
      flag: 'lk',
      isPlace: true,
    },
    {
      id: 'ratings-country-58',
      path: `${countryPath}/page/58`,
      html: country,
      people: withInactive('z', ratedPeople('z', 40, 480, 210), 97, 2900),
      page: 58,
      pages: 58,
      flag: 'in',
      isPlace: true,
    },
    {
      id: 'ratings-city',
      path: `${countryPath}/city/${CITY}`,
      html: city,
      people: withInactive('t', withOwner(ratedPeople('t', 95, 2130, 780), owner), 52, 2010),
      pages: 1,
      flag: 'in',
      isPlace: true,
    },
    {
      id: 'ratings-city-large',
      path: `${countryPath}/city/${LARGE_CITY}`,
      html: withOnlyOption(country, 'cityName', 'any city', `${LARGE_CITY}, 3150`),
      people: withInactive('p', ratedPeople('p', 120, 2410, 720), 80, 2050),
      pages: 1,
      flag: 'in',
      isPlace: true,
    },
    ...[1, 2, 3, 4].map((page) => ({
      id: page === 1 ? 'ratings-own-organization' : `ratings-own-organization-${String(page)}`,
      path: page === 1 ? ownPath : `${ownPath}/page/${String(page)}`,
      html: own,
      people: ownPeople.slice((page - 1) * PAGE_ROWS, page * PAGE_ROWS),
      page,
      pages: 4,
      flag: 'in',
      isPlace: true,
    })),
    {
      id: 'ratings-organization',
      path: `/ratings/organization/${ids.other}`,
      html: other,
      people: withInactive('o', ratedPeople('o', 17, 2280, 940), PAGE_ROWS - 17, 2710),
      pages: 5,
      flag: 'in',
      isPlace: true,
    },
    {
      id: 'ratings-spelling',
      path: `/ratings/organization/${ids.rare}`,
      html: rare,
      people: withInactive('s', ratedPeople('s', 61, 2240, 560), 32, 1930),
      pages: 1,
      flag: 'in',
      isPlace: true,
    },
  ];
  for (const { id, path, html, people, pages, page = 1, flag, isPlace } of lists.map((list) => ({
    page: 1,
    flag: null,
    isPlace: false,
    ...list,
  }))) {
    const file = `${id}.html`;
    const rows = withPeople(html, people, (page - 1) * PAGE_ROWS + 1, flag, isPlace);
    writeFileSync(join(FIXTURES_DIR, file), withPager(rows, path.replace(/\/page\/\d+$/, ''), page, pages));
    index.pages[id] = { path, file, status: 200 };
    saveAnswers(people, handle);
  }
  saveAnswers(peopleOfPage(source), handle);
  writeFileSync(join(FIXTURES_DIR, 'index.json'), JSON.stringify(index, null, 2) + '\n');
  return lists.map(({ path }) => path);
}
