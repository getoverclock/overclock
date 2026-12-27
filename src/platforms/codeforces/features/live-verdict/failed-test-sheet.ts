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
import {
  cutNote,
  differenceNote,
  DONE_ICON,
  firstDifferentLine,
  formatMemory,
  isTestCut,
  readSubmissionTest,
  testDataBlock,
} from '@/platforms/codeforces/ui/test-blocks';
import { VERDICT_LABELS } from '@/platforms/codeforces/verdicts';
import { count } from '@/telemetry/count';

/** The submission whose failing test the sheet shows. */
export type FailedSubmission = Pick<LiveSubmission, 'id' | 'key' | 'cid' | 'verdict' | 'passed' | 'ms' | 'kb'>;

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
      const test = readSubmissionTest(data, testNumber);
      const { input, answer, output, checker } = test;
      if (!input && !answer)
        throw new SubmissionDataUnavailableError(
          'Codeforces did not return this test. Open the submission page to see it.',
        );
      const truncated = isTestCut(test);
      const line = firstDifferentLine(answer, output);
      const keepArea = el('span', { class: 'oc-test-keep' });
      const drawKeepArea = (kept: boolean): void => {
        if (kept) {
          keepArea.replaceChildren(
            el('span', { class: 'oc-test-kept' }, [lineIcon(DONE_ICON, 14), 'Kept as a sample']),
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
      const { ms = submission.ms, kb = submission.kb } = test;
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
          testDataBlock('Input', input),
          el('div', { class: 'oc-test-grid' }, [
            testDataBlock('Expected', answer, { line, look: 'ok' }),
            testDataBlock('Your output', output, { line, look: 'bad' }),
          ]),
          checker ? testDataBlock('Checker comment', checker) : null,
          differenceNote(test),
          cutNote(test),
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
