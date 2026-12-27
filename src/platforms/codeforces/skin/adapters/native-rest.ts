import type { SkinAdapter } from './adapter';

/**
 * On a native box that Overclock replaces, and on the boxes in it, while it holds something Overclock shows nowhere:
 * the box stays in view.
 */
export const REST_ATTRIBUTE = 'data-oc-rest';
/** On the parts of such a box that Overclock does show, so that only the rest is seen. */
const COVERED_ATTRIBUTE = 'data-oc-covered';
/** On words or an element between the known parts of a line whose own text the kit draws at size 0. */
const LOOSE_ATTRIBUTE = 'data-oc-rest-loose';

interface ReplacedBox {
  readonly box: string;
  /** What Overclock shows elsewhere, or leaves out on purpose. */
  readonly shown: string;
  /** Words of the site that say nothing the page does not say without them. */
  readonly words?: RegExp;
}

const NOTHING =
  'script, style, template, noscript, link, meta, br, hr, input[type="hidden"], [class^="oc-"], .oc, [data-oc-table-caption]';
const CONTROL = 'button, input, select, textarea, img, iframe, video, [title]';
const HAS_WORDS = /[\p{L}\p{N}]/u;

const isHiddenBySite = (element: Element): boolean =>
  element instanceof HTMLElement && (element.hasAttribute('hidden') || element.style.display === 'none');

/** Whether `box` holds words or something to press that `shown` does not name. `words` are bare words that say nothing. */
export function holdsMoreThan(box: Element, shown: string, words?: RegExp): boolean {
  return [...box.childNodes].some((node) => {
    if (node instanceof Text) return HAS_WORDS.test(node.data) && !words?.test(node.data);
    if (!(node instanceof Element) || node.matches(NOTHING) || isHiddenBySite(node) || node.matches(shown))
      return false;
    return node.matches(CONTROL) || holdsMoreThan(node, shown, words);
  });
}

type Marks = Map<Element, typeof COVERED_ATTRIBUTE | typeof REST_ATTRIBUTE>;

/** Collects the marks of `box` and of what is in it. True when it holds more than `shown`. */
function collectMarks(marks: Marks, box: Element, shown: string, words?: RegExp): boolean {
  if (!holdsMoreThan(box, shown, words)) return false;
  marks.set(box, REST_ATTRIBUTE);
  for (const part of box.children) {
    if (part.matches(NOTHING) || isHiddenBySite(part)) continue;
    if (part.matches(shown) || (!part.matches(CONTROL) && !collectMarks(marks, part, shown, words)))
      marks.set(part, COVERED_ATTRIBUTE);
  }
  return true;
}

/** Writes only what differs, so a second run on the same box changes nothing on the page. */
function writeMarks(box: Element, marks: Marks): void {
  for (const part of [box, ...box.querySelectorAll(`[${COVERED_ATTRIBUTE}], [${REST_ATTRIBUTE}]`)])
    for (const name of [COVERED_ATTRIBUTE, REST_ATTRIBUTE] as const)
      if (part.hasAttribute(name) && marks.get(part) !== name) part.removeAttribute(name);
  for (const [part, name] of marks) if (!part.hasAttribute(name)) part.setAttribute(name, '');
}

/**
 * Lets the kit hide `box` only while everything in it is `shown` elsewhere. With more in it the box stays, and only
 * the shown parts go. True when the box stays.
 */
export function keepRest(box: Element, shown: string, words?: RegExp): boolean {
  const marks: Marks = new Map();
  const stays = collectMarks(marks, box, shown, words);
  writeMarks(box, marks);
  return stays;
}

