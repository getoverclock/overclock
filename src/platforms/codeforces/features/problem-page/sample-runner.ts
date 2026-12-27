import { el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';
import { OutsideTextError } from '@/core/features/error-log';
import { fetchNow } from '@/platforms/codeforces/request-pace';
import {
  compareOutputLines,
  type CustomRunResult,
  forgetKeptTest,
  judgeSampleRun,
  normalizeOutput,
  type SampleTest,
} from '@/platforms/codeforces/sample-tests';

import { isCheckRefusal } from './site-check';
import { StoppedRequest, stopReasonOf } from './stopped-request';

const FORM_HEADERS = { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' };
const MAX_VERDICT_POLLS = 40;

/** Waits `ms`, or rejects as soon as `signal` aborts, so Cancel and "Submit now" act at once. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new DOMException('The run was canceled.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal?.aborted) onAbort();
    else signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Reads an answer of Codeforces' custom test endpoint. A failed status or a page that is not JSON (signed out,
 * rate limited, a browser check) becomes an error in plain words instead of a parser message.
 */
export async function readCustomTestAnswer(response: Response): Promise<unknown> {
  const refused = `Codeforces refused the run${response.ok ? '' : ` (HTTP ${response.status})`}. Open the custom test page to check that you are signed in, then try again.`;
  if (response.status === 429 || response.status === 503) throw new StoppedRequest('busy', response.status);
  const answer = await response.text();
  const stopped = stopReasonOf(response, answer);
  if (stopped) throw new StoppedRequest(stopped, response.status);
  if (!response.ok) throw new Error(refused);
  try {
    return JSON.parse(answer);
  } catch {
    throw new Error(refused);
  }
}

/** Runs `source` on `input` with Codeforces' custom test and waits for the result, until `signal` aborts. */
export async function runOnCodeforces(
  source: string,
  programTypeId: string,
  input: string,
  signal?: AbortSignal,
  formFields?: FormData,
): Promise<CustomRunResult> {
  const csrf = document.querySelector<HTMLMetaElement>('meta[name=X-Csrf-Token]')?.content ?? '';
  const headers = { ...FORM_HEADERS, 'X-Csrf-Token': csrf };
  const body = new URLSearchParams({
    csrf_token: csrf,
    source,
    tabSize: '4',
    programTypeId,
    input,
    communityCode: '',
    action: 'submitSourceCode',
    sourceCode: source,
  });
  for (const [name, value] of formFields ?? []) if (typeof value === 'string' && !body.has(name)) body.set(name, value);
  const response = await fetchNow('/data/customtest', {
    method: 'POST',
    credentials: 'include',
    headers,
    body,
    signal,
  });
  const started = (await readCustomTestAnswer(response)) as {
    customTestSubmitId?: string | number;
    error?: string;
    message?: string;
  };
  if (!started.customTestSubmitId) {
    if (Object.values(started).some((text) => isCheckRefusal(String(text))))
      throw new StoppedRequest('site-check', response.status);
    throw new OutsideTextError(
      (started.error ?? '') ||
        (started.message ?? '') ||
        'Codeforces refused the run. Wait a few seconds and try again.',
    );
  }
  for (let i = 0; i < MAX_VERDICT_POLLS; i++) {
    await pause(i < 3 ? 1200 : 1800, signal);
    const poll = await fetchNow('/data/customtest', {
      method: 'POST',
      credentials: 'include',
      headers,
      signal,
      body: new URLSearchParams({
        csrf_token: csrf,
        action: 'getVerdict',
        customTestSubmitId: String(started.customTestSubmitId),
      }),
    });
    const result = (await readCustomTestAnswer(poll)) as CustomRunResult;
    if (result.verdict || result.output !== undefined || result.stat) return result;
  }
  throw new Error('The run took too long.');
}

/**
 * The first row of a sample run that a submit waits for: what happens next, Cancel, and "Submit now" to send the
 * code without waiting. It sits with the samples because Zen mode hides the pending result line.
 */
export function submitWaitRow(onCancel: () => void, onSubmitNow: () => void): HTMLElement {
  return el('div', { class: 'oc-runs__wait' }, [
    el('span', { class: 'oc-runs__wait-text' }, 'Submits when all samples pass'),
    el('button', { class: 'oc-button oc-button--ghost oc-button--sm', type: 'button', onclick: onCancel }, 'Cancel'),
    el(
      'button',
      {
        class: 'oc-button oc-button--sm',
        type: 'button',
        title: 'Send the code without waiting for the samples',
        onclick: byUser(onSubmitNow),
      },
      'Submit now',
    ),
  ]);
}

/**
 * A row for one test: running while `run` is `null`, with the elapsed time and `onCancel`, then passed, or failed
 * with the expected and the actual output side by side.
 */
export function sampleRow(
  problemKey: string,
  index: number,
  test: SampleTest,
  run: CustomRunResult | null,
  onCancel?: () => void,
): HTMLElement {
  const outcome = run ? judgeSampleRun(test, run) : null;
  const state = !outcome ? 'run' : outcome.passed ? 'ok' : outcome.canBeRight ? 'maybe' : 'bad';
  const { kept } = test;
  const row: HTMLElement = el('div', { class: `oc-run is-${state}` }, [
    el('span', { class: 'oc-run__name', title: test.label ?? '' }, test.label ?? `Sample ${index + 1}`),
    el('span', { class: 'oc-run__main' }, [
      keepUntranslated(
        el('span', { class: `oc-run__verdict oc-run__verdict--${state}` }, [
          !run ? el('i', { class: 'oc-spinner' }) : null,
          outcome?.verdict ?? 'Running',
        ]),
      ),
      !run && onCancel
        ? el(
            'button',
            { class: 'oc-button oc-button--ghost oc-button--xs', type: 'button', onclick: onCancel },
            'Cancel',
          )
        : null,
      kept && run
        ? el(
            'button',
            {
              class: 'oc-button oc-button--ghost oc-button--xs',
              type: 'button',
              title: 'Stop running this kept test',
              onclick: byUser(() => {
                void forgetKeptTest(problemKey, kept).then(() => {
                  row.remove();
                });
              }),
            },
            'Remove',
          )
        : null,
    ]),
    outcome
      ? el('span', { class: 'oc-run__time' }, outcome.time)
      : el('span', { class: 'oc-run__time oc-run__elapsed' }, '0 s'),
    outcome && !outcome.passed
      ? el('div', { class: 'oc-diff' }, [
          el('div', { class: 'oc-diff__col' }, [
            el('div', { class: 'oc-diff__head' }, 'Expected'),
            el('pre', {}, test.output),
          ]),
          el('div', { class: `oc-diff__col is-${state}` }, [
            el('div', { class: 'oc-diff__head' }, 'Got'),
            el(
              'pre',
              {},
              outcome.crashed
                ? outcome.output
                : diffLines(normalizeOutput(test.output), normalizeOutput(outcome.output)),
            ),
          ]),
          outcome.canBeRight
            ? el('div', { class: 'oc-diff__note' }, 'It can still be right. Only a submission tells.')
            : null,
        ])
      : null,
  ]);
  return row;
}

function diffLines(expected: string, actual: string): HTMLElement[] {
  return compareOutputLines(expected, actual).map((line) =>
    el('span', { class: line.matches ? '' : 'oc-diff__miss' }, line.text + '\n'),
  );
}
