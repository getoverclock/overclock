import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { LAB_DIR, readFixtureIndex } from './paths';

const FIXTURES_DIR = join(LAB_DIR, 'fixtures');
const CACHE_DIR = join(LAB_DIR, 'cache');
/** As `userInfoBatches` in `api/queries.ts` splits: the answer is saved under the address the extension asks for. */
const USER_INFO_URL_BASE = 'https://codeforces.com/api/user.info?handles=';
const USER_INFO_URL_LIMIT = 6000;
const NOW_S = Date.UTC(2026, 11, 22) / 1000;
const DAY_S = 86_400;

/** Most people follow few others: short lists end inside the window, where the footer shows every wrong height. */
export const LAB_FRIEND_COUNTS = [0, 1, 3, 12, 60, 500] as const;

/** One invented person, as `user.info` answers for them. */
export interface LabFriend {
  readonly handle: string;
  readonly rating?: number;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly country?: string;
  readonly organization?: string;
  readonly avatar?: string;
  readonly lastOnlineTimeSeconds?: number;
}

const RANKS = [
  [3000, 'legendary grandmaster', 'legendary'],
  [2600, 'international grandmaster', 'red'],
  [2400, 'grandmaster', 'red'],
  [2300, 'international master', 'orange'],
  [2100, 'master', 'orange'],
  [1900, 'candidate master', 'violet'],
  [1600, 'expert', 'blue'],
  [1400, 'specialist', 'cyan'],
  [1200, 'pupil', 'green'],
  [0, 'newbie', 'gray'],
] as const;
const FIRST = ['Ishaan', 'Ananya', 'Rohan', 'Meera', 'Kabir', 'Tanvi', 'Haruto', 'Yui', 'Zofia', 'Lukas', 'Élodie'];
const LAST = ['Verma', 'Rao', 'Kulkarni', 'Iyer', 'Sethi', 'Mizuno', 'Arai', 'Malec', 'Brandt', 'Roux', 'Hrytsak'];
const OWN_INSTITUTE = 'IIT Guwahati';
/** Where the third of the people outside the first institute study: 7 in one, 3 in the next, single ones, none. */
const ELSEWHERE = [
  ...Array<string>(7).fill('NIT Silchar'),
  ...Array<string>(3).fill('Kestrel College of Lab Pages'),
  'BITS Pilani',
  'Marlow School of Lab Pages',
  'Orrin Polytechnic of Lab Pages',
  'Tessel Systems of Lab Pages',
  ...Array<string>(6).fill(''),
];
/** What the public profile of the lab user says in every derived page. */
export const LAB_OWNER = { rating: 1700, organization: OWN_INSTITUTE, country: 'India', city: 'Guwahati' } as const;

/** An invented name; every ninth person gave none. */
export const labName = (at: number): { firstName?: string; lastName?: string } =>
  at % 9 === 5 ? {} : { firstName: FIRST[at % FIRST.length] ?? '', lastName: LAST[(at * 5 + 3) % LAST.length] ?? '' };

const COUNTRIES = ['Japan', 'Poland', 'Germany', 'France', 'Ukraine', 'Poland'];
const COLORS = ['#3b5bdb', '#0f766e', '#b3261e', '#6d28d9', '#b45309', '#334155'];

const drawnFace = (at: number): string => {
  const back = encodeURIComponent(COLORS[at % COLORS.length] ?? '');
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'%3E%3Cpath fill='${back}' d='M0 0h36v36H0z'/%3E%3Ccircle cx='18' cy='14' r='7' fill='%23f0c8a0'/%3E%3Cellipse cx='18' cy='34' rx='13' ry='11' fill='%23ffffff'/%3E%3C/svg%3E`;
};

/** `total` invented people, with every case that can break a cell among the first 60. */
export function labFriends(total: number): LabFriend[] {
  return Array.from({ length: total }, (_, k): LabFriend => {
    const at = k % 60;
    const round = Math.floor(k / 60);
    const isElsewhere = at % 3 === 2;
    const organization = isElsewhere ? (ELSEWHERE[(at - 2) / 3] ?? '') : OWN_INSTITUTE;
    const number = String(k + 1).padStart(3, '0');
    const hasNoName = [9, 20, 33, 47, 56].includes(at);
    const country = [12, 20, 41, 56].includes(at)
      ? ''
      : isElsewhere
        ? (COUNTRIES[at % COUNTRIES.length] ?? '')
        : 'India';
    return {
      handle: at === 4 ? `oc_lab_f${number}_segment_tree_` : `oc_lab_f${number}`,
      ...(at === 56 ? {} : { rating: 3150 - at * 37 - (at % 5) * 23 - round }),
      ...(at === 7
        ? { firstName: 'Maximilian Alexander', lastName: 'Rosenthaler' }
        : hasNoName
          ? {}
          : { firstName: FIRST[at % FIRST.length] ?? '', lastName: LAST[(at * 5 + 3) % LAST.length] ?? '' }),
      ...(country ? { country } : {}),
      ...(organization ? { organization } : {}),
      avatar: at % 4 === 1 ? 'https://userpic.codeforces.org/no-avatar.jpg' : drawnFace(k),
      lastOnlineTimeSeconds: NOW_S - ((at * 13) % 400) * DAY_S,
    };
  });
}

