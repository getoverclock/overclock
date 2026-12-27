import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from 'playwright';

import { type LabBrowser, launchLab, type LaunchOptions, openLabPage, openNativePage } from './browser';
import { type LabPage, resolvePagePath, selectLabPages } from './pages';
import { readFixtureIndex } from './paths';

/** Something a person can see or press on a page. */
export interface Part {
  /**
   * `press`: a link, button or field. `tip`: an element that explains itself in a tooltip. `words`: a short text.
   * `cut`: a text that its box cuts, with no way to scroll to the rest and no tooltip that says it.
   */
  readonly kind: 'press' | 'tip' | 'words' | 'cut';
  /** The address of a link without host, query and hash, the name of a field, or the thing a star marks; empty for everything else. */
  readonly address: string;
  readonly text: string;
  readonly title: string;
  /** Tag and classes of the parent and the element, without numbers: the same for every row of a list. */
  readonly native: string;
}

interface AllowEntry {
  /** Matches the page id. Left out, the entry counts for every page. */
  readonly page?: string;
  /** Left out, the entry counts at both widths. */
  readonly width?: (typeof WIDTHS)[number];
  /** Matches the `native` name of a part. */
  readonly native: string;
  /** Matches the text or the title of a part. Left out, every text matches. */
  readonly text?: string;
  /**
   * The element of ours that shows the same. The check looks for it on every page: it must be in view, or one press
   * away, and hold the address, the words or the tooltip of the part.
   */
  readonly shownBy?: string;
  /** A button to press first, when what stands instead opens only then. */
  readonly open?: string;
  /** How our words differ from the words of Codeforces: patterns and what they become, applied in this order. */
  readonly rewritten?: readonly (readonly [pattern: string, words: string])[];
  /** The row of the decision log that takes the part away on purpose. It stands in place of `shownBy`. */
  readonly decision?: string;
  readonly reason: string;
}

/** A kind of part that shows on the page of Codeforces and not with Overclock. */
export interface Loss {
  readonly native: string;
  readonly kind: Part['kind'];
  readonly count: number;
  readonly samples: readonly string[];
}

/** Groups that each take about a minute, so a change is checked on the pages it touches. */
export const LOST_GROUPS: Readonly<Record<string, readonly string[]>> = {
  lists: [
    'problemset',
    'problemset-status',
    'problemset-standings',
    'gyms',
    'contests',
    'catalog',
    'edu',
    'edu-course',
  ],
  contest: [
    'contest',
    'contest-problems',
    'contest-standings',
    'contest-friends',
    'contest-status',
    'contest-my',
    'gym-contest',
  ],
  problem: [
    'problem',
    'contest-problem',
    'gym-problem',
    'contest-submit',
    'problemset-submit',
    'submission',
    'failed-submission',
  ],
  posts: ['home', 'top', 'blog-entry', 'blog-tutorial', 'blog', 'recent-actions', 'search', 'help'],
  people: [
    'profile',
    'profile-other',
    'submissions',
    'friends',
    'talks',
    'lists',
    'favourites',
    'groups',
    'ratings-friends',
  ],
  other: ['customtest', 'settings', 'calendar', 'api-help', 'not-found', 'ratings'],
};

const ALLOWLIST_FILE = join(import.meta.dirname, 'lost-allowlist.json');
const SAMPLES = 4;
/** Most of the time of a page is waiting until it is quiet. */
const PAGES_AT_ONCE = 2;
/** A laptop and a phone: the narrow layout hides other parts than the wide one. */
const WIDTHS = [1440, 390] as const;

