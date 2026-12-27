/**
 * On a problem page Codeforces saves the text of the statement (`.ttypography`) for six hours and compares it on the
 * next visit; a difference shows its notice "The problem statement has recently been changed". Its reader takes every
 * text node except those inside an element with this class, which its own statement markup uses. So an element
 * Overclock puts inside a statement carries the class, and nothing of Overclock rewrites text there.
 */
const SKIPPED_BY_COMPARISON = 'text-hidden';

/** Keeps an Overclock element out of the text Codeforces compares. Call it before the element enters the statement. */
export function leaveOutOfStatementText(element: Element): void {
  element.classList.add(SKIPPED_BY_COMPARISON);
}

/** Undoes {@link leaveOutOfStatementText} for an element that leaves the statement. */
export function returnFromStatementText(element: Element): void {
  element.classList.remove(SKIPPED_BY_COMPARISON);
}

/** True inside a problem statement, whose text belongs to Codeforces' comparison and must stay as it is. */
export function isInStatement(element: Element): boolean {
  return element.closest('.problem-statement') !== null;
}
