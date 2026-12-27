import type { Page } from 'playwright';

/** A view of Overclock's own that a person opens over a Codeforces page, and how the Classic gate opens and closes it. */
export interface OwnView {
  readonly name: string;
  /** Page of the lab on which the gate looks at it. */
  readonly page: string;
  readonly selector: string;
  /**
   * True: the view replaces the page and hides it, so only what shows around the view is compared while it is open.
   * False: the page stays drawn behind it, and all of it is compared.
   */
  readonly replacesPage: boolean;
  /** Null when the address of the page opens it. */
  readonly open: ((page: Page) => Promise<void>) | null;
}

const openPalette = async (page: Page): Promise<void> => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.locator('dialog.oc-palette[open]').waitFor({ timeout: 15_000 });
};

const runCommand =
  (title: string) =>
  async (page: Page): Promise<void> => {
    await openPalette(page);
    await page.keyboard.type(title);
    await page.locator('dialog.oc-palette [role="option"]').filter({ hasText: title }).first().click();
  };

/** Add a row for every new view that covers a page or stops it from scrolling. */
export const OWN_VIEWS: readonly OwnView[] = [
  { name: 'My practice', page: 'practice', selector: 'main.oc-practice', replacesPage: true, open: null },
  {
    name: 'command palette',
    page: 'problemset',
    selector: 'dialog.oc-palette[open]',
    replacesPage: false,
    open: openPalette,
  },
  {
    name: 'Customize panel',
    page: 'problemset',
    selector: '.oc-settings-panel[open]',
    replacesPage: false,
    open: runCommand('Customize Overclock'),
  },
  {
    name: 'Notes',
    page: 'problemset',
    selector: 'dialog.oc-sheet[open]:has(.oc-notes)',
    replacesPage: false,
    open: runCommand('Notes'),
  },
];

/** What a capture cannot show of a page: whether it scrolls and answers. */
export interface PageState {
  readonly overflow: string;
  readonly inert: number;
  readonly scroll: string;
  /** The room for the scrollbar, its width and its color: captures leave scrollbars out. */
  readonly scrollbar: string;
}

/** Runs in the page. Expects Overclock's elements to carry `data-lab-own`, except on a page without them. */
export function readPageState(): PageState {
  const [root, body] = [getComputedStyle(document.documentElement), getComputedStyle(document.body)];
  return {
    overflow: `${root.overflowX} ${root.overflowY}, body ${body.overflowX} ${body.overflowY}`,
    inert: document.querySelectorAll('[inert]:not([data-lab-own], [data-lab-own] *)').length,
    scroll: `${String(Math.round(scrollX))},${String(Math.round(scrollY))}`,
    scrollbar: `${root.scrollbarGutter} ${root.scrollbarWidth} ${root.scrollbarColor}`,
  };
}

/** Lists what differs, for the report. */
export function pageStateFaults(native: PageState, classic: PageState): string[] {
  return (['overflow', 'inert', 'scroll', 'scrollbar'] as const)
    .filter((key) => native[key] !== classic[key])
    .map((key) => `${key} is ${String(classic[key])} instead of ${String(native[key])}`);
}

/**
 * Script for a page on which Overclock is paused, to run before the scripts of the page. It keeps every sign of
 * Overclock from the first moment on, so one that shows for a frame and goes away is found too. It is text because tsx
 * wraps named functions in a helper that the page does not have.
 */
export const WATCH_TRACES = `{
  const traces = (globalThis.ocLabTraces = new Set());
  const look = (node) => {
    if (node.nodeType !== 1) return;
    const name = node.tagName.toLowerCase();
    for (const { name: attribute } of node.attributes)
      if (attribute.startsWith('data-oc-')) traces.add('<' + name + '> has ' + attribute);
    for (const mark of [node.id, ...node.classList])
      if (mark === 'oc' || mark.startsWith('oc-')) traces.add('<' + name + '> is ' + mark);
  };
  const lookAll = (node) => {
    look(node);
    for (const child of node.querySelectorAll?.('*') ?? []) look(child);
  };
  lookAll(document);
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') look(record.target);
      else for (const node of record.addedNodes) lookAll(node);
    }
  }).observe(document, { subtree: true, childList: true, attributes: true });
}`;

/** Runs in the page: the signs of Overclock seen since it opened. */
export function readTraces(): string[] {
  return [...(globalThis as unknown as { ocLabTraces: ReadonlySet<string> }).ocLabTraces];
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Paints `boxes` in one color on both captures' pixels, so they are left out. Returns how many pixels stay compared. */
export function maskBoxes(
  images: readonly { readonly data: Buffer; readonly width: number; readonly height: number }[],
  boxes: readonly Box[],
): number {
  const [first] = images;
  if (!first) return 0;
  const masked = new Uint8Array(first.width * first.height);
  for (const box of boxes) {
    const right = Math.min(first.width, Math.floor(box.x + box.width));
    const bottom = Math.min(first.height, Math.floor(box.y + box.height));
    for (let y = Math.max(0, Math.ceil(box.y)); y < bottom; y++)
      masked.fill(
        1,
        y * first.width + Math.max(0, Math.ceil(box.x)),
        Math.max(y * first.width, y * first.width + right),
      );
  }
  let compared = 0;
  for (let at = 0; at < masked.length; at++) {
    if (!masked[at]) compared++;
    else for (const { data } of images) data.fill(0, at * 4, at * 4 + 4);
  }
  return compared;
}

export interface ViewRow {
  readonly name: string;
  /** Pixels of the window compared while the view was open: 0 when it covers all of it. */
  readonly comparedOpen: number;
  readonly changedOpen: number;
  /** Changed pixels of the window after the view closed; null when the gate's own full-page capture tells. */
  readonly changedClosed: number | null;
  readonly faults: readonly string[];
}