const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** Whole words with a space on each side: "Dec 1" is not in "Dec 12". */
const words = (text: string): string =>
  ` ${text
    .toLowerCase()
    .replace(/(?<=\d),(?=\d)/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;

/**
 * The parts of the native page that a person cannot find with Overclock. A link is found by its address, and a field by its name,
 * wherever it stands now; everything else by its words, or by its tooltip, on the page or one press away in a menu.
 */
export function lostParts(native: readonly Part[], ours: readonly Part[]): Part[] {
  const whole = ours.filter((part) => part.kind !== 'cut');
  const addresses = new Set(whole.map((part) => part.address));
  const said = plain(whole.map((part) => `${part.text} ${part.title}`).join(' '));
  const isSaid = (text: string): boolean => plain(text).length > 0 && said.includes(plain(text));
  const natives = new Set(whole.map((part) => part.native));
  const isLost = (part: Part): boolean => {
    if (part.address) return !addresses.has(part.address);
    if (plain(part.text) || plain(part.title)) return !(isSaid(part.text) || isSaid(part.title));
    // An arrow or a cross has no words: the same element is in view, or it is not.
    return !natives.has(part.native);
  };
  const cutNatively = new Set(native.filter((part) => part.kind === 'cut').map((part) => plain(part.text)));
  const readable = plain(native.map((part) => part.text).join(' '));
  const cut = ours.filter(
    (part) => part.kind === 'cut' && !cutNatively.has(plain(part.text)) && readable.includes(plain(part.text)),
  );
  return [...native.filter((part) => part.kind !== 'cut' && isLost(part)), ...cut];
}

/** Puts the losses of a page together by their kind of element. */
export function groupLosses(lost: readonly Part[]): Loss[] {
  const groups = Map.groupBy(lost, (part) => `${part.kind} ${part.native}`);
  return [...groups.values()].flatMap((parts) => {
    const [first] = parts;
    if (!first) return [];
    const samples = parts.map(({ text, title, address }) =>
      [text, title && `(${title})`, address].filter(Boolean).join(' '),
    );
    return {
      native: first.native,
      kind: first.kind,
      count: parts.length,
      samples: [...new Set(samples)].slice(0, SAMPLES),
    };
  });
}

export function readAllowlist(): readonly AllowEntry[] {
  const entries = JSON.parse(readFileSync(ALLOWLIST_FILE, 'utf8')) as AllowEntry[];
  for (const entry of entries)
    if (!entry.reason.trim() || Boolean(entry.shownBy) === Boolean(entry.decision))
      throw new Error(`lost-allowlist.json: "${entry.native}" needs a reason, and either shownBy or a decision`);
  return entries;
}

export function isAbout(entry: AllowEntry, page: string, part: Part): boolean {
  return (
    (!entry.page || new RegExp(`^(?:${entry.page})$`).test(page)) &&
    new RegExp(entry.native).test(part.native) &&
    (!entry.text || [part.text, part.title].some((text) => new RegExp(entry.text ?? '', 'u').test(text)))
  );
}

/** Whether one of `shown`, the parts found at `shownBy`, holds what the lost part held. */
export function isProven(entry: AllowEntry, part: Part, shown: readonly Part[]): boolean {
  if (part.address && shown.some((ours) => ours.address === part.address)) return true;
  const wanted = [part.text, part.title, part.address]
    .map((text) =>
      words((entry.rewritten ?? []).reduce((said, [from, to]) => said.replace(new RegExp(from, 'gu'), to), text)),
    )
    .filter((said) => said.trim());
  return shown.some((ours) => wanted.some((said) => words(`${ours.text} ${ours.title}`).includes(said)));
}

/** Runs in the page. Lists what a person can see or press there, and what waits in a closed menu of ours. */
export function readParts(shownBy?: string): Part[] {
  const PRESS = 'a[href], button, input:not([type="hidden"]), select, textarea, [onclick], img.toggle-favourite';
  /** Text a person reads as a whole, and code: its words are no part of the page around it. */
  const PROSE =
    '.ttypography, .problem-statement, pre, code, script, style, noscript, textarea, select, svg, .ace_editor, .MathJax, #facebox';
  /** One press away: what waits in a closed menu of ours, or in the bar where a narrow window folds the tabs. */
  const OWN_MENU =
    '.oc-popover, .oc [role="menu"], .oc [role="listbox"], .oc [popover], [popover].oc, dialog.oc, .oc-bar';
  const nameOf = (element: Element): string => {
    const id = element.id && !/\d{2}/.test(element.id) ? `#${element.id}` : '';
    const classes = [...element.classList].filter((name) => !/\d{2}|^oc-|^user-/.test(name)).map((name) => `.${name}`);
    return element.localName + id + classes.join('');
  };
  const signature = (element: Element): string =>
    `${element.parentElement ? `${nameOf(element.parentElement)} > ` : ''}${nameOf(element)}`;
  /**
   * What a button in view brings back: an aside box or a folded one, and the later rows of a short list. The highest
   * hidden element decides, so a part that is hidden for itself inside such a box still counts as lost.
   */
  const PUT_AWAY =
    '#sidebar, #sidebar > .sidebox:not([data-oc-filter-bar-source]), #sidebar > :is(.ContestVirtualFrame, .ContestCloneSidebarFrame) > *, .top-contributed ~ .top-contributed > *, .top-contributed tr, [data-oc-short-list] li, [data-oc-short-list] tr, tr[data-oc-contest-later]';
  const isPutAway = (element: Element): boolean => {
    let hidden: Element | null = null;
    for (let part: Element | null = element; part; part = part.parentElement)
      if (getComputedStyle(part).display === 'none') hidden = part;
    return hidden?.matches(PUT_AWAY) ?? false;
  };
  /** A wide table or a row of tabs in a narrow window: a swipe brings the rest. */
  const scrollsSideways = (element: Element): boolean => {
    for (let box = element.parentElement; box; box = box.parentElement)
      if (box.scrollWidth > box.clientWidth && /auto|scroll/.test(getComputedStyle(box).overflowX)) return true;
    return false;
  };
  // Opacity does not count: the tools of a row wait at 0 until the pointer or the focus is on the row.
  const isSeen = (element: Element): boolean => {
    if (element.closest(OWN_MENU)) return true;
    // Our icon stands in for an image, and a list of the site or of ours for a select: the holder tells.
    const shown = element.matches('select, [data-oc-icon-replaced]') ? (element.parentElement ?? element) : element;
    if (!shown.checkVisibility({ visibilityProperty: true })) return isPutAway(element);
    const { width, height, right, left } = shown.getBoundingClientRect();
    if (width < 2 || height < 2) return false;
    const isBeside = right < 0 || left > document.documentElement.scrollWidth;
    if (isBeside && !scrollsSideways(shown)) return false;
    // A short name of ours stands over the full one, which is the tooltip.
    const isNamedShort = element.matches('[title]') && getComputedStyle(element, '::before').content.startsWith('"');
    return getComputedStyle(element).fontSize !== '0px' || isNamedShort || element.matches('img, input, button, svg');
  };
  const addressOf = (element: Element): string => {
    const field = element.matches('input, select, textarea') ? element.getAttribute('name') : null;
    if (field) return `field ${field}`;
    const starred = element.getAttribute('data-entityid');
    if (starred) return `star ${starred}`;
    const href = element.getAttribute('href');
    if (!(element instanceof HTMLAnchorElement) || !href || /^(#|javascript:)/.test(href)) return '';
    const url = new URL(element.href);
    const isHere = url.origin === location.origin || url.hostname === 'codeforces.com';
    const locale = url.searchParams.get('locale');
    const path = url.pathname.replace(/^\/[0-9a-f]{32}/, '').replace(/\/$/, '') || '/';
    // The language links lead to the page itself.
    return locale ? `locale ${locale}` : `${isHere ? '' : url.host}${path}`;
  };
  /** The words a stylesheet draws around an element, as in `content: 'Person'`. */
  const drawn = (element: Element): string =>
    ['::before', '::after']
      .map((side) => /^"(.*)"$/.exec(getComputedStyle(element, side).content)?.[1] ?? '')
      .join(' ');
  const wordsOf = (element: Element): string => {
    if (element.matches('select')) return element.selectedOptions[0]?.text ?? '';
    if (element.matches('input, textarea')) return (element as HTMLInputElement).value;
    return element.textContent;
  };
  const short = (text: string | null): string => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
  const parts: Part[] = [];
  if (shownBy) {
    for (const element of document.querySelectorAll(shownBy)) {
      // The kit draws some names itself and gives the native text the size 0.
      if (!isSeen(element) && !(element.checkVisibility({ visibilityProperty: true }) && drawn(element).trim()))
        continue;
      const titled = [element, ...element.querySelectorAll('[title], [aria-label]')];
      parts.push({
        kind: 'words',
        address: addressOf(element),
        // Not the text of the nodes: a part of ours that is hidden proves nothing.
        text: `${element instanceof HTMLElement && !element.matches('input, select, textarea') ? element.innerText : wordsOf(element)} ${drawn(element)}`
          .replace(/\s+/g, ' ')
          .trim(),
        title: titled
          .map((part) => ['title', 'aria-label', 'placeholder'].map((name) => part.getAttribute(name) ?? '').join(' '))
          .join(' '),
        native: signature(element),
      });
    }
    return parts;
  }
  /** Whether a box on the way up cuts the text, and neither a scroll nor a tooltip shows the rest. */
  const isCut = (node: Node, holder: Element, text: string): boolean => {
    // Our tooltip of a cut text is written when the pointer comes.
    holder.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    for (let part: Element | null = holder; part && part !== document.body; part = part.parentElement) {
      if ((part.getAttribute('title') ?? '').replace(/\s+/g, ' ').includes(text)) return false;
      const { overflowX, overflowY, position } = getComputedStyle(part);
      const edge = part.getBoundingClientRect();
      if (/auto|scroll/.test(`${overflowX} ${overflowY}`)) return false;
      const cutsX = /hidden|clip/.test(overflowX) && (box.right > edge.right + 3 || box.left < edge.left - 3);
      const cutsY = /hidden|clip/.test(overflowY) && (box.bottom > edge.bottom + 4 || box.top < edge.top - 4);
      if (cutsX || cutsY) return true;
      if (position === 'fixed') return false;
    }
    return false;
  };
  for (const element of document.body.querySelectorAll(`${PRESS}, [title]`)) {
    if (element.closest('script, noscript, .problem-statement, .ttypography') || !isSeen(element)) continue;
    // A field that is off cannot be used on Codeforces either.
    if (element.matches(':disabled')) continue;
    const isPress = element.matches(PRESS);
    // A picture in a link: its tooltip belongs to the link.
    const picture = isPress ? element.querySelector('img[title]') : null;
    if (!isPress && element.matches('img') && element.closest('a, button')) continue;
    parts.push({
      kind: isPress ? 'press' : 'tip',
      address: addressOf(element),
      text: short(wordsOf(element)),
      title: short(
        ['title', 'aria-label', 'alt'].map((name) => element.getAttribute(name)).find(Boolean) ??
          (picture && isSeen(picture) ? picture.getAttribute('title') : ''),
      ),
      native: signature(element),
    });
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const holder = node.parentElement;
    const text = short(node.nodeValue);
    if (!holder || !/\p{L}{3}/u.test(text) || holder.closest(PROSE) || !isSeen(holder)) continue;
    if (!holder.closest(OWN_MENU) && !isPutAway(holder) && isCut(node, holder, text)) {
      parts.push({ kind: 'cut', address: '', text, title: '', native: signature(holder) });
      continue;
    }
    if (holder.closest('a, button')) continue;
    parts.push({
      kind: 'words',
      address: '',
      text,
      title: short(holder.closest('[title]')?.getAttribute('title') ?? ''),
      native: signature(holder),
    });
  }
  return parts;
}

interface PageReport {
  readonly page: string;
  readonly width: number;
  readonly native: number;
  readonly allowed: number;
  readonly losses: Loss[];
  /** Entries of the allow list whose element does not hold what they say: the lost part, and what stands there. */
  readonly disproved: readonly string[];
  /** Side boxes of which only the title is left: their content went to another place and the box did not. */
  readonly bareTitles: readonly string[];
  readonly error?: string;
}

/** The titles of the side boxes that show nothing under them. A title that can be pressed opens its box. */
function readBareTitles(): string[] {
  const isSeen = (element: Element): boolean =>
    element.checkVisibility({ visibilityProperty: true }) &&
    element.getBoundingClientRect().height > 1 &&
    getComputedStyle(element).fontSize !== '0px';
  return [...document.querySelectorAll('#sidebar > .sidebox')].flatMap((box) => {
    const title = box.querySelector(':scope > .caption');
    if (!title || !isSeen(title) || title.matches('[role="button"]') || title.querySelector('a, button')) return [];
    const holdsSomething = [...box.querySelectorAll('*')].some((part) => {
      if (title.contains(part) || !isSeen(part)) return false;
      const hasWords = [...part.childNodes].some((node) => node instanceof Text && node.data.trim());
      return hasWords || part.matches('input, select, textarea, button, img, svg, canvas, iframe');
    });
    return holdsSomething ? [] : [title.textContent.replace(/\s+/g, ' ').trim()];
  });
}

/** Opens the menus of the bar and of the tab row one after another: most of them are drawn only when they open. */
async function readMenus(page: Page, read: (page: Page) => Promise<Part[]>): Promise<Part[]> {
  const parts: Part[] = [];
  for (const trigger of await page.locator('.oc-bar [aria-haspopup="menu"], .oc-head [aria-haspopup="menu"]').all()) {
    if (!(await trigger.isVisible())) continue;
    await trigger.click({ timeout: 3000 });
    await page.waitForTimeout(150);
    parts.push(...(await read(page)));
    await page.keyboard.press('Escape');
  }
  return parts;
}

/**
 * Opens every page without and with Overclock and lists what a person can see or press on the first and not on the
 * second. A loss that `lost-allowlist.json` does not explain fails the check.
 */
export async function findLost(options: {
  readonly launch: Omit<LaunchOptions, 'extension'>;
  readonly theme: string;
  readonly pages: readonly string[];
}): Promise<Record<string, unknown>> {
  const allowlist = readAllowlist();
  const used = new Set<AllowEntry>();
  const { vars } = readFixtureIndex();
  const started = Date.now();
  const reports: PageReport[] = [];
  const open: LabBrowser[] = [];
  const launch = async (extension: boolean, width: number): Promise<LabBrowser> => {
    const lab = await launchLab({ ...options.launch, viewport: { width, height: 900 }, extension });
    open.push(lab);
    return lab;
  };
  const read = async (page: Page): Promise<Part[]> => {
    // tsx wraps every named function of this file in a call that only this file has.
    await page.evaluate('globalThis.__name ??= (value) => value');
    return page.evaluate(readParts, undefined);
  };
  const readNative = async (native: LabBrowser, page: LabPage): Promise<Part[]> => {
    const before = await openNativePage(native.context, resolvePagePath(page, vars));
    const parts = await read(before);
    await before.close();
    return parts;
  };
  const check = async (
    nativeRead: Promise<Part[]>,
    lab: LabBrowser,
    page: LabPage,
    width: number,
  ): Promise<PageReport> => {
    const after = (
      await openLabPage(lab.context, resolvePagePath(page, vars), options.theme, undefined, { wait: 'quiet' })
    ).page;
    // The long lists draw a row when it comes near.
    await after.evaluate(async () => {
      for (let top = 0; top < document.documentElement.scrollHeight; top += innerHeight) {
        scrollTo(0, top);
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      // Drawn rows are higher on a phone, so the end moves away.
      for (let height = 0; height !== document.documentElement.scrollHeight;) {
        height = document.documentElement.scrollHeight;
        scrollTo(0, height);
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      scrollTo(0, 0);
    });
    const nativeParts = await nativeRead;
    const inView = await read(after);
    const bareTitles = await after.evaluate(readBareTitles);
    const ourParts = [...inView, ...(await readMenus(after, read))];
    const lost = lostParts(nativeParts, ourParts);
    const explained = new Set<Part>();
    const disproved = new Set<string>();
    for (const entry of allowlist) {
      const about = lost.filter(
        (part) => !explained.has(part) && (entry.width ?? width) === width && isAbout(entry, page.id, part),
      );
      if (about.length === 0) continue;
      used.add(entry);
      if (entry.open) await after.locator(entry.open).first().click({ timeout: 3000 });
      const shown = entry.shownBy ? await after.evaluate(readParts, entry.shownBy) : [];
      if (entry.open) await after.keyboard.press('Escape');
      const held = shown.map((ours) => [ours.text, ours.title, ours.address].filter(Boolean).join(' | '));
      for (const part of about) {
        if (entry.decision || isProven(entry, part, shown)) explained.add(part);
        else
          disproved.add(
            `${part.text || part.title || part.address}: not in ${entry.shownBy ?? ''} (${held.join(' ; ').slice(0, 300) || 'nothing in view'})`,
          );
      }
    }
    const unexplained = lost.filter((part) => !explained.has(part));
    await after.close();
    return {
      page: page.id,
      width,
      native: nativeParts.length,
      allowed: lost.length - unexplained.length,
      losses: groupLosses(unexplained),
      disproved: [...disproved].slice(0, SAMPLES),
      bareTitles,
    };
  };
  try {
    // Codeforces has one layout for every width, so its page is read once.
    const native = await launch(false, WIDTHS[0]);
    const pages = selectLabPages(options.pages);
    const nativeParts = new Map<string, Promise<Part[]>>();
    for (const width of WIDTHS) {
      const lab = await launch(true, width);
      const rest = [...pages.entries()];
      const offset = reports.length;
      const checkRest = async (): Promise<void> => {
        for (let next = rest.shift(); next; next = rest.shift()) {
          const [at, page] = next;
          const known = nativeParts.get(page.id) ?? readNative(native, page);
          nativeParts.set(page.id, known);
          reports[offset + at] = await check(known, lab, page, width).catch((error: unknown) => ({
            page: page.id,
            width,
            native: 0,
            allowed: 0,
            losses: [],
            disproved: [],
            bareTitles: [],
            error: error instanceof Error ? error.message : String(error),
          }));
        }
      };
      await Promise.all(Array.from({ length: PAGES_AT_ONCE }, checkRest));
      await lab.close();
    }
  } finally {
    await Promise.all(open.map((lab) => lab.close()));
  }
  return {
    ok: reports.every((report) => report.losses.length === 0 && report.bareTitles.length === 0 && !report.error),
    theme: options.theme,
    // An entry that no page needed: remove it after a run over every page.
    idle: allowlist.filter((entry) => !used.has(entry)).map((entry) => entry.native),
    seconds: Math.round((Date.now() - started) / 1000),
    reports,
  };
}
