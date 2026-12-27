import type { LiveSubmission } from './live-submissions';
import { isOnPretests, type JudgedVerdict, judgedVerdictText, VERDICT_LABELS, verdictStopsOnOneTest } from './verdicts';

/** The words of a notice stand for a verdict that the API does not give yet, for so long. */
export const NOTICE_HOLDS_MS = 30_000;

/** What a notice of Codeforces says: a final verdict, `ask` for a result that only the API can explain, or nothing. */
export type VerdictNotice = JudgedVerdict | 'ask' | null;

const ON_ONE_TEST = new Map(
  Object.entries(VERDICT_LABELS).flatMap(([verdict, label]) =>
    verdictStopsOnOneTest(verdict) ? [[label, verdict] as const] : [],
  ),
);
const OTHER_RESULTS =
  /^(Pretests (and hacks )?passed|(Perfect|Partial) result: [\d.]+ points|Partial( \(pretests\)|: \d+ (pre)?tests out of \d+)?|(Presentation error|Rejected|Security violated|Input preparation failed)( on (pre)?test \d+)?|Skipped|Judgement failed|Denial of judgement)$/i;

/**
 * Reads the text of a notice. Codeforces builds it from the texts in its `preparedVerdictFormats-en.js`, without the
 * number of the submission. The whole text has to match, so an announcement that starts with "Accepted" is no verdict.
 */
export function readVerdictNotice(text: string): VerdictNotice {
  const words = text.replace(/\s+/g, ' ').trim();
  if (words === VERDICT_LABELS.OK) return { verdict: 'OK', passed: 0 };
  if (words === VERDICT_LABELS.COMPILATION_ERROR) return { verdict: 'COMPILATION_ERROR', passed: 0 };
  const [, label = '', tests, number] = /^(.+) on (pretest|test) ([1-9]\d*)$/.exec(words) ?? [];
  const verdict = ON_ONE_TEST.get(label);
  if (verdict) return { verdict, passed: Number(number) - 1, testset: tests === 'pretest' ? 'PRETESTS' : 'TESTS' };
  return OTHER_RESULTS.test(words) ? 'ask' : null;
}

/** True when what the API said about an open submission cannot end in `notice`, so that is about another one. */
function isContradicted(submission: LiveSubmission, notice: JudgedVerdict): boolean {
  if (notice.verdict === 'OK') return isOnPretests(submission.testset);
  if (submission.passed > notice.passed) return true;
  return !!submission.testset && !!notice.testset && isOnPretests(submission.testset) !== isOnPretests(notice.testset);
}

const noticed = new Map<string, { readonly notice: JudgedVerdict; readonly at: number }>();
const listeners = new Set<() => void>();
const tellListeners = (): void => {
  for (const listener of listeners) listener();
};

/** Calls `listener` when a notice names the verdict of an open submission, and when its time is over. */
export function onVerdictNoticed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The verdict to show for a submission that the API still calls open. Only for display: nothing may be stored from it. */
export function noticedVerdict(submission: LiveSubmission): JudgedVerdict | null {
  const known = noticed.get(String(submission.id));
  if (!known || submission.doneAt || Math.abs(Date.now() - known.at) >= NOTICE_HOLDS_MS) return null;
  return isContradicted(submission, known.notice) ? null : known.notice;
}

/** Finds the submission of each notice. A notice has no number, so every doubt leaves the verdict to the API. */
export class NoticeMatcher {
  /** Verdicts that the API gave before their notice came. That notice must not go to the next submission. */
  private readonly awaited = new Map<string, { readonly text: string; readonly at: number; isOver: boolean }>();

  /** Reads which submissions of this person are judged. */
  followJudged(submissions: readonly LiveSubmission[]): void {
    for (const submission of submissions) {
      const id = String(submission.id);
      if (!submission.doneAt || this.awaited.has(id)) continue;
      this.awaited.set(id, { text: judgedVerdictText(submission), at: submission.doneAt, isOver: noticed.has(id) });
    }
  }

  /** Shows `notice` as the verdict of the only open submission. */
  match(notice: JudgedVerdict, open: readonly LiveSubmission[]): void {
    const now = Date.now();
    const text = judgedVerdictText(notice);
    const late = [...this.awaited.values()].find(
      (judged) => !judged.isOver && judged.text === text && Math.abs(now - judged.at) < NOTICE_HOLDS_MS,
    );
    if (late) {
      late.isOver = true;
      return;
    }
    const [submission] = open;
    if (!submission || open.length > 1 || isContradicted(submission, notice)) return;
    const id = String(submission.id);
    if (noticed.has(id)) return;
    noticed.set(id, { notice, at: now });
    tellListeners();
    // A timer may fire a moment early, and then the words would stay.
    setTimeout(tellListeners, NOTICE_HOLDS_MS + 50);
  }
}

/** Calls `onNotice` with the text of each notice that Codeforces adds from now on (`js/jquery.jgrowl.js`). */
export function watchNotices(onNotice: (text: string) => void): () => void {
  const readNotice = (node: Node): void => {
    if (!(node instanceof Element) || !node.matches('.jGrowl-notification')) return;
    const message = node.querySelector('.message');
    if (message) onNotice(message.textContent);
  };
  const observer = new MutationObserver((records) => {
    for (const { target, addedNodes } of records)
      for (const node of addedNodes) {
        if (target !== document.body) readNotice(node);
        else if (node instanceof Element && node.id === 'jGrowl') {
          // The first notice of a page comes together with its box.
          observer.observe(node, { childList: true });
          for (const child of node.children) readNotice(child);
        }
      }
  });
  const box = document.querySelector('#jGrowl');
  if (box) observer.observe(box, { childList: true });
  else observer.observe(document.body, { childList: true });
  return () => {
    observer.disconnect();
  };
}
