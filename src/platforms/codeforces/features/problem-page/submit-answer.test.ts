import { readSubmitAnswer, type SentSubmit, type SubmitAnswer } from './submit-answer';

const sent: SentSubmit = {
  address: 'https://codeforces.com/contest/2294/problem/B?csrf_token=x',
  key: '2294B',
  handle: 'Tester',
  knownIds: new Set(['70']),
};

interface Row {
  readonly id?: string;
  readonly handle?: string;
  readonly problem?: string;
  readonly time?: string;
}

const row = ({ id = '77', handle = 'tester', problem = '/contest/2294/problem/B', time = 'Dec/19/2026 19:26' }: Row) =>
  `<tr data-submission-id="${id}"><td><span class="format-time">${time}</span></td>
   <td><a href="/profile/${handle}">${handle}</a></td><td><a href="${problem}">B</a></td></tr>`;
const myPage = (...rows: Row[]): string =>
  `<table>${rows.map(row).join('')}</table>
   <div id="footer">Server time: <span class="format-timewithseconds">Dec/19/2026 19:26:16</span></div>`;

function read(
  html: string,
  { status = 200, path = '/contest/2294/my', headers = {} }: { status?: number; path?: string; headers?: object } = {},
  submit = sent,
): SubmitAnswer {
  const url = `https://codeforces.com${path}`;
  return readSubmitAnswer({ status, url, headers: new Headers({ ...headers }) }, html, submit, 3000);
}
const FORM_PATH = '/contest/2294/problem/B';

describe('readSubmitAnswer on the page of the submissions', () => {
  it('takes the new row of this person and problem, also below another one', () => {
    expect(read(myPage({ id: '78', problem: '/contest/2294/problem/A' }, {}))).toEqual({ kind: 'accepted', id: '77' });
    expect(read(myPage({ time: '19.12.2026 19:25' }))).toEqual({ kind: 'accepted', id: '77' });
  });

  it.each([
    ['of another problem', { problem: '/contest/2294/problem/A' }],
    ['of another person', { handle: 'somebody' }],
    ['that is older than the press', { time: 'Dec/19/2026 19:24' }],
    ['that was known before', { id: '70' }],
    ['without a time', { time: '' }],
  ])('does not take a row %s', (_name, wrong) => {
    expect(read(myPage(wrong))).toEqual({ kind: 'unknown', status: 200 });
  });

  it('does not choose between two rows that fit', () => {
    expect(read(myPage({}, { id: '78' })).kind).toBe('unknown');
  });

  it('knows nothing when the page fails after Codeforces took the code', () => {
    expect(read('<h1>502 Bad Gateway</h1>', { status: 502 })).toEqual({ kind: 'unknown', status: 502 });
    const check = { status: 403, headers: { 'cf-mitigated': 'challenge' } };
    expect(read('', check)).toEqual({ kind: 'unknown', status: 403 });
  });
});

describe('readSubmitAnswer elsewhere', () => {
  it("gives Codeforces' own words for a refusal", () => {
    const html = '<span class="error"></span><span class="error"> You have submitted exactly the same code </span>';
    expect(read(html, { path: FORM_PATH })).toMatchObject({
      kind: 'refused',
      reason: 'You have submitted exactly the same code',
    });
  });

  it.each([
    ['a check by its header', 403, { headers: { 'cf-mitigated': 'challenge' } }, '', 'check'],
    ['a check by its page', 503, {}, '<script>window._cf_chl_opt = {};</script>', 'check'],
    ['a block', 403, {}, '<div id="cf-error-details"></div>', 'block'],
    ['a sign in page', 200, { path: '/enter' }, '', 'signed-out'],
    ['too many requests', 429, {}, '', 'busy'],
  ])('knows %s', (_name, status, where, html, reason) => {
    expect(read(html, { status, path: FORM_PATH, ...where })).toEqual({ kind: 'stopped', reason, status });
  });

  it('names a plain 403 a refusal, and leaves a failing server or an unclear page open', () => {
    expect(read('', { status: 403, path: FORM_PATH }).kind).toBe('refused');
    for (const status of [200, 500, 502, 503]) expect(read('', { status, path: FORM_PATH }).kind).toBe('unknown');
    const ofCloudflare = '<div id="cf-error-details">Bad gateway</div>';
    expect(read(ofCloudflare, { status: 502, path: FORM_PATH }).kind).toBe('unknown');
    expect(read('', { path: '/' }).kind).toBe('unknown');
  });

  it("does not take the script of Cloudflare's bot detection on a normal page for a check", () => {
    const html = '<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script>';
    expect(read(html, { path: FORM_PATH }).kind).toBe('unknown');
  });
});
