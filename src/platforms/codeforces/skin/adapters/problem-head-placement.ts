import { leaveOutOfStatementText, returnFromStatementText } from '@/platforms/codeforces/statement-text';

import type { SkinAdapter } from './adapter';

/**
 * Moves the parts of Overclock's problem head that the mock draws inside the statement's own header: the tools onto
 * the title's row, the state line and the note under the limits. In Classic they stay in Overclock's bar.
 * Inside the statement every part is left out of the text Codeforces compares between two visits (D144).
 */
export const problemHeadPlacement: SkinAdapter = {
  name: 'problem-head-placement',
  selector: '[data-oc-head-slot]',
  reason:
    "The timer and the note button share the row of Codeforces' problem title and the state line follows its limits, so these Overclock parts must sit inside the statement header; a stylesheet cannot move an element into another container.",
  looks: 'skinned',
  adapt(part) {
    const header = document.querySelector('.problem-statement > .header');
    const title = header?.querySelector(':scope > .title');
    if (!header || !title) return;
    leaveOutOfStatementText(part);
    // A part that is already in place stays: moving it again would drop the keyboard focus of the note editor.
    const home = part.dataset.ocHeadSlot === 'title' ? title : header;
    if (part.dataset.ocHeadSlot === 'crumb') {
      if (part.nextElementSibling !== header) header.before(part);
    } else if (part.parentElement !== home) {
      if (home === title) title.prepend(part);
      else header.append(part);
    }
  },
  revert(part) {
    const head = document.querySelector('.oc-problem-head');
    const row = document.querySelector('.oc-problem-head__row');
    if (!head || !row) return;
    returnFromStatementText(part);
    if (part.dataset.ocHeadSlot === 'crumb') head.prepend(part);
    else if (part.dataset.ocHeadSlot === 'title') row.append(part);
    else if (part.dataset.ocHeadSlot === 'facts') row.querySelector('.oc-problem-head__crumb')?.after(part);
    else head.append(part);
  },
};
