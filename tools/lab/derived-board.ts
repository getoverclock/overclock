/**
 * The contest list with other upcoming contests, for the cards of Board. The markup is Codeforces' own, as the saved list
 * and the pages of a round have it (derived-contests.ts); the contests are invented and have invented writers.
 */

interface BoardContest {
  readonly name: string;
  /** In the time of the site, as it writes it: "Dec/22/2026 17:35". */
  readonly start: string;
  readonly length?: string;
  readonly state?: 'before' | 'running' | 'testing' | 'hacking';
  readonly registration?: 'open' | 'registered' | 'closed' | 'waiting';
  readonly writers?: readonly string[];
  readonly people?: number;
}

/** Every state and every kind of plate a card can have, in the order of the page: by start. */
export const BOARD_CONTESTS: readonly BoardContest[] = [
  {
    name: 'Codeforces Round 1201 (Div. 1, Rated, Prizes!, based on the Finals of the International Olympiad of Example Schools)',
    start: 'Dec/19/2026 12:00',
    state: 'testing',
    registration: 'closed',
    writers: ['first_writer', 'second_writer', 'third_writer', 'a_writer_with_long_name', 'fifth_writer'],
    people: 18412,
  },
  {
    name: 'Educational Codeforces Round 1202 (Rated for Div. 2)',
    start: 'Dec/19/2026 14:00',
    state: 'hacking',
    registration: 'closed',
    people: 20118,
  },
  {
    name: 'Codeforces Round 1203 (Div. 1 + Div. 2)',
    start: 'Dec/19/2026 18:35',
    length: '03:00',
    state: 'running',
    registration: 'registered',
    writers: ['first_writer', 'second_writer', 'third_writer'],
    people: 24119,
  },
  { name: 'Codeforces Round 1204 (Div. 4)', start: 'Dec/20/2026 17:35', writers: ['fourth_writer'], people: 412 },
  {
    name: 'Codeforces Round 1205 (Div. 3)',
    start: 'Dec/21/2026 17:35',
    registration: 'registered',
    writers: ['a_writer_with_a_very_long_name'],
    people: 9600,
  },
  { name: 'Codeforces Global Round 120', start: 'Dec/22/2026 17:35', registration: 'closed', people: 12 },
  { name: 'Codeforces Round 1206 (Div. 2)', start: 'Dec/23/2026 17:35', writers: ['x', 'y'], people: 1 },
  {
    name: '2026-2027 ICPC, NERC, Northern Eurasia Onsite (Unrated, Online Mirror, ICPC Rules, Teams Preferred)',
    start: 'Dec/24/2026 11:00',
    length: '05:00',
    people: 2577,
  },
  { name: 'Good Bye 2026', start: 'Dec/29/2026 17:35', length: '03:00', registration: 'waiting' },
  { name: 'Hello 2027', start: 'Jan/05/2027 17:35', length: '03:00', registration: 'waiting', writers: ['x'] },
  { name: 'Kotlin Heroes: Episode 14', start: 'Jan/07/2027 17:35', length: '1:00:00', registration: 'waiting' },
  { name: 'April Fools Day Contest 2027', start: 'Apr/01/2027 17:35', registration: 'waiting' },
];

const FIRST_ID = 2700;
export const boardId = (index: number): string => String(FIRST_ID + index);

const small = 'style="font-size:0.8em;"';

function stateCell(page: string, state: BoardContest['state']): string {
  const results = (words: string): string => `<div><a href="${page}/standings">${words}</a></div>`;
  switch (state) {
    case 'running':
      return `${results('Current standings')}<div ${small}>Running</div><div ${small}><span redirectUrl="${page}/standings" class="countdown">01:51:05</span></div>`;
    case 'testing':
      return `${results('Preliminary results')}<div ${small}>System testing: 38%</div>`;
    case 'hacking':
      return `<div><a href="${page}/standings">Preliminary results</a><div class="smaller" style="margin-top: 0.5em;">open hacking: <span class="countdown" noRedirection="true">11:49:10</span></div></div>`;
    default:
      return 'Before start <span noRedirection="true" class="countdown">70:09:00</span>';
  }
}

function boardRow(contest: BoardContest, index: number): string {
  const { name, start, length = '02:00', state = 'before', registration = 'open', writers = [], people } = contest;
  const id = boardId(index);
  const page = `/contest/${id}`;
  const count = people
    ? `<a class="contestParticipantCountLinkMargin" title="Registered" href="/contestRegistrants/${id}"><span style="white-space:nowrap"></span>x${String(people)}</a>`
    : '';
  const action = {
    open: `<a href="/contestRegistration/${id}" class="red-link">Register &raquo;</a>${count}<div>Until closing <span class="countdown">70:09:00</span></div>`,
    registered: `<span class="welldone">Registration completed</span>${count}`,
    closed: `Registration closed${count}`,
    waiting: 'Before registration <span class="countdown">46:09:00</span>',
  }[registration];
  const enter = {
    before: '',
    running: `<br/><a class="red-link" ${small} href="${page}">Enter &raquo;</a><br/>`,
    testing: `<br/><a ${small} href="${page}">Enter</a><br/>`,
    hacking: `<br/><a ${small} href="${page}">Enter</a><br/>`,
  }[state];
  return `<tr data-contestId="${id}">
<td>${name}${enter}</td>
<td class="small">${writers.map((handle) => `<a href="/profile/${handle}" class="rated-user user-blue">${handle}</a><br/>`).join('')}</td>
<td><a href="https://www.timeanddate.com/worldclock/fixedtime.html" target="_blank"><span class="format-time" data-locale="en">${start}</span></a></td>
<td>${length}</td>
<td class="state">${stateCell(page, state)}</td>
<td ${small}>${action}</td>
</tr>`;
}

/** `html` with these contests of `BOARD_CONTESTS` as its upcoming list. */
export function withBoardContests(html: string, indexes: readonly number[]): string {
  const list = html.indexOf('<table', html.indexOf('<div class="contestList">'));
  const from = html.indexOf('</tr>', list) + '</tr>'.length;
  const to = html.indexOf('</table>', from);
  if (list < 0 || from < '</tr>'.length || to < 0) throw new Error('the saved contest list has no upcoming table');
  const rows = indexes.flatMap((index) => {
    const contest = BOARD_CONTESTS[index];
    return contest ? [boardRow(contest, index)] : [];
  });
  return html.slice(0, from) + rows.join('\n') + html.slice(to);
}
