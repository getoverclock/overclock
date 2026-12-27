/**
 * The aside of home with every box Codeforces can send there, in Codeforces' own markup and order. The saved page has no
 * top contributors, no streams and only two forms of a contest. Every name in it is invented.
 */
import { SIDE_BOXES } from './derived-boxes';

export const LAB_HANDLE = 'night_ferry';

export interface LabContest {
  readonly id: number;
  readonly name: string;
  readonly phase?: 'Before contest' | 'Contest is running';
  /** The words of the countdown and its whole time: `['2 days', '51:05:00']`, or one clock for both. */
  readonly time: string | readonly [words: string, title: string];
  readonly hasRegister?: boolean;
  readonly hasExtraRegistration?: boolean;
}

const EXTRA =
  '<div class="notice">*has extra registration<i class="icon-question-sign clickable-title" title="If you are late to register in 5 minutes before the start, you can register later during the extra registration."></i></div>';

function contest(lab: LabContest): string {
  const id = String(lab.id);
  const time = typeof lab.time === 'string' ? lab.time : `<span title="${lab.time[1]}">${lab.time[0]}</span>`;
  const action = lab.hasRegister ? `<br/><a href="/contestRegistration/${id}">Register now &raquo;</a>` : '';
  return `<div style="text-align:center;border-bottom: 1px solid rgb(185, 185, 185);margin:0 -0.5em 0.5em -0.5em;padding: 0 1em 0.5em 1em;">
    <span class='contest-state-phase'>${lab.phase ?? 'Before contest'}</span><br/><a href="/contests/${id}">${lab.name}</a><br/><span class='countdown' noRedirection='true'>${time}</span>${action}${lab.hasExtraRegistration ? EXTRA : ''}
  </div>`;
}

const box = (
  title: string,
  body: string,
  kind = '',
): string => `<div class="roundbox sidebox ${kind} borderTopRound " style="">
  <div class="caption titled">&rarr; ${title}
    <div class="top-links">
    </div>
  </div>
  ${body}
</div>
`;

const foot = (link: string, left = ''): string =>
  `<div class="bottom-links"><table style="width:100%;"><tbody><tr>
    <td style="text-align:left;">${left}</td>
    <td style="text-align:right;">${link}</td>
  </tr></tbody></table></div>`;

const user = (handle: string, color: string): string =>
  `<a href="/profile/${handle}" title="${handle}" class="rated-user user-${color}">${handle}</a>`;

const PEOPLE: readonly (readonly [handle: string, color: string])[] = [
  ['quartz_owlet', 'orange'],
  ['mossy_lantern_7', 'green'],
  ['paper_comet_x', 'red'],
  ['north_ferry_with_two_sails', 'violet'],
  ['tin_kettle_42', 'cyan'],
  ['violet_abacus_', 'blue'],
  ['slow_tide_90', 'gray'],
  ['brick_orchard_', 'red'],
  ['dune_letter_3', 'gray'],
  ['lantern_press_', 'blue'],
];

const people = (title: string, first: number): string => {
  const rows = PEOPLE.map(
    ([handle, color], n) =>
      `<tr><td class="left">${String(n + 1)}</td><td>${user(handle, color)}</td><td>${String(first - n * 17)}</td></tr>`,
  );
  return box(
    title,
    `<table class="rtable "><tbody><tr><th class="left" style="width:2.25em;">#</th><th>User</th><th style="width:5em;">Rating</th></tr>${rows.join('')}</tbody></table>
  ${foot('<a href="/ratings">View all &rarr;</a>', '<a href="/ratings/countries">Countries</a> | <a href="/ratings/cities">Cities</a>')}`,
    'top-contributed',
  );
};

const TITLES = [
  'Codeforces Round 1187 (Div. 2)',
  'How do you keep a training log that you really read again after a month?',
  'Editorial of Educational Round 230',
  '[Tutorial] Segment trees on a circle, with pictures and code',
  'Accepted with map, time limit with unordered_map: why?',
  'A small tool that draws a tree',
  'What I learned from 100 days of easy problems',
  'Results of the Harbor Lights Cup',
  'Team wanted for the spring season',
  'Rules for language versions: ask here',
];
/** The posts of the recent actions, the first one of the list first. */
export const LAB_POSTS: readonly number[] = Array.from({ length: 25 }, (_, n) => 9001 + n);

const image = (words: string, file: string): string =>
  `<img alt="${words}" title="${words}" src="//codeforces.com/codeforces.org/s/99633/images/icons/${file}" style="vertical-align:middle;"/>`;
const COMMENT = image('New comment(s)', 'comment-12x12.png');
const MARKS = [
  COMMENT,
  COMMENT,
  COMMENT,
  image('Text created or updated', 'x-update-12x12.png'),
  COMMENT,
  `${COMMENT}\n${image('Necropost', 'hourglass.png')}`,
];

const actions = LAB_POSTS.map((id, n) => {
  const [handle, color] = PEOPLE[n % PEOPLE.length] ?? ['', ''];
  return `<li><div style="font-size:0.9em;padding:0.5em 0;">
${user(handle, color)}        &rarr;
        <a href="/blog/entry/${String(id)}">${TITLES[n % TITLES.length] ?? ''}</a>
&nbsp;&nbsp;${MARKS[n % MARKS.length] ?? ''}
</div></li>`;
});

/** `html`, the saved home page, with the whole invented aside. Without contests it has no box of contests. */
export function withHomeAside(html: string, contests: readonly LabContest[]): string {
  const aside = /(<div id="sidebar"[^>]*>)[\s\S]*?(<\/div>\s*<div id="pageContent")/;
  if (!aside.test(html)) throw new Error('the page has no aside before its content');
  const boxes = [
    contests.length ? box('Pay attention', `<div style="padding: 0.5em;">${contests.map(contest).join('')}</div>`) : '',
    SIDE_BOXES.Streams,
    people('Top rated', 3712),
    people('Top contributors', 187),
    box(
      'Recent actions',
      `<div class="recent-actions"><ul>${actions.join('')}</ul></div>${foot('<a href="/recent-actions">Detailed &rarr;</a>')}`,
    ),
  ];
  return html
    .replace(aside, (_, start: string, end: string) => start + boxes.join('') + end)
    .replace(
      /<a href="\/profile\/[^"]*">[^<]*<\/a>(\s*\|\s*<a href="[^"]*\/logout">)/,
      (_, rest: string) => `<a href="/profile/${LAB_HANDLE}">${LAB_HANDLE}</a>${rest}`,
    );
}

/**
 * The answer of the API method `recentActions` at `now`, in milliseconds: something happened on the first post 4
 * minutes ago and on each next one later in the past. `fresh` posts have 2 comments of the last day each.
 */
export function recentActionsAnswer(now: number, fresh: number): string {
  const seconds = Math.floor(now / 1000);
  const comment = (post: number, id: number, at: number): unknown => ({
    timeSeconds: at,
    blogEntry: { id: post, title: 'A post' },
    comment: { id, creationTimeSeconds: at, commentatorHandle: 'paper_comet_x', text: 'A comment' },
  });
  const result = LAB_POSTS.flatMap((post, n) => {
    const at = seconds - 240 * (n + 1) ** 2;
    if (n >= fresh) return [comment(post, n * 10, Math.min(at, seconds - 90_000 - n * 3600))];
    return [comment(post, n * 10, at), comment(post, n * 10 + 1, at - 60)];
  });
  return JSON.stringify({ status: 'OK', result });
}
