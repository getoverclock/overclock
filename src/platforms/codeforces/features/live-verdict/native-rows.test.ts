import type { LiveSubmission } from '@/platforms/codeforces/live-submissions';
import { type NativeRow, readNativeRow, updateFromRow } from '@/platforms/codeforces/status-rows';

import { applyRowPatch, rowPatchFor } from './native-rows';

const NOW = 1_000_000;

/** A row as a page load writes it: the verdict wrapper inside the verdict cell, then time and memory. */
function loadedRow(
  verdict: string,
  inner: string,
  waiting: boolean,
  ms = '15&nbsp;ms',
  kb = '0&nbsp;KB',
): HTMLTableRowElement {
  const table = document.createElement('table');
  table.innerHTML =
    `<tr data-submission-id="403112058"><td class="id-cell">403112058</td>` +
    `<td partyMemberIds=";1750431;" class="status-cell status-small status-verdict-cell" submissionId="403112058" waiting="${String(waiting)}">` +
    `<span class="submissionVerdictWrapper" submissionId="403112058" submissionVerdict="${verdict}" contestType="CF" partyMemberIds=";1750431;">${inner}</span>` +
    `</td><td class="time-consumed-cell">${ms}</td><td class="memory-consumed-cell">${kb}</td></tr>`;
  return table.rows[0]!;
}

/** A row after Codeforces' push connection rewrote it: bare verdict markup, no wrapper. */
function pushedRow(inner: string, waiting: boolean): HTMLTableRowElement {
  const table = document.createElement('table');
  table.innerHTML =
    `<tr data-submission-id="403112058"><td class="status-cell status-small status-verdict-cell" partyMemberIds=";1750431;" waiting="${String(waiting)}">${inner}</td>` +
    `<td class="time-consumed-cell"></td><td class="memory-consumed-cell"></td></tr>`;
  return table.rows[0]!;
}

const running = (test: number): string =>
  `<span class='verdict-waiting'>Running on test <span class="verdict-format-judged">${String(test)}</span></span>`;

function followed(overrides: Partial<LiveSubmission> = {}): LiveSubmission {
  return { id: '403112058', key: '1555D', t: 0, verdict: '', passed: 0, ...overrides };
}

describe('readNativeRow', () => {
  it('reads a running row with its test', () => {
    expect(readNativeRow(pushedRow(running(5), true))).toMatchObject({
      id: '403112058',
      verdict: 'TESTING',
      waiting: true,
      test: 5,
    });
  });

  it('reads a judged row with time and memory', () => {
    const row = loadedRow(
      'TIME_LIMIT_EXCEEDED',
      `<span class='verdict-rejected'>Time limit exceeded on test <span class="verdict-format-judged">7</span></span>`,
      false,
      '2000&nbsp;ms',
      '4096&nbsp;KB',
    );
    expect(readNativeRow(row)).toEqual({
      id: '403112058',
      verdict: 'TIME_LIMIT_EXCEEDED',
      waiting: false,
      test: 7,
      pretests: false,
      ms: 2000,
      kb: 4096,
    });
  });

  it('reads any accepted text, such as a holiday line, as Accepted', () => {
    const row = loadedRow('OK', `<span class='verdict-accepted'>Happy New Year!</span>`, false);
    expect(readNativeRow(row)?.verdict).toBe('OK');
  });

  it('reads the bare compilation error text the push connection writes', () => {
    expect(readNativeRow(pushedRow('Compilation error', false))?.verdict).toBe('COMPILATION_ERROR');
  });
});

it('reads the pretests and a partial result as what they are', () => {
  const pretests = readNativeRow(loadedRow('OK', `<span class='verdict-accepted'>Pretests passed</span>`, false));
  expect(pretests).toMatchObject({ verdict: 'OK', pretests: true });
  expect(pretests && updateFromRow(followed(), pretests, NOW)).toMatchObject({ verdict: 'OK', testset: 'PRETESTS' });
  const partial = `<span class='verdict-accepted'>Partial result: 40 points</span>`;
  expect(readNativeRow(loadedRow('PARTIAL', partial, false))).toMatchObject({ verdict: 'PARTIAL', points: 40 });
});

