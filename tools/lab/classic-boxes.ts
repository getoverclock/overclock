/** One drawn Codeforces element, measured with Overclock's own elements in place. */
export interface NativeBox {
  /** Position among the Codeforces elements of the page, so it is the same with and without Overclock. */
  readonly path: string;
  /** Tag with id and first classes, for the report. */
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** Line positions the element is drawn on: more than one for wrapped inline text. */
  readonly lines: number;
  readonly text: string;
  readonly decoration: string;
  /** Inside a countdown or another part that changes between two loads. */
  readonly ticking: boolean;
  /** Holds a visible Overclock element that takes up space, so a plain container around it may be taller. */
  readonly hostsOwn: boolean;
}

export interface BoxChange {
  readonly name: string;
  readonly what: 'missing' | 'added' | 'width' | 'height' | 'lines' | 'text' | 'decoration';
  /** Elements with the same name and the same kind of change. */
  readonly count: number;
  readonly native: string;
  readonly classic: string;
}

/**
 * Containers that may grow taller when Overclock puts a block between the blocks they hold. Every other element
 * (rows, cells, headings, paragraphs, list items, links, inline text) keeps its height.
 */
const GROWING_CONTAINERS: ReadonlySet<string> = new Set([
  'body',
  'div',
  'form',
  'section',
  'aside',
  'main',
  'article',
  'center',
]);

/** Chromium lays out in steps of 1/64 px; a difference under two steps comes from rounding. */
const LAYOUT_STEP = 1 / 32;

/**
 * Runs in the page: every drawn Codeforces element with its box. Expects Overclock's elements to carry
 * `data-lab-own`. Has no inner function with a name, because tsx would add a helper that the page does not have.
 */
export function collectNativeBoxes(): NativeBox[] {
  const hosts = new Set<Element>();
  for (const own of document.querySelectorAll('[data-lab-own]')) {
    const position = getComputedStyle(own).position;
    if (position === 'absolute' || position === 'fixed' || own.getClientRects().length === 0) continue;
    for (let at = own.parentElement; at && !hosts.has(at); at = at.parentElement) hosts.add(at);
  }
  const paths = new Map<Element, string>([[document.body, 'body']]);
  const boxes: NativeBox[] = [];
  // Chrome gives a plain inline element no box of its own until something needs one, and reports the rectangles and
  // the height of its children meanwhile. A page keeps the box once it had it, so two equal pages can differ. An
  // outline for one layout gives every inline element its box, and the old style comes back.
  const inline = [...document.body.querySelectorAll<HTMLElement>('*')].filter(
    (element) => getComputedStyle(element).display === 'inline',
  );
  const styles = inline.map((element) => element.getAttribute('style'));
  for (const element of inline) element.style.setProperty('outline', '1px solid transparent', 'important');
  document.body.getBoundingClientRect();
  for (const [index, element] of inline.entries()) {
    const style = styles[index];
    if (typeof style === 'string') element.setAttribute('style', style);
    else element.removeAttribute('style');
  }
  for (const [element, path] of paths) {
    let index = 0;
    for (const child of element.children) {
      if (child.parentElement?.hasAttribute('data-lab-stand-in')) continue;
      if (child.hasAttribute('data-lab-own') || child.matches('script, style, link, template, noscript')) continue;
      paths.set(child, `${path}/${child.getAttribute('data-lab-stand-in') ?? child.localName}${String(index++)}`);
    }
    const rects = element.getClientRects();
    if (rects.length === 0) continue;
    const box = element.getBoundingClientRect();
    // One line can hold several rectangles with different tops, so a rectangle starts a line only below the last one.
    let lines = 0;
    let lineBottom = -Infinity;
    for (const rect of [...rects].sort((a, b) => a.top - b.top)) {
      if ((rect.top + rect.bottom) / 2 >= lineBottom) lines += 1;
      lineBottom = Math.max(lineBottom, rect.bottom);
    }
    boxes.push({
      path,
      name:
        element.getAttribute('data-lab-stand-in') ??
        `${element.localName}${element.id ? `#${element.id}` : ''}${[...element.classList]
          .filter((name) => !name.startsWith('oc-'))
          .slice(0, 2)
          .map((name) => `.${name}`)
          .join('')}`,
      width: box.width,
      height: box.height,
      lines,
      text: [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.nodeValue ?? '')
        .join(' ')
        .replaceAll(/\s+/g, ' ')
        .trim(),
      decoration: getComputedStyle(element).textDecorationLine,
      ticking: element.closest('.countdown, li.backLava, [data-lab-mask]') !== null,
      hostsOwn: hosts.has(element),
    });
  }
  return boxes;
}

/**
 * Overclock elements that take the place of a native one in Classic by a decision, by the selector of the native
 * element. The gate compares their boxes with the box of the native element and leaves their looks out.
 */
export const CLASSIC_STAND_INS: Readonly<Record<string, { own: string; reason: string }>> = {
  'select[name=programTypeId]': {
    own: '.oc-lang-picker--native-box',
    reason: 'D17d: the language select of the submit and custom test forms gets the Overclock picker',
  },
};

/** The differences that Overclock's elements make to Codeforces elements, grouped by element name and kind. */
export function compareNativeBoxes(native: readonly NativeBox[], classic: readonly NativeBox[]): BoxChange[] {
  const groups = new Map<string, BoxChange>();
  const report = (name: string, what: BoxChange['what'], before: string, after: string): void => {
    const key = `${what} ${name}`;
    const known = groups.get(key);
    groups.set(
      key,
      known ? { ...known, count: known.count + 1 } : { name, what, count: 1, native: before, classic: after },
    );
  };
  const px = (value: number): string => `${String(Math.round(value * 100) / 100)}px`;
  const after = new Map(classic.map((box) => [box.path, box]));
  const before = new Set(native.map((box) => box.path));
  for (const box of classic) if (!before.has(box.path)) report(box.name, 'added', '', box.path);
  for (const a of native) {
    const b = after.get(a.path);
    if (!b) {
      report(a.name, 'missing', a.path, '');
      continue;
    }
    if (a.ticking) continue;
    const mayGrow = b.hostsOwn && GROWING_CONTAINERS.has(a.name.split(/[#.]/, 1)[0] ?? '');
    if (Math.abs(a.width - b.width) >= LAYOUT_STEP) report(a.name, 'width', px(a.width), px(b.width));
    if (!mayGrow && Math.abs(a.height - b.height) >= LAYOUT_STEP) report(a.name, 'height', px(a.height), px(b.height));
    if (a.lines !== b.lines) report(a.name, 'lines', String(a.lines), String(b.lines));
    if (a.text !== b.text) report(a.name, 'text', a.text.slice(0, 80), b.text.slice(0, 80));
    if (a.decoration !== b.decoration) report(a.name, 'decoration', a.decoration, b.decoration);
  }
  return [...groups.values()].sort((x, y) => y.count - x.count);
}
