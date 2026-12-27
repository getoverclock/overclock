import type { SkinAdapter } from './adapter';

/** Attribute on a centred page heading: 'repeat' when the head row already says it, else 'label'. */
const PAGE_HEADING_ATTRIBUTE = 'data-oc-heading';

/** Words of Codeforces' own headings that say nothing beside the name of the page: "Submit solution". */
const FILLER_WORDS = new Set(['solution', 'top', 'recent', 'blog', 'posts', 'submissions']);

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}_.-]+/gu) ?? [];

/** Whether every word of `heading` stands in the head row already, so nothing is lost without the heading. */
export function headingRepeatsHead(heading: string, names: readonly string[]): boolean {
  const named = new Set(names.flatMap(words));
  const said = words(heading);
  return said.some((word) => named.has(word)) && said.every((word) => named.has(word) || FILLER_WORDS.has(word));
}

/**
 * A centred heading at the top of the content ("Submit solution", "Courses", "Recent actions") goes when the head
 * row or the caption of the table under it names the same thing, else it becomes a left aligned section label.
 */
export const pageHeading: SkinAdapter = {
  name: 'page-heading',
  selector: "#pageContent > div[style*='text-align: center']",
  reason: 'Whether a heading repeats the head row is known only by comparing their text.',
  looks: 'skinned',
  when: 'parsed',
  adapt(heading) {
    // Beside the headings, only the lines over the submit form: the contest name, or a message.
    const isHeading = heading.getAttribute('style')?.startsWith('margin: 0 auto; text-align: center');
    if (!isHeading && !heading.parentElement?.querySelector(':scope > form.submit-form')) return;
    const head = document.querySelector('.oc-head');
    const names = [
      /^\/submissions\/([^/]+)/.exec(location.pathname)?.[1] ?? '',
      head?.querySelector('.oc-head__title')?.textContent ?? '',
      head?.querySelector('.oc-tab[aria-current], .oc-tab[data-current]')?.textContent ?? '',
      // The box of the contest beside the content, where the line over the submit form is the name of the contest.
      document.querySelector('#sidebar .rtable th a')?.textContent ?? '',
      heading.nextElementSibling?.matches('.datatable')
        ? (heading.nextElementSibling.querySelector(':scope > div:not([class])')?.textContent ?? '')
        : '',
    ];
    const repeats =
      headingRepeatsHead(heading.textContent, names) && !heading.querySelector('a, button, input, select, [title]');
    heading.setAttribute(PAGE_HEADING_ATTRIBUTE, repeats ? 'repeat' : 'label');
  },
  revert(heading) {
    heading.removeAttribute(PAGE_HEADING_ATTRIBUTE);
  },
};