describe('updateFromRow', () => {
  const row = (overrides: Partial<NativeRow>): NativeRow => ({
    id: '403112058',
    verdict: 'TESTING',
    waiting: true,
    test: 1,
    pretests: false,
    ...overrides,
  });

  it('moves the running test forward and never back', () => {
    expect(updateFromRow(followed(), row({ test: 5 }), NOW)).toEqual({ verdict: 'TESTING', passed: 4 });
    expect(updateFromRow(followed({ verdict: 'TESTING', passed: 4 }), row({ test: 5 }), NOW)).toBeNull();
    expect(updateFromRow(followed({ verdict: 'TESTING', passed: 6 }), row({ test: 3 }), NOW)).toBeNull();
  });

  it('ends the submission with the row verdict, its test, time and memory', () => {
    const judged = row({ verdict: 'TIME_LIMIT_EXCEEDED', waiting: false, test: 7, ms: 2000, kb: 4096 });
    expect(updateFromRow(followed({ verdict: 'TESTING', passed: 6 }), judged, NOW)).toEqual({
      verdict: 'TIME_LIMIT_EXCEEDED',
      passed: 6,
      ms: 2000,
      kb: 4096,
      doneAt: NOW,
    });
  });

  it('adds nothing for a queued, unknown or already judged row', () => {
    expect(updateFromRow(followed(), row({ verdict: '', test: 0 }), NOW)).toBeNull();
    expect(updateFromRow(followed(), row({ verdict: 'UNKNOWN', waiting: false }), NOW)).toBeNull();
    expect(updateFromRow(followed({ doneAt: NOW }), row({ test: 9 }), NOW)).toBeNull();
  });
});

describe('rowPatchFor', () => {
  const frozen = readNativeRow(pushedRow(running(5), true))!;

  it('patches a row frozen on a running test once the API has the verdict', () => {
    const judged = followed({ verdict: 'WRONG_ANSWER', passed: 4, ms: 31, kb: 1024, doneAt: NOW });
    expect(rowPatchFor(frozen, judged)).toEqual({ verdict: 'WRONG_ANSWER', test: 5, pretest: false, ms: 31, kb: 1024 });
  });

  it('says pretest during a contest with pretests', () => {
    const judged = followed({ verdict: 'OK', passed: 30, testset: 'PRETESTS', doneAt: NOW });
    expect(rowPatchFor(frozen, judged)).toMatchObject({ verdict: 'OK', test: 0, pretest: true });
  });

  it('leaves a judged row, an unjudged submission and a verdict of unknown markup alone', () => {
    const judgedRow = { ...frozen, waiting: false, verdict: 'OK' };
    expect(rowPatchFor(judgedRow, followed({ verdict: 'OK', doneAt: NOW }))).toBeNull();
    expect(rowPatchFor(frozen, followed({ verdict: 'TESTING' }))).toBeNull();
    expect(rowPatchFor(frozen, followed({ verdict: 'COMPILATION_ERROR', doneAt: NOW }))).toBeNull();
  });
});

