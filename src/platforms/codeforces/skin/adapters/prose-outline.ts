import type { SkinAdapter } from './adapter';
import { HEADING_TEXT_LENGTH, isOutlinedProsePage, proseHeadingIds } from './prose-heading-ids';

/** Set by aside-shape when every aside box is hidden. The outline fills the aside, so it lifts the mark meanwhile. */
const ASIDE_EMPTY_ATTRIBUTE = 'data-oc-aside-empty';
/** Fewer sections than this make a page short enough to read without an outline. */
const MIN_OUTLINE_SECTIONS = 3;
/** Section starts: headings, and the help page's answers, which are named anchors that open with a bold title. */
const SECTION_SELECTOR = 'h2, h3, a[name] > b:first-child';
/** A section is current once its title passes this share of the window height from the top. */
const CURRENT_LINE = 0.3;

interface OutlineSection {
  readonly level: 2 | 3;
  readonly label: string;
  readonly target: HTMLElement;
  readonly href: string;
}

const outlines = new WeakMap<
  HTMLElement,
  { nav: HTMLElement; observer: IntersectionObserver; asideWasEmpty: boolean }
>();

/** The sections of `prose` in page order, with the link target of each. Heading ids come from prose-heading-ids. */
export function outlineSections(prose: Element): OutlineSection[] {
  const sections: OutlineSection[] = [];
  for (const start of prose.querySelectorAll<HTMLElement>(SECTION_SELECTOR)) {
    const label = start.textContent
      .trimStart()
      .slice(0, HEADING_TEXT_LENGTH)
      .replace(/\s+/g, ' ')
      .replace(/[\s:]+$/, '')
      .trim();
    if (label === '') continue;
    if (start.tagName === 'B') {
      const anchor = start.parentElement;
      const name = anchor?.getAttribute('name');
      if (!anchor || !name) continue;
      sections.push({ level: 3, label, target: anchor, href: `#${name}` });
      continue;
    }
    proseHeadingIds.adapt(start);
    sections.push({ level: start.tagName === 'H2' ? 2 : 3, label, target: start, href: `#${start.id}` });
  }
  return sections;
}

/** The outline as a two level list: level 3 sections nest under the level 2 section before them. */
function buildOutline(sections: readonly OutlineSection[]): { nav: HTMLElement; links: HTMLAnchorElement[] } {
  const nav = document.createElement('nav');
  nav.className = 'oc oc-outline';
  nav.setAttribute('aria-labelledby', 'oc-outline-title');
  const title = document.createElement('p');
  title.className = 'oc-outline__title';
  title.id = 'oc-outline-title';
  title.textContent = 'On this page';
  const list = document.createElement('ul');
  list.className = 'oc-outline__list';
  nav.append(title, list);

  const links: HTMLAnchorElement[] = [];
  let parentItem: HTMLLIElement | null = null;
  for (const section of sections) {
    const item = document.createElement('li');
    item.className = 'oc-outline__item';
    const link = document.createElement('a');
    link.className = 'oc-outline__link';
    link.href = section.href;
    link.textContent = section.label;
    link.title = section.label;
    item.append(link);
    links.push(link);
    if (section.level === 2 || !parentItem) {
      list.append(item);
      parentItem = section.level === 2 ? item : null;
      continue;
    }
    let sublist = parentItem.querySelector<HTMLUListElement>(':scope > ul');
    if (!sublist) {
      sublist = document.createElement('ul');
      sublist.className = 'oc-outline__list oc-outline__list--nested';
      parentItem.append(sublist);
    }
    sublist.append(item);
  }
  return { nav, links };
}

/** Marks the link of the last section whose title is above the current line, or the first one at the page top. */
function markCurrentSection(sections: readonly OutlineSection[], links: readonly HTMLAnchorElement[]): void {
  const line = window.innerHeight * CURRENT_LINE;
  let current = 0;
  sections.forEach((section, index) => {
    if (section.target.getBoundingClientRect().top <= line) current = index;
  });
  links.forEach((link, index) => {
    if (index === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}

/** Attribute on `#body` while the empty aside of a help page is kept for the outline that comes with the parsed page. */
const OUTLINE_WAITS_ATTRIBUTE = 'data-oc-outline-waits';
/** The help pages are reference texts of many sections, so their outline is certain before the text is parsed. */
const HELP_PAGES = /^\/(?:help|apiHelp)(?:\/|$)/;

/** Keeps the column of the outline free from the first paint, so the text does not move aside when the outline comes. */
export const proseOutlinePlace: SkinAdapter = {
  name: 'prose-outline-place',
  selector: '#pageContent',
  reason: 'Only the address tells that a page will get an outline while its text is still arriving.',
  looks: 'skinned',
  matches: (url) => HELP_PAGES.test(url.pathname),
  adapt(content) {
    const body = content.closest('#body');
    if (document.readyState !== 'loading' || !body?.hasAttribute(ASIDE_EMPTY_ATTRIBUTE)) return;
    body.removeAttribute(ASIDE_EMPTY_ATTRIBUTE);
    body.setAttribute(OUTLINE_WAITS_ATTRIBUTE, '');
  },
  revert(content) {
    content.closest('#body')?.removeAttribute(OUTLINE_WAITS_ATTRIBUTE);
  },
};

/**
 * Puts a sticky "On this page" outline in the empty aside of a long prose page (help, API help, edu text, a post):
 * h2 and h3 as a two level list, with the section in view marked while the page scrolls.
 */
export const proseOutline: SkinAdapter = {
  name: 'prose-outline',
  selector: '#pageContent',
  reason: 'The outline is built from the headings the page has, and only when every aside box is hidden.',
  looks: 'skinned',
  when: 'parsed',
  matches: isOutlinedProsePage,
  adapt(content) {
    const body = content.closest('#body');
    const sidebar = body?.querySelector<HTMLElement>('#sidebar');
    const prose = content.querySelector('.ttypography');
    if (body?.hasAttribute(OUTLINE_WAITS_ATTRIBUTE)) {
      body.removeAttribute(OUTLINE_WAITS_ATTRIBUTE);
      body.setAttribute(ASIDE_EMPTY_ATTRIBUTE, '');
    }
    if (!body || !sidebar || !prose) return;
    const asideWasEmpty = body.hasAttribute(ASIDE_EMPTY_ATTRIBUTE);
    // The column of Help is there for its outline, so a box that Codeforces adds stands above it.
    const isForOutline = /^\/help(?:\/|$)/.test(location.pathname);
    if (!asideWasEmpty && !isForOutline && sidebar.querySelector(':scope > .sidebox') !== null) return;
    const sections = outlineSections(prose);
    if (sections.length < MIN_OUTLINE_SECTIONS) return;

    const { nav, links } = buildOutline(sections);
    sidebar.prepend(nav);
    body.removeAttribute(ASIDE_EMPTY_ATTRIBUTE);
    const observer = new IntersectionObserver(
      () => {
        markCurrentSection(sections, links);
      },
      { rootMargin: `0px 0px -${String((1 - CURRENT_LINE) * 100)}% 0px` },
    );
    for (const section of sections) observer.observe(section.target);
    markCurrentSection(sections, links);
    outlines.set(content, { nav, observer, asideWasEmpty });
  },
  revert(content) {
    const outline = outlines.get(content);
    if (!outline) return;
    outlines.delete(content);
    outline.observer.disconnect();
    outline.nav.remove();
    if (outline.asideWasEmpty) content.closest('#body')?.setAttribute(ASIDE_EMPTY_ATTRIBUTE, '');
  },
};
