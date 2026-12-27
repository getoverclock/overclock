import { el } from '@/core/dom/create-element';
import { shortcutKeys, shortcutLabel } from '@/core/dom/keyboard';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';
import { readKeptTests, updateKeptTests } from '@/platforms/codeforces/kept-tests';
import type { LiveSubmission } from '@/platforms/codeforces/live-submissions';
import {
  readSubmissionData,
  SubmissionDataUnavailableError,
  SubmissionReadLimitError,
} from '@/platforms/codeforces/submission-source';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { openSideSheet } from '@/platforms/codeforces/ui/side-sheet';
import { VERDICT_LABELS } from '@/platforms/codeforces/verdicts';
import { count } from '@/telemetry/count';

const COPY_ICON = [
  'M8 8h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z',
  'M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3',
];
const COPIED_ICON = ['M20 6 9 17l-5-5'];

/** The submission whose failing test the sheet shows. */
export type FailedSubmission = Pick<LiveSubmission, 'id' | 'key' | 'cid' | 'verdict' | 'passed' | 'ms' | 'kb'>;

/** Codeforces cuts long tests after 510 characters and marks the cut with "...". */
function isCut(text: string): boolean {
  return text.endsWith('...');
}

/**
 * The first line where the output differs from the answer, ignoring surrounding spaces; -1 when they match or when
 * the difference is in text Codeforces cut.
 */
export function firstDifferentLine(answer: string, output: string): number {
  const answerLines = answer.split('\n');
  const outputLines = output.split('\n');
  for (let i = 0; i < Math.max(answerLines.length, outputLines.length); i++) {
    const expected = answerLines[i] ?? '';
    const actual = outputLines[i] ?? '';
    if (expected.trim() !== actual.trim()) return isCut(expected) || isCut(actual) ? -1 : i;
  }
  return -1;
}

/** The token number in a checker message such as "wrong answer 1st numbers differ [3rd token]"; 0 without one. */
export function checkerTokenNumber(checkerOutput: string): number {
  return Number(/\[(\d+)(?:st|nd|rd|th) token\]/.exec(checkerOutput)?.[1]) || 0;
}

/** The number of whitespace separated tokens in `text`, not counting a trailing cut mark. */
export function countTokens(text: string): number {
  return text
    .replace(/\.\.\.$/, '')
    .split(/\s+/)
    .filter(Boolean).length;
}

/** A memory amount in kilobytes as Codeforces writes it: KB below 1 MB, else MB with one decimal. */
export function formatMemory(kb: number): string {
  return kb < 1024 ? `${Math.round(kb)} KB` : `${(kb / 1024).toFixed(1).replace(/\.0$/, '')} MB`;
}

/** True when `pathname` is the page of submission `submissionId`, where a link to it would only reload the page. */
export function isSubmissionPage(pathname: string, submissionId: string): boolean {
  return /\/submission\/(?:\d+\/)?(\d+)\/?$/.exec(pathname)?.[1] === submissionId;
}

/** The width the submit box may take so it ends `gap` pixels left of a sheet; `null` when it already fits. */
export function submitBoxRoom(box: { left: number; width: number }, sheetLeft: number, gap: number): number | null {
  const room = Math.floor(sheetLeft - gap - box.left);
  return box.left + box.width <= sheetLeft - gap ? null : Math.max(320, room);
}

/**
 * Keeps the problem page's submit box clear of the open sheet, so its Submit button stays usable (D96). The sheet
 * width comes from offsetWidth: the sheet enters with a transform that would shift a measured box.
 */
function keepSubmitBoxClear(sheet: HTMLElement): () => void {
  const box = document.querySelector<HTMLElement>('.oc-submit--problem');
  if (!box) return () => undefined;
  const fit = (): void => {
    box.style.removeProperty('max-width');
    const sheetLeft = window.innerWidth - (parseFloat(getComputedStyle(sheet).right) || 0) - sheet.offsetWidth;
    const rect = box.getBoundingClientRect();
    const room = submitBoxRoom({ left: rect.left, width: rect.width }, sheetLeft, 16);
    if (room !== null) box.style.maxWidth = `${String(room)}px`;
  };
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(sheet);
  window.addEventListener('resize', fit);
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', fit);
    box.style.removeProperty('max-width');
  };
}

