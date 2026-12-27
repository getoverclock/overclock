import { el } from '@/core/dom/create-element';
import type { LiveSubmission } from '@/platforms/codeforces/live-submissions';
import { type NativeRow, readNativeRow } from '@/platforms/codeforces/status-rows';
import { VERDICT_LABELS, verdictStopsOnOneTest } from '@/platforms/codeforces/verdicts';

/** The final verdict to write into a row that froze while waiting. */
export interface RowPatch {
  readonly verdict: string;
  /** The failing test, 0 for Accepted. */
  readonly test: number;
  readonly pretest: boolean;
  readonly ms?: number;
  readonly kb?: number;
}

/**
 * The patch for a status row that still waits although the API already has the verdict: Codeforces' push connection
 * dropped. Only verdicts whose markup is known are patched: Accepted and the verdicts that stop on one test.
 */
export function rowPatchFor(row: NativeRow, judged: LiveSubmission): RowPatch | null {
  if (!judged.doneAt || !row.waiting || row.id !== String(judged.id)) return null;
  const stopsOnTest = verdictStopsOnOneTest(judged.verdict);
  if (judged.verdict !== 'OK' && !stopsOnTest) return null;
  return {
    verdict: judged.verdict,
    test: stopsOnTest ? judged.passed + 1 : 0,
    pretest: judged.testset === 'PRETESTS',
    ms: judged.ms,
    kb: judged.kb,
  };
}

/** The accepted text this page uses ("Accepted", or a holiday line), read from another accepted row. */
function acceptedText(table: Element | null, pretest: boolean): string {
  if (pretest) return 'Pretests passed';
  for (const row of table?.querySelectorAll('tr[data-submission-id]') ?? []) {
    const text = row.querySelector('.verdict-accepted')?.textContent.trim();
    const native = readNativeRow(row);
    if (text && native?.verdict === 'OK' && !native.pretests && !text.startsWith('Perfect')) return text;
  }
  return 'Accepted';
}

/** Writes `patch` into the row with Codeforces' own markup, as a page load would show it. */
export function applyRowPatch(row: HTMLTableRowElement, patch: RowPatch): void {
  const cell = row.querySelector('td.status-verdict-cell');
  if (!cell) return;
  const table = row.closest('table');
  const verdict =
    patch.verdict === 'OK'
      ? el('span', { class: 'verdict-accepted' }, acceptedText(table, patch.pretest))
      : el('span', { class: 'verdict-rejected' }, [
          `${VERDICT_LABELS[patch.verdict] ?? patch.verdict} on ${patch.pretest ? 'pretest' : 'test'} `,
          el('span', { class: 'verdict-format-judged' }, String(patch.test)),
        ]);
  let wrapper = cell.querySelector('.submissionVerdictWrapper');
  if (!wrapper) {
    // The attribute order of a page load, so the row equals a reloaded one.
    wrapper = el('span', { class: 'submissionVerdictWrapper' });
    wrapper.setAttribute('submissionId', row.getAttribute('data-submission-id') ?? '');
    wrapper.setAttribute('submissionVerdict', patch.verdict);
    const contestType = table?.querySelector('.submissionVerdictWrapper[contestType]')?.getAttribute('contestType');
    wrapper.setAttribute('contestType', contestType ?? 'CF');
    const party = cell.getAttribute('partyMemberIds');
    if (party) wrapper.setAttribute('partyMemberIds', party);
  }
  // Nothing in the cell may still say that the row waits, or it would be patched again and again.
  cell.replaceChildren(wrapper);
  wrapper.setAttribute('submissionVerdict', patch.verdict);
  wrapper.replaceChildren(verdict);
  cell.setAttribute('waiting', 'false');
  const time = row.querySelector('.time-consumed-cell');
  if (time && patch.ms !== undefined) time.textContent = `${String(patch.ms)}\u00a0ms`;
  const memory = row.querySelector('.memory-consumed-cell');
  if (memory && patch.kb !== undefined) memory.textContent = `${String(patch.kb)}\u00a0KB`;
}

/** The status rows of the page, newest first. */
export function statusRows(): HTMLTableRowElement[] {
  return [...document.querySelectorAll<HTMLTableRowElement>('table tr[data-submission-id]')];
}

/** Calls `onChange` once per batch of changes while Codeforces rewrites rows of the status table. */
export function observeStatusRows(onChange: () => void): () => void {
  const tables = new Set(statusRows().map((row) => row.closest('table')));
  if (!tables.size) return () => undefined;
  let queued = false;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      onChange();
    }, 0);
  });
  for (const table of tables)
    if (table)
      observer.observe(table, {
        childList: true,
        subtree: true,
        characterData: true,
        attributeFilter: ['waiting'],
      });
  return () => {
    observer.disconnect();
  };
}