function friendRow({ handle, rating }: LabFriend, at: number): string {
  const [, rank, color] = RANKS.find(([min]) => (rating ?? 0) >= min) ?? RANKS[9];
  const title =
    rating === undefined ? `Unrated, ${handle}` : `${rank.replace(/\b[a-z]/g, (c) => c.toUpperCase())} ${handle}`;
  const label =
    color === 'legendary'
      ? `<span class="legendary-user-first-letter">${handle.charAt(0)}</span>${handle.slice(1)}`
      : handle;
  return `<tr>
<td>${String(at + 1)}</td>
<td style="text-align:left;"><a href="/profile/${handle}" title="${title}" class="rated-user user-${rating === undefined ? 'black' : color}">${label}</a></td>
<td><img class="removeFriend friendStar" friendUserId="${String(900_000_000 + at)}" title="Remove ${handle} from friends" src="//codeforces.com/codeforces.org/s/99633/images/icons/star_yellow_24.png"/></td>
</tr>`;
}

/** The saved friends page with the rows of `friends` in place of its own, in a scattered order. */
export function withFriendRows(html: string, friends: readonly LabFriend[]): string {
  const star = html.indexOf('class="removeFriend friendStar"');
  const start = html.lastIndexOf('<tbody>', star) + '<tbody>'.length;
  const end = html.indexOf('</tbody>', star);
  if (star < 0 || start < '<tbody>'.length || end < 0) throw new Error('friends.html has no friends table');
  return html.slice(0, start) + friends.map(friendRow).join('\n') + html.slice(end);
}

export function userInfoAddresses(handles: readonly string[]): { path: string; handles: string[] }[] {
  const batches: string[][] = [];
  let length = Infinity;
  for (const handle of handles) {
    const added = encodeURIComponent(`;${handle}`).length;
    if (length + added > USER_INFO_URL_LIMIT) {
      batches.push([]);
      length = USER_INFO_URL_BASE.length;
    }
    batches.at(-1)?.push(handle);
    length += added;
  }
  return batches.map((batch) => ({
    path: `/api/user.info?handles=${encodeURIComponent(batch.join(';'))}`,
    handles: batch,
  }));
}

/**
 * Writes `/friends?people=<n>` for every count of `LAB_FRIEND_COUNTS` from the saved friends page, with invented people, and saves
 * their `user.info` answers. No handle, name or picture belongs to a person.
 */
export function writeDerivedFriends(): string[] {
  const index = readFixtureIndex();
  const source = readFileSync(join(FIXTURES_DIR, 'friends.html'), 'utf8');
  const owner = index.vars.handle;
  if (!owner) throw new Error('the fixture index names no signed-in handle');
  const paths = LAB_FRIEND_COUNTS.map((total) => {
    const friends = labFriends(total);
    // Neighbours in Codeforces' list have nothing in common, so a sort or a grouping moves nearly every row.
    const listed = friends.map((_, at) => friends[(at * 23) % total]).filter((friend) => friend !== undefined);
    const id = `friends-${String(total)}`;
    const path = `/friends?people=${String(total)}`;
    const file = `${id}.html`;
    writeFileSync(join(FIXTURES_DIR, file), withFriendRows(source, listed));
    index.pages[id] = { path, file, status: 200 };
    const users = new Map<string, LabFriend>(friends.map((friend) => [friend.handle, friend]));
    users.set(owner, { handle: owner, ...LAB_OWNER });
    for (const address of userInfoAddresses([...listed.map(({ handle }) => handle), owner])) {
      const answer = join(CACHE_DIR, createHash('sha1').update(address.path).digest('hex'));
      const result = address.handles.map((handle) => users.get(handle));
      writeFileSync(`${answer}.body`, JSON.stringify({ status: 'OK', result }));
      writeFileSync(
        `${answer}.json`,
        JSON.stringify({ status: 200, contentType: 'application/json;charset=UTF-8', path: address.path }),
      );
    }
    return path;
  });
  writeFileSync(join(FIXTURES_DIR, 'index.json'), JSON.stringify(index, null, 2) + '\n');
  return paths;
}
