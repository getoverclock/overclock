/**
 * The page of chosen contests, `/contests/2299,2300`, which the site links from its "Pay attention" box and Overclock
 * from the next contest. Codeforces draws it with the table of the past contests, whatever the contests are, with no
 * filter beside it and a note under it. The mirror has no copy, so it is made from the saved contest list.
 */

const ROW = /<tr\s[^>]*data-contestId="(\d+)"[\s\S]*?<\/tr>/gi;

export const chosenContestsPath = (ids: readonly number[]): string => `/contests/${ids.join(',')}`;

function indexAfter(html: string, text: string, from = 0): number {
  const at = html.indexOf(text, from);
  if (at < 0) throw new Error(`the saved contest list has no ${text}`);
  return at;
}

/**
 * What Codeforces writes over the table in the last minutes before a round. The two elements and their classes were
 * read on the real page; the words, the inline styles and the place are assumed, since the page exists only then.
 */
const COUNTDOWN_BLOCK =
  '<div class="contest-state-phase" style="text-align:center;font-size:1.4rem;">Before the contest</div>' +
  '<div class="countdown" style="text-align:center;font-size:2rem;margin:0.5em 0 1em;">00:09:41</div>';

/** The saved contest list with only the contests `ids`, in the one table Codeforces draws for them. */
export function withChosenContests(html: string, ids: readonly number[], isBeforeRound = false): string {
  const rows = new Map([...html.matchAll(ROW)].map(([markup, id]) => [Number(id), markup]));
  const chosen = ids.map((id) => {
    const row = rows.get(id);
    if (!row) throw new Error(`the saved contest list has no contest ${String(id)}`);
    return row;
  });

  const filterTitle = indexAfter(html, 'Past contests filter');
  const filterFrom = html.lastIndexOf('<div class="roundbox sidebox', filterTitle);
  const filter = html.slice(filterFrom, indexAfter(html, '<div class="roundbox sidebox', filterTitle));
  const content = indexAfter(html, '<div id="pageContent"');

  const list = indexAfter(html, '<div class="datatable"', content);
  const table = indexAfter(html, '<div class="contests-table"', list);
  const firstRow = indexAfter(html, '<tr', indexAfter(html, '</tr>', indexAfter(html, '<table', table)));
  const lastRow = indexAfter(html, '</table>', firstRow);
  const pages = indexAfter(html, '<div class="pagination">', lastRow);
  const pagesEnd = indexAfter(html, '</ul>', pages);
  const afterPages = indexAfter(html, '</div>', pagesEnd) + '</div>'.length;

  return (
    html.slice(0, list) +
    (isBeforeRound ? COUNTDOWN_BLOCK : '') +
    html.slice(table, firstRow).replace('Past contests', 'Contests') +
    chosen.join('\n') +
    html.slice(lastRow, pages) +
    '<div class="notice small">Only the chosen contests are shown. To see all contests, click <a href="/contests">the link</a>.</div>' +
    html.slice(afterPages)
  ).replace(filter, '');
}

/** One contest of the page during a round. `form` is what stands around the table: `past` was read on the real page. */
export interface RoundPage {
  readonly form: 'past' | 'list';
  readonly contests: readonly RoundContest[];
}

export interface RoundContest {
  readonly name: string;
  /** Registered, free to register for the whole round, or too late for it. */
  readonly registration: 'registered' | 'open' | 'closed';
  readonly writers: readonly string[];
  /** Where the contest stands; it runs when this is left out. */
  readonly state?: RoundState;
}

/**
 * `hacking` was read on the real page after a round: the results are preliminary and a countdown runs. The words of
 * `testing` stand on the saved list. The others are assumed: `preliminary` has a link and no countdown, and `unknown`
 * has words that Overclock does not know.
 */
export type RoundState = 'before' | 'running' | 'ending' | 'hacking' | 'testing' | 'preliminary' | 'unknown';

const LONG_NAME =
  'Codeforces Round 1138 (Div. 1, based on the Finals of the International Olympiad of Example Schools)';
