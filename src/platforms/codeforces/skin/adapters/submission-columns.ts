import type { SkinAdapter } from './adapter';
import { contestShortDates } from './contest-dates';

const SHORT_LANGUAGE_ATTRIBUTE = 'data-oc-short-language';
const ONE_PERSON_ATTRIBUTE = 'data-oc-one-person';

function shortenLanguage(cell: HTMLElement): void {
  const full = cell.textContent.replace(/\s+/g, ' ').trim();
  const short = full.replace(/\s*\(.*$/, '');
  const isOwnTitle = cell.hasAttribute(SHORT_LANGUAGE_ATTRIBUTE);
  if (!short || short === full || (cell.title && !isOwnTitle)) return;
  cell.setAttribute(SHORT_LANGUAGE_ATTRIBUTE, short);
  cell.title = full;
}

/**
 * Gives a row its short language and date while the page is parsed. After the first paint they would take width from
 * two columns, the verdicts would need fewer lines, and every row below would jump. Codeforces' own script would write
 * the date only then, so the row takes the date over from it.
 */
export const submissionRows: SkinAdapter = {
  name: 'submission-rows',
  selector: '.status-frame-datatable > * > tr > :last-child',
  reason: 'A stylesheet can neither shorten "C++23 (GCC 14-64, msys2)" to "C++23" nor write a date in another form.',
  looks: 'skinned',
  adapt(last) {
    const cells = last.parentElement?.querySelectorAll<HTMLElement>(':scope > td') ?? [];
    for (const cell of cells) {
      // A row can be painted while the parser is still inside its last cell. The short name of a language stands before
      // the bracket, so it is known then too; the next cell of the row brings the whole name for the tooltip.
      if (cell.dataset.ocCol === 'lang') shortenLanguage(cell);
      const date = cell.querySelector<HTMLElement>(':scope > .format-time');
      // The parser has closed a date once anything follows it.
      if (date && (cell !== last || date.nextSibling)) contestShortDates.adapt(date);
    }
  },
  revert(last) {
    for (const date of last.parentElement?.querySelectorAll<HTMLElement>(':scope > td > [data-oc-when]') ?? [])
      contestShortDates.revert?.(date);
  },
};

/**
 * The address says that a page has the submissions of one person. A long table is painted before its last row is read,
 * and hiding the repeated handle only then would move every row on a phone.
 */
export const submissionsOfOnePerson: SkinAdapter = {
  name: 'submissions-of-one-person',
  selector: '.status-frame-datatable',
  reason: 'A stylesheet cannot read the address of the page.',
  looks: 'skinned',
  matches: ({ pathname }) => /^\/submissions\/[^/]+/.test(pathname),
  adapt(table) {
    table.toggleAttribute(ONE_PERSON_ATTRIBUTE, true);
  },
  revert(table) {
    table.removeAttribute(ONE_PERSON_ATTRIBUTE);
  },
};

/** A narrow table of submissions takes the room for a whole verdict from the language and from a handle that repeats. */
export const submissionColumns: SkinAdapter = {
  name: 'submission-columns',
  selector: '.status-frame-datatable',
  reason:
    'A stylesheet can neither shorten "C++23 (GCC 14-64, msys2)" to "C++23" nor see that every row names one person.',
  looks: 'skinned',
  when: 'parsed',
  adapt(table) {
    for (const cell of table.querySelectorAll<HTMLElement>('td[data-oc-col="lang"]')) shortenLanguage(cell);
    const parties = [...table.querySelectorAll('td.status-party-cell')].map((cell) =>
      [...cell.querySelectorAll('a.rated-user')].map((link) => link.textContent.trim()).join(', '),
    );
    const isOnePerson = parties[0] !== '' && new Set(parties).size === 1;
    if (table.hasAttribute(ONE_PERSON_ATTRIBUTE) !== isOnePerson)
      table.toggleAttribute(ONE_PERSON_ATTRIBUTE, isOnePerson);
  },
  revert(table) {
    table.removeAttribute(ONE_PERSON_ATTRIBUTE);
    for (const cell of table.querySelectorAll(`[${SHORT_LANGUAGE_ATTRIBUTE}]`)) {
      cell.removeAttribute(SHORT_LANGUAGE_ATTRIBUTE);
      cell.removeAttribute('title');
    }
  },
};
