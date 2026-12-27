import type { LiveSubmission } from './live-submissions';
import {
  NOTICE_HOLDS_MS,
  noticedVerdict,
  NoticeMatcher,
  onVerdictNoticed,
  readVerdictNotice,
  watchNotices,
} from './verdict-notice';

const wrongOn2 = { verdict: 'WRONG_ANSWER', passed: 1, testset: 'TESTS' };
/** What was noticed stays for the life of the page, so each submission has its own number. */
let nextId = 1;
const submission = (fields: Partial<LiveSubmission> = {}): LiveSubmission => ({
  id: nextId++,
  key: '2294A',
  t: Date.now(),
  verdict: 'TESTING',
  passed: 1,
  ...fields,
});

describe('readVerdictNotice', () => {
  it.each([
    ['Accepted', { verdict: 'OK', passed: 0 }],
    ['Compilation error', { verdict: 'COMPILATION_ERROR', passed: 0 }],
    ['Wrong answer on test 2', wrongOn2],
    ['Time limit exceeded on pretest 14', { verdict: 'TIME_LIMIT_EXCEEDED', passed: 13, testset: 'PRETESTS' }],
  ])('reads the final verdict "%s"', (text, verdict) => {
    expect(readVerdictNotice(` ${text}\n`)).toEqual(verdict);
  });

  it.each([
    'Pretests passed',
    'Pretests and hacks passed',
    'Partial result: 30 points',
    'Rejected on test 1',
    'Skipped',
  ])('leaves "%s" to the API', (text) => {
    expect(readVerdictNotice(text)).toBe('ask');
  });

  it.each([
    '',
    'In queue',
    'Running on test 3',
    'Hacked',
    'Wrong answer on hack 1',
    'Accepted solutions are published now',
    'Announcement: Wrong answer on test 2 of problem B is fixed',
    'Wrong answer on test 2 was a mistake of the judge',
    'ann: Wrong answer on test 2',
  ])('reads no verdict in "%s"', (text) => {
    expect(readVerdictNotice(text)).toBeNull();
  });
});

describe('NoticeMatcher', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the words for the only open submission, for 30 seconds, and tells when they come and go', () => {
    const open = submission();
    const listener = vi.fn();
    const stop = onVerdictNoticed(listener);
    new NoticeMatcher().match(wrongOn2, [open]);
    expect(noticedVerdict(open)).toEqual(wrongOn2);
    expect(listener).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(NOTICE_HOLDS_MS - 1);
    expect(noticedVerdict(open)).toEqual(wrongOn2);
    vi.advanceTimersByTime(100);
    expect(noticedVerdict(open)).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it('shows nothing with two open submissions', () => {
    const open = [submission(), submission()];
    new NoticeMatcher().match(wrongOn2, open);
    expect(open.map(noticedVerdict)).toEqual([null, null]);
  });

  it.each([
    ['is past that test', { passed: 5 }, wrongOn2],
    ['runs on the pretests', { testset: 'PRETESTS' }, wrongOn2],
    ['runs on the pretests', { testset: 'PRETESTS' }, { verdict: 'OK', passed: 0 }],
    ['has run tests', { passed: 1 }, { verdict: 'COMPILATION_ERROR', passed: 0 }],
  ])('shows nothing for a submission that %s', (_name, fields, notice) => {
    const open = submission(fields);
    new NoticeMatcher().match(notice, [open]);
    expect(noticedVerdict(open)).toBeNull();
  });

  it('gives way to the API when that has a verdict or runs a later test', () => {
    const open = submission();
    new NoticeMatcher().match(wrongOn2, [open]);
    expect(noticedVerdict({ ...open, verdict: 'OK', doneAt: Date.now() })).toBeNull();
    expect(noticedVerdict({ ...open, passed: 2 })).toBeNull();
  });

  it('does not give the late notice of a judged submission to the next one', () => {
    const matcher = new NoticeMatcher();
    matcher.followJudged([submission({ ...wrongOn2, doneAt: Date.now() })]);
    const next = submission({ verdict: '', passed: 0 });
    matcher.match(wrongOn2, [next]);
    expect(noticedVerdict(next)).toBeNull();
    matcher.match(wrongOn2, [next]);
    expect(noticedVerdict(next)).toEqual(wrongOn2);
  });

  it('knows that the notice of a judged submission came before the API', () => {
    const matcher = new NoticeMatcher();
    const first = submission();
    matcher.match(wrongOn2, [first]);
    matcher.followJudged([{ ...first, ...wrongOn2, doneAt: Date.now() }]);
    const next = submission({ verdict: '', passed: 0 });
    matcher.match(wrongOn2, [next]);
    expect(noticedVerdict(next)).toEqual(wrongOn2);
  });
});

describe('watchNotices', () => {
  const notice = (text: string): string =>
    `<div class="jGrowl-notification"><div class="close">×</div><div class="header"></div><div class="message">${text}</div></div>`;
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  it('reads the first notice, which comes with its box, and the next ones, until it stops', async () => {
    document.body.innerHTML = '';
    const read = vi.fn();
    const stop = watchNotices(read);
    document.body.insertAdjacentHTML(
      'beforeend',
      `<div id="jGrowl"><div class="jGrowl-notification"></div>${notice('one')}</div>`,
    );
    await settle();
    const box = document.querySelector('#jGrowl');
    box?.insertAdjacentHTML('beforeend', notice('two'));
    await settle();
    expect(read.mock.calls).toEqual([['one'], ['two']]);
    stop();
    box?.insertAdjacentHTML('beforeend', notice('three'));
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('does not read a notice that was there before', async () => {
    document.body.innerHTML = `<div id="jGrowl">${notice('old')}</div>`;
    const read = vi.fn();
    const stop = watchNotices(read);
    document.querySelector('#jGrowl')?.insertAdjacentHTML('beforeend', notice('new'));
    await settle();
    expect(read.mock.calls).toEqual([['new']]);
    stop();
  });
});