const three = { name: 'Codeforces Round 1138 (Div. 3)', writers: ['MikeMirzayanov'] };
const one = { name: 'Codeforces Round 1136 (Div. 1)', writers: ['MikeMirzayanov', 'tourist'] };
const two = { name: 'Codeforces Round 1137 (Div. 2)', writers: ['MikeMirzayanov', 'tourist'] };

/** The page during a round and around it, for the cases that the checks judge. */
export const ROUND_PAGES: Readonly<Record<string, RoundPage>> = {
  running: { form: 'past', contests: [{ ...three, registration: 'open' }] },
  'running-list': { form: 'list', contests: [{ ...three, registration: 'open' }] },
  'running-registered': { form: 'past', contests: [{ ...three, registration: 'registered' }] },
  'running-closed': { form: 'past', contests: [{ ...three, registration: 'closed' }] },
  'running-ends': { form: 'past', contests: [{ ...three, registration: 'closed', state: 'ending' }] },
  before: { form: 'past', contests: [{ ...three, registration: 'open', state: 'before' }] },
  'before-registered': { form: 'past', contests: [{ ...three, registration: 'registered', state: 'before' }] },
  hacking: { form: 'past', contests: [{ ...three, registration: 'closed', state: 'hacking' }] },
  testing: { form: 'past', contests: [{ ...three, registration: 'closed', state: 'testing' }] },
  preliminary: { form: 'past', contests: [{ ...three, registration: 'closed', state: 'preliminary' }] },
  unknown: { form: 'past', contests: [{ ...three, registration: 'closed', state: 'unknown' }] },
  'no-writer': { form: 'past', contests: [{ name: 'Example School Olympiad', registration: 'closed', writers: [] }] },
  'running-several': {
    form: 'past',
    contests: [
      { name: LONG_NAME, registration: 'closed', writers: ['MikeMirzayanov', 'tourist', 'Um_nik', 'jiangly'] },
      { name: 'Codeforces Round 1138 (Div. 2)', registration: 'registered', writers: ['MikeMirzayanov'] },
    ],
  },
  'running-three': {
    form: 'past',
    contests: [
      { ...one, registration: 'closed' },
      { ...two, registration: 'registered' },
      { ...three, registration: 'open' },
    ],
  },
  'over-three': {
    form: 'past',
    contests: [
      { ...one, registration: 'closed', state: 'hacking' },
      { ...two, registration: 'closed', state: 'testing' },
      { ...three, registration: 'closed', state: 'preliminary' },
    ],
  },
  'running-four': {
    form: 'past',
    contests: [one, two, three, { ...three, name: 'Codeforces Round 1139 (Div. 4)' }].map((contest) => ({
      ...contest,
      registration: 'closed',
    })),
  },
};

const ROUND_IDS = [2291, 2299, 2300, 2301];
export const roundPath = ({ contests }: RoundPage): string => chosenContestsPath(ROUND_IDS.slice(0, contests.length));

function stateCell(page: string, state: RoundState): string {
  const small = 'style="font-size:0.8em;"';
  const results = (words: string): string => `<div><a href="${page}/standings">${words}</a></div>`;
  switch (state) {
    case 'before':
      return '<div>Before start</div><div><span class="countdown" noRedirection="true">16:38:55</span></div>';
    case 'hacking':
      return `<div><a href="${page}/standings">Preliminary results</a><div class="smaller" style="margin-top: 0.5em;">open hacking: <span class="countdown" noRedirection="true" textBeforeRedirect="The open hacking phase is finished, all the solutions will be rejudged on hacks soon.">11:49:10</span></div></div>`;
    case 'testing':
      return `${results('Preliminary results')}<div ${small}>System testing: 38%</div>`;
    case 'preliminary':
      return results('Preliminary results');
    case 'unknown':
      return `${results('Current standings')}<div ${small}>The jury checks the results</div>`;
    default:
      return `${results('Current standings')}<div style="font-size:0.8em;margin-top:0.5em;">Running</div><div ${small}><span redirectUrl="${page}/standings" class="countdown">${state === 'ending' ? '00:00:08' : '01:51:05'}</span></div>`;
  }
}

