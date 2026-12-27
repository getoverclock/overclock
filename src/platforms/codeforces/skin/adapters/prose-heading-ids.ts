import type { SkinAdapter } from './adapter';

const LONG_CODE_ATTRIBUTE = 'data-oc-code-long';
/** Inline code of this many characters or more is an example line, not a word in the sentence. */
const LONG_CODE_LENGTH = 40;

const addedIds = new WeakSet<HTMLElement>();
/** The number to try next for each slug, so a post of equal headings does not try every taken number again. */
const nextNumbers = new WeakMap<Document, Map<string, number>>();
/** Characters of a heading that its id and its outline label use; anyone can post a longer one. */
export const HEADING_TEXT_LENGTH = 300;

/** True on the help, API help and edu lesson pages, whose prose is reference text with headings worth linking. */
function isReferenceProsePage(url: URL): boolean {
  return /^\/(help|apiHelp)(\/|$)/.test(url.pathname) || url.pathname.startsWith('/edu/course/');
}

/** True on the pages that get an "On this page" outline: reference prose pages and single blog posts. */
export function isOutlinedProsePage(url: URL): boolean {
  return isReferenceProsePage(url) || /(^|\/)blog\/entry\/\d+/.test(url.pathname);
}

/** Lowercase words of the heading text joined by hyphens, for example "Return objects" to "return-objects". */
export function headingSlug(text: string): string {
  const slug = text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'section' : slug;
}

/** Gives each help, API and post heading without an id a unique slug id, so the "On this page" outline can link to it. */
export const proseHeadingIds: SkinAdapter = {
  name: 'prose-heading-ids',
  selector: '.ttypography h2, .ttypography h3',
  reason: 'An outline link needs an id on its heading, and Codeforces gives most help, API and post headings none.',
  looks: 'skinned',
  when: 'parsed',
  matches: isOutlinedProsePage,
  adapt(element) {
    if (element.id !== '') return;
    const page = element.ownerDocument;
    const base = headingSlug(element.textContent.trimStart().slice(0, HEADING_TEXT_LENGTH));
    const numbers = nextNumbers.get(page) ?? new Map<string, number>();
    nextNumbers.set(page, numbers);
    let n = numbers.get(base) ?? 1;
    const id = (): string => (n === 1 ? base : `${base}-${String(n)}`);
    // eslint-disable-next-line unicorn/prefer-query-selector -- Ids have an index; a selector can walk the document.
    while (page.getElementById(id())) n += 1;
    element.id = id();
    numbers.set(base, n + 1);
    addedIds.add(element);
  },
  revert(element) {
    if (!addedIds.has(element)) return;
    addedIds.delete(element);
    nextNumbers.delete(element.ownerDocument);
    element.removeAttribute('id');
  },
};

/** Marks long inline code (a request URL, a signature string) so the stylesheet shows it as a block, not a broken chip. */
export const proseLongCode: SkinAdapter = {
  name: 'prose-long-code',
  selector: '.ttypography code',
  reason: 'CSS cannot measure the length of an element text, and only long inline code should become a block.',
  looks: 'skinned',
  when: 'parsed',
  matches: isReferenceProsePage,
  adapt(element) {
    if (element.closest('pre') !== null) return;
    if (element.textContent.length < LONG_CODE_LENGTH) return;
    element.setAttribute(LONG_CODE_ATTRIBUTE, '');
  },
  revert(element) {
    element.removeAttribute(LONG_CODE_ATTRIBUTE);
  },
};