/** Opens a side sheet with the input, answer and output of the test a submission failed on. */
export async function openFailedTestSheet(submission: FailedSubmission, onClose: () => void): Promise<void> {
  const editorFocus = document.activeElement?.closest('.oc-submit') ? document.activeElement : null;
  let releaseSubmitBox = (): void => undefined;
  const testNumber = submission.passed + 1;
  const submissionId = String(submission.id);
  const body = el(
    'div',
    { class: 'oc-sheet__body oc-test-body' },
    el('div', { class: 'oc-skeleton', style: { height: '240px' } }),
  );
  const contestPath = `/contest/${String(submission.cid)}`;
  const submissionPath = `${contestPath}/submission/${submissionId}`;
  const headerLink = isSubmissionPage(location.pathname, submissionId)
    ? el(
        'a',
        {
          class: 'oc-button oc-button--ghost oc-button--sm',
          href: `${contestPath}/problem/${submission.key.slice(String(submission.cid).length)}`,
        },
        'Open problem',
      )
    : el('a', { class: 'oc-button oc-button--ghost oc-button--sm', href: submissionPath }, 'Open submission');
  const { element: sheet } = openSideSheet({
    title: [
      keepUntranslated(el('span', { class: 'oc-sheet__key' }, submission.key)),
      `Test ${testNumber} · ${VERDICT_LABELS[submission.verdict] ?? submission.verdict}`,
    ],
    label: `Test ${testNumber} of submission ${submissionId}`,
    widthSetting: 'failedTestWidth',
    actions: [headerLink],
    body,
    onClose: () => {
      releaseSubmitBox();
      onClose();
    },
  });
  releaseSubmitBox = keepSubmitBoxClear(sheet);
  // The sheet takes the focus when it opens; typing in the editor goes on, so Mod-Enter still submits.
  if (editorFocus instanceof HTMLElement) editorFocus.focus({ preventScroll: true });
  function showLoadError(error: unknown): void {
    const retry = el(
      'button',
      {
        class: 'oc-button oc-button--ghost oc-button--sm',
        onclick: () => {
          body.replaceChildren(el('div', { class: 'oc-skeleton', style: { height: '240px' } }));
          void load();
        },
      },
      'Retry',
    );
    body.replaceChildren(
      el('div', { class: 'oc-empty' }, [
        error instanceof SubmissionReadLimitError || error instanceof SubmissionDataUnavailableError
          ? error.message
          : new SubmissionDataUnavailableError().message,
        el('span', { class: 'oc-test-retry' }, [
          error instanceof SubmissionReadLimitError ? null : retry,
          el('a', { class: 'oc-button oc-button--ghost oc-button--sm', href: submissionPath }, 'Open submission'),
        ]),
      ]),
    );
  }
  async function load(): Promise<void> {
    try {
      const data = await readSubmissionData(submissionId);
      const field = (name: string): string => (data[`${name}#${testNumber}`] ?? '').replace(/\r\n/g, '\n');
      const input = field('input');
      const answer = field('answer');
      const output = field('output');
      const checker = field('checkerStdoutAndStderr').trim();
      if (!input && !answer)
        throw new SubmissionDataUnavailableError(
          'Codeforces did not return this test. Open the submission page to see it.',
        );
      const truncated = isCut(input) || isCut(answer);
      const firstDifference = firstDifferentLine(answer, output);
      const pane = (label: string, text: string, differenceLook: 'ok' | 'bad' | null = null): HTMLElement => {
        const copyButton: HTMLButtonElement = el(
          'button',
          {
            class: 'oc-button oc-button--ghost oc-button--xs',
            'data-oc-works-alone': 'copy-failed-test',
            onclick: () => {
              void navigator.clipboard.writeText(text.replace(/\.\.\.$/, ''));
              copyButton.replaceChildren(lineIcon(COPIED_ICON, 14), 'Copied');
            },
          },
          [lineIcon(COPY_ICON, 14), 'Copy'],
        );
        return el('section', { class: 'oc-test-code', 'aria-label': label }, [
          el('div', { class: 'oc-test-code__head' }, [label, copyButton]),
          el(
            'pre',
            { class: 'oc-test-code__text' },
            text.split('\n').map((line, i) =>
              el(
                'span',
                {
                  class:
                    'oc-test-code__line' +
                    (differenceLook && i === firstDifference ? ` is-diff-${differenceLook}` : ''),
                },
                line + '\n',
              ),
            ),
          ),
        ]);
      };
      const keepArea = el('span', { class: 'oc-test-keep' });
      const drawKeepArea = (kept: boolean): void => {
        if (kept) {
          keepArea.replaceChildren(
            el('span', { class: 'oc-test-kept' }, [lineIcon(COPIED_ICON, 14), 'Kept as a sample']),
            el(
              'button',
              {
                class: 'oc-button oc-button--ghost',
                title: 'Stop running this test with the page samples',
                onclick: byUser(() => {
                  void setKept(false);
                }),
              },
              'Remove',
            ),
          );
          return;
        }
        keepArea.replaceChildren(
          el(
            'button',
            {
              class: 'oc-button oc-button--primary',
              disabled: truncated ? true : null,
              title: truncated
                ? 'Codeforces shows only the first 510 characters of this test, so it cannot run as a sample.'
                : `Run this test with the page samples (${shortcutLabel("Mod-'")})`,
              onclick: byUser(() => {
                count('samples.keep_test');
                void setKept(true);
              }),
            },
            'Keep as sample',
          ),
        );
      };
      const setKept = async (keep: boolean): Promise<void> => {
        await updateKeptTests(submission.key, (tests) => {
          const others = tests.filter((test) => test.input !== input);
          return keep ? [...others, { input, answer, from: submission.id, test: testNumber, at: Date.now() }] : others;
        });
        drawKeepArea(keep);
      };
      drawKeepArea((await readKeptTests(submission.key)).some((test) => test.input === input));
      const tokenNumber = checkerTokenNumber(checker);
      const shownTokens = countTokens(answer);
      const pastCut = truncated && tokenNumber > shownTokens;
      const testMs = Number(data[`timeConsumed#${testNumber}`] ?? NaN);
      const testBytes = Number(data[`memoryConsumed#${testNumber}`] ?? NaN);
      const ms = Number.isFinite(testMs) ? testMs : submission.ms;
      const kb = Number.isFinite(testBytes) ? testBytes / 1024 : submission.kb;
      const stat = (label: string, value: Node | string): HTMLElement =>
        el('div', { class: 'oc-test-stat' }, [
          el('span', { class: 'oc-test-stat__label' }, label),
          el('span', { class: 'oc-test-stat__value' }, value),
        ]);
      body.replaceChildren(
        ...[
          el('div', { class: 'oc-test-stats' }, [
            stat(
              'Verdict',
              keepUntranslated(
                el(
                  'span',
                  { class: `oc-test-verdict${/TIME|MEMORY|IDLENESS/.test(submission.verdict) ? ' is-warn' : ''}` },
                  VERDICT_LABELS[submission.verdict] ?? submission.verdict,
                ),
              ),
            ),
            ms === undefined ? null : stat('Time', `${ms} ms`),
            kb === undefined ? null : stat('Memory', formatMemory(kb)),
          ]),
          pane('Input', input),
          el('div', { class: 'oc-test-grid' }, [pane('Expected', answer, 'ok'), pane('Your output', output, 'bad')]),
          checker ? pane('Checker comment', checker) : null,
          firstDifference >= 0
            ? el('p', { class: 'oc-test-note' }, `First different line: ${firstDifference + 1}.`)
            : pastCut
              ? el(
                  'p',
                  { class: 'oc-test-note' },
                  `The difference is at token ${tokenNumber}, past the ${shownTokens} tokens Codeforces shows.`,
                )
              : null,
          truncated
            ? el(
                'p',
                { class: 'oc-test-note is-warn' },
                'Codeforces shows only the first 510 characters of this test. The rest is cut, marked "...".',
              )
            : null,
        ].filter((node) => node !== null),
      );
      sheet.append(
        el('div', { class: 'oc-sheet__foot' }, [
          keepArea,
          el(
            'span',
            { class: 'oc-test-note' },
            truncated
              ? 'Too long to keep.'
              : [
                  'Runs with ',
                  ...shortcutKeys("Mod-'").map((key) => el('kbd', { class: 'oc-kbd' }, key)),
                  ' on the problem page',
                ],
          ),
        ]),
      );
    } catch (error) {
      showLoadError(error);
    }
  }
  await load();
}