function roundRow(id: number, { name, registration, writers, state = 'running' }: RoundContest): string {
  const people = `<a class="contestParticipantCountLinkMargin" title="Registered" href="/contestRegistrants/${String(id)}"><span style="white-space:nowrap"><img style="vertical-align: middle;" src="//codeforces.com/codeforces.org/s/99633/images/icons/user.png"/><span class="thinnbsp">&nbsp;</span></span>x22361</a>`;
  const action = {
    registered: `<span class="welldone">Registration completed</span>${people}`,
    open: `<a href="/contestRegistration/${String(id)}" class="red-link">Register &raquo;</a>${people}<div>Until closing <span class="countdown">01:51:05</span></div>`,
    closed: `Registration closed${people}`,
  }[registration];
  const page = `/contest/${String(id)}`;
  // The red link and the plain one were read on the real page, during a round and after it.
  const enter = {
    before: '',
    running: `<a class="red-link" style="font-size: 0.8em;" href="${page}">Enter &raquo;</a><br/>`,
    over: `<a style="font-size: 0.8em;" href="${page}">Enter</a><br/>`,
  }[state === 'before' ? 'before' : state === 'running' || state === 'ending' ? 'running' : 'over'];
  return `<tr data-contestId="${String(id)}">
<td>${name}<br/>${enter}</td>
<td class="small">${writers.map((handle) => `<a href="/profile/${handle}" class="rated-user user-admin">${handle}</a><br/>`).join('')}</td>
<td><a href="https://www.timeanddate.com/worldclock/fixedtime.html?day=8&amp;month=12&amp;year=2026&amp;hour=16&amp;min=30&amp;sec=0&amp;p1=166" target="_blank"><span class="format-time" data-locale="en">Dec/08/2026 16:30</span></a></td>
<td>02:30</td>
<td class="state">${stateCell(page, state)}</td>
<td style="font-size:0.8em;">${action}</td>
</tr>`;
}

/** The page has no aside during a round, so the list is as wide as the content. */
function withoutAside(html: string): string {
  const content = indexAfter(html, '<div id="pageContent"');
  const whole = html.slice(0, indexAfter(html, '<div id="sidebar"')) + html.slice(content);
  return whole.replace(/(<div id="pageContent"[^>]*?) class="content-with-sidebar"/, '$1');
}

/**
 * The page Codeforces serves while a round runs and just after it: one table with the columns of the upcoming list, only
 * the contests of the round in it, no title that names a list, and a note with the link to all contests.
 */
export function withRunningRound(html: string, { form, contests }: RoundPage): string {
  const base = withChosenContests(html, [2299]);
  const from = indexAfter(html, '<div class="datatable"', indexAfter(html, '<div class="contestList">'));
  const head = html
    .slice(from, indexAfter(html, '</tr>', from) + '</tr>'.length)
    .replace('Current or upcoming contests', 'Contests');
  const rows = contests.map((contest, index) => roundRow(ROUND_IDS[index] ?? 0, contest));
  const table = `${head}${rows.join('\n')}</table></div></div>`;
  const start = indexAfter(base, '<div class="contests-table"');
  const note = indexAfter(base, '<div class="notice small">Only the chosen', start);
  const end = indexAfter(base, '</div>', note) + '</div>'.length;
  const noteToAll =
    '<div class="notice small" style="float: right">* To view the complete list, click <a href="/contests?complete=true">the link</a>.</div>';
  // The note stands in the block of the past contests, whose end tag is the next one after it.
  return form === 'past'
    ? withoutAside(`${base.slice(0, start)}<div class="contests-table">${table}${noteToAll}${base.slice(end)}`)
    : base.slice(0, start) + table + noteToAll + base.slice(end).replace('</div>', '');
}
