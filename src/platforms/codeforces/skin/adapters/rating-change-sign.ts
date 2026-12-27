import type { SkinAdapter } from './adapter';

/** Attribute on the rating change of one contest: "rise", "fall" or "zero". */
export const RATING_CHANGE_ATTRIBUTE = 'data-oc-change';

const CHANGE = /^([+\-\u2212]?)(\d+)$/;

function signOf(text: string): 'rise' | 'fall' | 'zero' | null {
  const change = CHANGE.exec(text.trim());
  if (!change) return null;
  if (Number(change[2]) === 0) return 'zero';
  return change[1] === '-' || change[1] === '\u2212' ? 'fall' : 'rise';
}

/** Marks each rating change in the table of a user's contests by its sign, which the kit draws in a role color. */
export const ratingChangeSign: SkinAdapter = {
  name: 'rating-change-sign',
  selector: 'table.user-contests-table td[data-oc-col="change"] > span',
  reason: 'Codeforces writes a fall and no change in the same inline gray, and a stylesheet cannot read the number.',
  looks: 'skinned',
  when: 'parsed',
  adapt(change) {
    const sign = signOf(change.textContent);
    if (sign) change.setAttribute(RATING_CHANGE_ATTRIBUTE, sign);
  },
  revert(change) {
    change.removeAttribute(RATING_CHANGE_ATTRIBUTE);
  },
};