describe('applyRowPatch', () => {
  it('writes the markup a page load shows into a row the push connection rewrote', () => {
    const pushed = pushedRow(running(5), true);
    const reloaded = loadedRow(
      'WRONG_ANSWER',
      `<span class='verdict-rejected'>Wrong answer on test <span class="verdict-format-judged">5</span></span>`,
      false,
      '31&nbsp;ms',
      '1024&nbsp;KB',
    );
    applyRowPatch(pushed, { verdict: 'WRONG_ANSWER', test: 5, pretest: false, ms: 31, kb: 1024 });
    const cell = (row: HTMLTableRowElement): Element | null => row.querySelector('.status-verdict-cell');
    expect(cell(pushed)?.getAttribute('waiting')).toBe('false');
    expect(cell(pushed)?.querySelector('.submissionVerdictWrapper')?.outerHTML).toBe(
      cell(reloaded)?.querySelector('.submissionVerdictWrapper')?.outerHTML,
    );
    expect(pushed.querySelector('.time-consumed-cell')?.textContent).toBe('31\u00a0ms');
    expect(pushed.querySelector('.memory-consumed-cell')?.textContent).toBe('1024\u00a0KB');
    expect(readNativeRow(pushed)).toEqual(readNativeRow(reloaded));
  });

  it('keeps the wrapper of a loaded row and copies the page accepted text', () => {
    const table = document.createElement('table');
    const other = loadedRow('OK', `<span class='verdict-accepted'>Happy New Year!</span>`, false);
    const waiting = loadedRow('TESTING', running(12), true);
    table.append(waiting, other);
    applyRowPatch(waiting, { verdict: 'OK', test: 0, pretest: false, ms: 46, kb: 2140 });
    const wrapper = waiting.querySelector('.submissionVerdictWrapper');
    expect(wrapper?.getAttribute('submissionVerdict')).toBe('OK');
    expect(wrapper?.innerHTML).toBe('<span class="verdict-accepted">Happy New Year!</span>');
  });
});

// No saved page shows the Russian status table, so its words are assumed here. The markup is the real one.
describe('rows in assumed Russian words', () => {
  const rowWith = (inner: string, { waiting = false, written = '' } = {}): HTMLTableRowElement => {
    const table = document.createElement('table');
    const verdict = written
      ? `<span class="submissionVerdictWrapper" submissionVerdict="${written}">${inner}</span>`
      : inner;
    table.innerHTML = `<tr data-submission-id="7"><td class="status-verdict-cell" waiting="${String(waiting)}">${verdict}</td></tr>`;
    const row = table.rows[0];
    if (!row) throw new Error('no row');
    return row;
  };

  it.each([
    ['a running test', '<span class="verdict-waiting">Выполняется на тесте 3</span>', { waiting: true }, 'TESTING'],
    ['the queue', '<span class="verdict-waiting">В очереди</span>', { waiting: true }, ''],
    [
      'the verdict in the attribute',
      '<span class="verdict-rejected">Неправильный ответ на тесте 3</span>',
      { written: 'WRONG_ANSWER' },
      'WRONG_ANSWER',
    ],
    [
      'an attribute from before the judging',
      '<span class="verdict-rejected">Неправильный ответ на тесте 3</span>',
      { written: 'TESTING' },
      'UNKNOWN',
    ],
    [
      'a partial result, which looks like an accepted one',
      '<span class="verdict-accepted">Частичный результат: 40</span>',
      { written: 'PARTIAL' },
      'PARTIAL',
    ],
  ])('reads %s', (_name, inner, options, verdict) => {
    expect(readNativeRow(rowWith(inner, options))?.verdict).toBe(verdict);
  });

  it('never copies "pretests passed" into a row that passed the full tests', () => {
    const row = rowWith('<span class="verdict-waiting">Выполняется на тесте 3</span>', { waiting: true });
    row.parentElement?.append(rowWith('<span class="verdict-accepted">Претесты пройдены</span>'));
    applyRowPatch(row, { verdict: 'OK', test: 0, pretest: false });
    expect(row.querySelector('.verdict-accepted')?.textContent).toBe('Accepted');
  });
});

it('leaves no sign of waiting in a patched row, also when one stood beside the verdict', () => {
  const table = document.createElement('table');
  table.innerHTML = `<tr data-submission-id="7"><td class="status-verdict-cell" waiting="true"><span
    class="submissionVerdictWrapper"></span><span class="verdict-waiting">Running on test 3</span></td></tr>`;
  const row = table.rows[0];
  if (!row) throw new Error('no row');
  applyRowPatch(row, { verdict: 'OK', test: 0, pretest: false });
  expect(readNativeRow(row)).toMatchObject({ waiting: false, verdict: 'OK' });
});
