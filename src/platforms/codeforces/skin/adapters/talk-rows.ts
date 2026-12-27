import { columnCell } from '@/platforms/codeforces/table-columns';

import type { SkinAdapter } from './adapter';
import { formatExactTime, readCodeforcesTime } from './codeforces-time';

const MARKS = [
  'data-oc-talk-row',
  'data-oc-talk-own',
  'data-oc-talk-unread',
  'data-oc-talk-self',
  'data-oc-talk-head',
] as const;

function profileHref(cell: Element | undefined): string | null {
  return cell?.querySelector('.avatar > div > a[href^="/profile/"]')?.getAttribute('href') ?? null;
}

/** "Has been sent" and "Has been read", each with its exact time: the line shows only when it was sent. */
function sentAndRead(status: Element): string {
  return [...status.querySelectorAll(':scope > div')]
    .map((line) => {
      const time = line.querySelector<HTMLElement>('.format-humantime');
      const date = time && readCodeforcesTime(time.title, line.ownerDocument);
      const words = [...line.childNodes].map((node) =>
        node === time && date ? formatExactTime(date) : node.textContent,
      );
      return words.join('').replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean)
    .join('\n');
}

const spacesForBreaks = new WeakMap<Element, Text[]>();

/** The one line of a row hides the breaks of its message, and words on both sides of one would join. */
function keepWordsApart(row: Element): void {
  const spaces = [...row.querySelectorAll('.talk-text br')].map((lineBreak) => {
    const space = row.ownerDocument.createTextNode(' ');
    lineBreak.before(space);
    return space;
  });
  spacesForBreaks.set(row, spaces);
}

/**
 * Marks a talk row for the conversation list: the owner's own person cell (Author or Recipient), a message the owner
 * wrote, and the row as unread when its status cell has no "Has been read" line. The head row of such a list is marked too, so it
 * takes the columns of the rows.
 */
export const talkRows: SkinAdapter = {
  name: 'talk-rows',
  selector: '.usertalks tr',
  reason:
    'Which person cell holds the signed-in user, and whether a talk has no read line, depends on the header handle and on a missing element, which a stylesheet cannot compare or detect.',
  looks: 'skinned',
  when: 'parsed',
  adapt(row) {
    if (row.hasAttribute('data-oc-talk-row')) return;
    const [author, recipient, status] = ['author', 'recipient', 'meta'].map((name) => columnCell(row, name));
    if (!author || !recipient || !status || author.localName !== 'td') return;
    const owner = row.ownerDocument.querySelector('.lang-chooser a[href^="/profile/"]')?.getAttribute('href');
    if (!owner) return;
    const self = profileHref(recipient) === owner ? recipient : profileHref(author) === owner ? author : null;
    if (!self) return;
    self.setAttribute('data-oc-talk-self', '');
    if (self === author) row.setAttribute('data-oc-talk-own', '');
    if (status.querySelectorAll(':scope > div').length < 2) row.setAttribute('data-oc-talk-unread', '');
    status.title = sentAndRead(status);
    keepWordsApart(row);
    row.setAttribute('data-oc-talk-row', '');
    row.parentElement?.setAttribute('data-oc-talk-rows', '');
    const head = row.parentElement?.firstElementChild;
    if (head?.querySelector(':scope > th')) head.setAttribute('data-oc-talk-head', '');
  },
  revert(row) {
    if (row.hasAttribute('data-oc-talk-row')) columnCell(row, 'meta')?.removeAttribute('title');
    for (const name of MARKS) row.removeAttribute(name);
    for (const space of spacesForBreaks.get(row) ?? []) space.remove();
    spacesForBreaks.delete(row);
    row.parentElement?.removeAttribute('data-oc-talk-rows');
    for (const cell of row.querySelectorAll(':scope > td[data-oc-talk-self]'))
      cell.removeAttribute('data-oc-talk-self');
  },
};