/** The native boxes the kit hides whole because Overclock draws their content in another place. */
export const REPLACED_BOXES: readonly ReplacedBox[] = [
  {
    box: '#header',
    shown: '#header > div:first-child > a, #header :is(.lang-chooser, .lang) a, .header-bell, .side-bell',
  },
  { box: '.roundbox.menu-box', shown: 'ul.main-menu-list > li > a[href], form[action="/search"]' },
  { box: '#pageContent > .second-level-menu', shown: 'ul.second-level-menu-list > li > a[href]' },
  {
    // The filter bar takes the list button, the row count and the search of the table.
    box: '.datatable > div:not([class], [data-oc-table-holder]):not(:has(> table))',
    shown: 'i.userListMarker, span.rowCount, img.closed, span.filter, [data-oc-table-page-controls]',
  },
  { box: '#pageContent > div[data-oc-contest-heading] > div.contest-name', shown: 'a[href]' },
  { box: '.topic > .meta > :is(div, span):not([class])', shown: '.meta .meta' },
  {
    box: '.topic > .meta .right-meta li:nth-child(-n + 2)',
    shown: 'a[href^="/profile/"], .rated-user, .format-humantime, img[src*="user_16x16"], img[src*="date_16x16"]',
  },
  // An empty cell in the place of a label, and the choice of the graph that the chart head has too.
  { box: 'tr.subscription-row > td:first-child', shown: '.oc' },
  {
    box: '#pageContent > div > .roundbox[style*="width: 30em"] > form tr:not(.subscription-row) > td:first-child:not(.field-name, [colspan])',
    shown: '.oc',
  },
  { box: 'div.roundbox > div:has(> #typeSelectForm)', shown: '#typeSelectForm' },
  { box: '#footer > div:nth-child(2):not(.smaller)', shown: '#footer', words: /Web 2\.0/ },
];

const watched = new WeakMap<Element, MutationObserver>();

export const nativeRest: SkinAdapter = {
  name: 'native-rest',
  selector: REPLACED_BOXES.map(({ box }) => box).join(', '),
  reason:
    'Whether a box holds more than Overclock shows elsewhere is known only by reading it, and a rule that hides the whole box would hide a message or a control of the site with it.',
  looks: 'skinned',
  when: 'parsed',
  adapt(box) {
    const entry = REPLACED_BOXES.find((candidate) => box.matches(candidate.box));
    if (!entry || watched.has(box)) return;
    const check = (): void => {
      keepRest(box, entry.shown, entry.words);
    };
    check();
    // The site adds messages and controls from script, also long after the page is ready.
    const observer = new MutationObserver(check);
    observer.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'hidden'] });
    watched.set(box, observer);
  },
  revert(box) {
    watched.get(box)?.disconnect();
    watched.delete(box);
    writeMarks(box, new Map());
  },
};

/** The lines whose separators the kit draws at size 0, with the parts that have a size of their own. */
const LINES: readonly ReplacedBox[] = [
  {
    box: '.topic > .info',
    shown: 'a.rated-user, .format-humantime, img, .topic-actions',
    words: /^[\s,]*(?:By|Автор|translation|перевод)?[\s,:]*$/i,
  },
  { box: 'div._nameBody', shown: '[class*="_name"], .format-humantime, a' },
  { box: 'p.topic-options, p.collapsible-topic-options', shown: 'a' },
  { box: '.comment-table .info > div[style*="right:0"]', shown: '*' },
  { box: '#sidebar .sidebox .bottom-links td:first-child', shown: 'a' },
  { box: 'div.roundbox .title-photo div.smaller', shown: 'a' },
  { box: '#footer > div.smaller', shown: 'a' },
];

const wrappedWords = new WeakMap<Element, HTMLElement[]>();

export const nativeLineRest: SkinAdapter = {
  name: 'native-line-rest',
  selector: LINES.map(({ box }) => box).join(', '),
  reason: 'The separators of these lines are bare text, and size 0 hides every other word beside them too.',
  looks: 'skinned',
  when: 'parsed',
  adapt(line) {
    const entry = LINES.find((candidate) => line.matches(candidate.box));
    if (!entry || wrappedWords.has(line)) return;
    const wraps: HTMLElement[] = [];
    for (const node of [...line.childNodes]) {
      if (node instanceof Element) {
        if (!node.matches(NOTHING) && !node.matches(entry.shown)) node.setAttribute(LOOSE_ATTRIBUTE, '');
      } else if (node instanceof Text && HAS_WORDS.test(node.data) && !entry.words?.test(node.data)) {
        const words = line.ownerDocument.createElement('span');
        words.setAttribute(LOOSE_ATTRIBUTE, '');
        node.replaceWith(words);
        words.append(node);
        wraps.push(words);
      }
    }
    wrappedWords.set(line, wraps);
  },
  revert(line) {
    for (const words of wrappedWords.get(line) ?? []) words.replaceWith(...words.childNodes);
    wrappedWords.delete(line);
    for (const part of line.querySelectorAll(`:scope > [${LOOSE_ATTRIBUTE}]`)) part.removeAttribute(LOOSE_ATTRIBUTE);
  },
};
