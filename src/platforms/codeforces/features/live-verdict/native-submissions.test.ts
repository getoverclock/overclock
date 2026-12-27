import { failedSubmissionFromVerdict, findWaitingSubmissions, problemFromLink } from './native-submissions';

const noRound = (): null => null;

describe('problemFromLink', () => {
  it('reads contest, gym and problemset links', () => {
    expect(problemFromLink('/contest/1932/problem/C')).toEqual({ contestId: 1932, index: 'C' });
    expect(problemFromLink('/gym/102001/problem/B1')).toEqual({ contestId: 102001, index: 'B1' });
    expect(problemFromLink('/problemset/problem/1932/C')).toEqual({ contestId: 1932, index: 'C' });
  });

  it('returns an empty problem for other links', () => {
    expect(problemFromLink('')).toEqual({ contestId: 0, index: '' });
  });
});

describe('failedSubmissionFromVerdict', () => {
  function verdictCell(problemHref: string, verdict: string, text: string): Element {
    const table = document.createElement('table');
    table.innerHTML =
      `<tr><td><a href="${problemHref}">B</a></td><td>` +
      `<span class="submissionVerdictWrapper" submissionid="241053351" submissionverdict="${verdict}">${text}</span>` +
      '</td></tr>';
    const wrapper = table.querySelector('.submissionVerdictWrapper');
    if (!wrapper) throw new Error('no verdict cell');
    return wrapper;
  }

  it('reads the submission, problem and failing test', () => {
    expect(
      failedSubmissionFromVerdict(
        verdictCell('/contest/472/problem/B', 'WRONG_ANSWER', 'Wrong answer on test 5'),
        noRound,
      ),
    ).toEqual({ id: '241053351', key: '472B', cid: 472, verdict: 'WRONG_ANSWER', passed: 4 });
  });

  it('skips accepted submissions, verdicts without a test and gyms', () => {
    expect(failedSubmissionFromVerdict(verdictCell('/contest/472/problem/B', 'OK', 'Accepted'), noRound)).toBeNull();
    expect(
      failedSubmissionFromVerdict(
        verdictCell('/contest/472/problem/B', 'COMPILATION_ERROR', 'Compilation error'),
        noRound,
      ),
    ).toBeNull();
    expect(
      failedSubmissionFromVerdict(
        verdictCell('/gym/102001/problem/B', 'WRONG_ANSWER', 'Wrong answer on test 2'),
        noRound,
      ),
    ).toBeNull();
  });
});

describe('findWaitingSubmissions', () => {
  it('knows the end of the round for a submission from the form of the site', () => {
    history.replaceState(null, '', '/submissions/me');
    document.body.innerHTML = `<table><tr data-submission-id="1"><td class="status-party-cell"><a href="/profile/me">me</a></td>
      <td><a href="/contest/2294/problem/A">A</a></td><td class="status-verdict-cell" waiting="true">In queue</td></tr></table>`;
    expect(findWaitingSubmissions('me', (contestId) => (contestId === 2294 ? 5000 : null))).toMatchObject([
      { id: '1', roundEndsAt: 5000 },
    ]);
  });

  it('finds the own row and the one of a team in the queue, whose verdict cell says that it waits', () => {
    const row = (id: number, handle: string, waiting: boolean, verdict: string): string =>
      `<tr data-submission-id="${id}"><td class="id-cell">${id}</td><td></td>
        <td class="status-party-cell"><a class="rated-user" href="/profile/${handle}">${handle}</a></td>
        <td data-problemId="1"><a href="/contest/2294/problem/A">A - Domino String</a></td><td>C++</td>
        <td class="status-cell status-verdict-cell" waiting="${waiting}">${verdict}</td></tr>`;
    history.replaceState(null, '', '/contest/2294/my');
    document.body.innerHTML = `<table class="status-frame-datatable">
      ${row(1, 'me', true, 'In queue')}
      ${row(2, 'me', true, '<span class="submissionVerdictWrapper"><span class="verdict-waiting">Running on test 2</span></span>')}
      ${row(3, 'me', false, '<span class="verdict-accepted">Accepted</span>')}
      ${row(4, 'other', true, 'In queue')}</table>`;
    const party = document.querySelector('[data-submission-id="1"] .status-party-cell');
    if (party)
      party.innerHTML = '<a href="/team/7">Team</a>: <a href="/profile/other">other</a>, <a href="/profile/me">me</a>';
    expect(findWaitingSubmissions('me', noRound).map(({ id }) => id)).toEqual(['1', '2']);
  });
});

// No saved page shows the Russian status table, so its words are assumed here. The markup is the real one.
describe('verdicts in assumed Russian words', () => {
  const verdictOf = (inner: string, verdict: string, asRow = true): Element => {
    const table = document.createElement('table');
    table.innerHTML = `<tr${asRow ? ' data-submission-id="7"' : ''}><td><a href="/contest/472/problem/B">B</a></td>
      <td${asRow ? ' class="status-verdict-cell" waiting="false"' : ''}><span class="submissionVerdictWrapper"
      submissionid="7" submissionverdict="${verdict}"><span class="verdict-rejected">${inner}</span></span></td></tr>`;
    const wrapper = table.querySelector('.submissionVerdictWrapper');
    if (!wrapper) throw new Error('no verdict');
    return wrapper;
  };
  const failure = 'Неправильный ответ на тесте <span class="verdict-format-judged">5</span>';

  it.each([
    ['a status row', true],
    ['the submission page', false],
  ])('finds the failing test on %s', (_place, asRow) => {
    expect(failedSubmissionFromVerdict(verdictOf(failure, 'WRONG_ANSWER', asRow), noRound)).toMatchObject({
      passed: 4,
    });
  });

  it.each([true, false])('offers no test for a failure on the pretests (status row: %s)', (asRow) => {
    const onPretest = 'Неправильный ответ на претесте <span class="verdict-format-judged">2</span>';
    expect(failedSubmissionFromVerdict(verdictOf(onPretest, 'WRONG_ANSWER', asRow), noRound)).toBeNull();
  });
});
