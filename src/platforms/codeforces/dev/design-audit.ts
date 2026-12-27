/**
 * Development builds only: measures the page against the active design system (the resolved --oc-* tokens on the
 * root) and lists what breaks it, grouped by a short selector signature. Browser automation runs it through the dev
 * bridge on each page and theme (`pnpm lab audit`). The rules and their limits are in docs/lab.md.
 */
import {
  alignmentOf,
  blend,
  charactersPerRenderedLine,
  charsPerLine,
  contrastRatio,
  crowdedCellGap,
  type DesignScales,
  type ElementLabel,
  type FindingSample,
  firstFamily,
  fontSizeOfShorthand,
  formTextContrastFailures,
  type GroupedFinding,
  groupFindings,
  headHeightOffset,
  hitAreaTooSmall,
  isAllowedRadius,
  isButtonClass,
  isTitleRow,
  itemsOffTextLine,
  MAX_LINE_CHARACTERS,
  onScale,
  parseColor,
  type RawFinding,
  requiredContrast,
  type Rgba,
  rowsOffMedianHeight,
  signatureOf,
  thinTextRule,
  unevenPadding,
} from './design-audit-rules';

export interface AuditReport {
  url: string;
  theme: string;
  /** The `data-oc-ds` of the page, or `classic` when Overclock does not draw it. */
  system: string;
  scales: DesignScales;
  counts: Record<string, number>;
  findings: GroupedFinding[];
}

// Math, editors, charts and media draw their own pixels; Carrot is a separate extension some users run.
const SKIPPED_SUBTREES =
  '.MathJax, .MathJax_Preview, .MathJax_Display, mjx-container, svg, canvas, video, iframe, img, .ace_editor, #placeholder, .highcharts-container, [class*="carrot-"], .oc-audit-mark, script, style, noscript';

// Maths sets its own sizes and weights, also in the note editor's preview.
const MATHS = 'math, .katex, .cm-md-math, [class*="MathJax"], [class*="mjx-"]';

const FORM_TEXT_SELECTOR =
  'textarea, select, input:not([type="hidden"], [type="checkbox"], [type="radio"], [type="file"], [type="image"], [type="range"], [type="color"])';

const CONTROL_SELECTOR = [
  'button',
  'input:not([type="hidden"], [type="checkbox"], [type="radio"], [type="file"], [type="image"], [type="range"], [type="color"])',
  'select:not([multiple])',
  '[role="button"]',
  '[role="tab"]',
  '.oc-btn',
  '.oc-chip',
  '.oc-tab',
].join(', ');

const BOX_EXCEPTIONS = 'table, thead, tbody, tfoot, tr, td, th, input, select, textarea, button, .ttypography *';

// Joined groups draw their options edge to edge on purpose.
const SEGMENTED = '[role="tablist"], [role="radiogroup"], [class*="oc-seg"], [class*="switch"], .oc-tabs';

const FALLBACK_TOKENS = [
  ...['xs', 'sm', 'md', 'lg', 'xl', 'full'].map((s) => `--oc-radius-${s}`),
  ...['xs', 'sm', 'md', 'lg', 'xl'].map((s) => `--oc-size-${s}`),
  ...['caption', 'small', 'ui', 'body', 'read', 'title-s', 'title', 'display', 'mono', 'mono-small'].map(
    (s) => `--oc-text-${s}`,
  ),
  ...['0', '1', '2', '3', '4', '5', '6', '8', '10'].map((s) => `--oc-space-${s}`),
  '--oc-border',
  '--oc-font-sans',
  '--oc-font-mono',
];

function unique(values: Iterable<number>): number[] {
  return [...new Set(values)].sort((a, b) => a - b);
}

/** Reads every --oc-* scale the active design system resolves to on the root. */
function readScales(): DesignScales {
  const root = getComputedStyle(document.documentElement);
  const names = new Set(FALLBACK_TOKENS);
  for (let i = 0; i < root.length; i++) if (root.item(i).startsWith('--oc-')) names.add(root.item(i));
  const px = (name: string): number | null => {
    const match = /^(-?[\d.]+)px$/.exec(root.getPropertyValue(name).trim());
    return match ? Number(match[1]) : null;
  };
  const collect = (test: (name: string) => boolean, read: (name: string) => number | null = px): number[] =>
    unique(
      [...names].filter(test).flatMap((name) => {
        const value = read(name);
        return value === null || value < 0 ? [] : [value];
      }),
    );
  return {
    radii: collect((n) => n.startsWith('--oc-radius-')).filter((r) => r < 100),
    borders: unique([0, ...collect((n) => n === '--oc-border')]),
    controlHeights: collect((n) => /^--oc-size-(xs|sm|md|lg|xl)$/.test(n)),
    typeSizes: collect(
      (n) => n.startsWith('--oc-text-'),
      (n) => fontSizeOfShorthand(root.getPropertyValue(n)),
    ),
    spaces: collect((n) => n.startsWith('--oc-space-')),
    families: ['--oc-font-sans', '--oc-font-mono'].map((n) => firstFamily(root.getPropertyValue(n))).filter(Boolean),
  };
}

const styles = new Map<Element, CSSStyleDeclaration>();
function styleOf(el: Element): CSSStyleDeclaration {
  let style = styles.get(el);
  if (!style) {
    style = getComputedStyle(el);
    styles.set(el, style);
  }
  return style;
}

function isVisible(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return false;
  return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
}

function labelOf(el: Element): ElementLabel {
  return { tag: el.tagName.toLowerCase(), id: el.id, classes: [...el.classList] };
}

function signature(el: Element): string {
  const chain: ElementLabel[] = [];
  for (let node: Element | null = el; node && node !== document.body && chain.length < 8; node = node.parentElement) {
    chain.push(labelOf(node));
  }
  return signatureOf(chain);
}

function sampleOf(el: Element, rect = el.getBoundingClientRect()): FindingSample {
  const text = (el instanceof HTMLInputElement ? el.value : el.textContent).replace(/\s+/g, ' ').trim();
  return {
    x: Math.round(rect.x + scrollX),
    y: Math.round(rect.y + scrollY),
    w: Math.round(rect.width),
    h: Math.round(rect.height),
    text: text.slice(0, 60),
  };
}

function ownTextNodes(el: Element): Text[] {
  return [...el.childNodes].filter((n): n is Text => n.nodeType === Node.TEXT_NODE && !!n.nodeValue?.trim());
}

function rectsOf(node: Node): DOMRect[] {
  const range = document.createRange();
  range.selectNodeContents(node);
  return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
}

/** One box per drawn character of the text inside an element, outside the subtrees the audit skips. */
function characterBoxes(el: Element): DOMRect[] {
  const boxes: DOMRect[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest(SKIPPED_SUBTREES)) continue;
    const length = node.nodeValue?.length ?? 0;
    for (let i = 0; i < length; i++) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const box = range.getClientRects()[0];
      if (box && box.width > 0) boxes.push(box);
    }
  }
  return boxes;
}

/** The visible text nodes inside an element, outside the subtrees the audit skips. */
function visibleTextNodes(el: Element): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!node.nodeValue?.trim() || !parent || parent.closest(SKIPPED_SUBTREES) || !isVisible(parent)) continue;
    nodes.push(node as Text);
  }
  return nodes;
}

function textLineCount(el: Element): number {
  return charactersPerRenderedLine(visibleTextNodes(el).flatMap(rectsOf)).length;
}

function union(rects: readonly DOMRect[]): DOMRect | null {
  if (!rects.length) return null;
  const left = Math.min(...rects.map((r) => r.left));
  const top = Math.min(...rects.map((r) => r.top));
  return new DOMRect(
    left,
    top,
    Math.max(...rects.map((r) => r.right)) - left,
    Math.max(...rects.map((r) => r.bottom)) - top,
  );
}

function visibleBorder(style: CSSStyleDeclaration, side: 'Top' | 'Right' | 'Bottom' | 'Left'): number {
  const width = parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) || 0;
  const kind = style.getPropertyValue(`border-${side.toLowerCase()}-style`);
  const color = parseColor(style.getPropertyValue(`border-${side.toLowerCase()}-color`));
  return width > 0 && kind !== 'none' && kind !== 'hidden' && (color?.[3] ?? 0) > 0 ? width : 0;
}

function hasFill(style: CSSStyleDeclaration): boolean {
  return (parseColor(style.backgroundColor)?.[3] ?? 0) > 0 || style.backgroundImage !== 'none';
}

function cornerRadius(value: string, rect: DOMRect): number {
  const first = value.split(' ')[0] ?? '0';
  const number = parseFloat(first) || 0;
  return first.endsWith('%') ? (number / 100) * Math.min(rect.width, rect.height) : number;
}

/** The opaque color behind an element: every translucent background stacked up to the first opaque one. */
const backdrops = new Map<Element, Rgba | null>();
function backdropOf(el: Element | null): Rgba | null {
  if (!el) return [255, 255, 255, 1];
  const cached = backdrops.get(el);
  if (cached !== undefined) return cached;
  const style = styleOf(el);
  let result: Rgba | null;
  if (style.backgroundImage !== 'none' && !style.backgroundImage.startsWith('linear-gradient')) result = null;
  else {
    const color = parseColor(style.backgroundColor);
    if (color && color[3] >= 1) result = color;
    else {
      const below = backdropOf(el.parentElement);
      result = below && color && color[3] > 0 ? blend(color, below) : below;
    }
  }
  backdrops.set(el, result);
  return result;
}

// Chrome reports colors from color-mix() and relative colors as oklab() or lab(), which parseColor does not read.
let colorCanvas: CanvasRenderingContext2D | null = null;
function resolveColor(value: string): Rgba | null {
  const parsed = parseColor(value);
  if (parsed || value === 'transparent') return parsed;
  colorCanvas ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
    willReadFrequently: true,
  });
  if (!colorCanvas) return null;
  colorCanvas.clearRect(0, 0, 1, 1);
  colorCanvas.fillStyle = value;
  colorCanvas.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = colorCanvas.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
}

/** A box a person sees: a border on all four sides, or a fill that differs from what is behind it. */
function isDrawnBox(el: Element): boolean {
  const style = styleOf(el);
  if ((['Top', 'Right', 'Bottom', 'Left'] as const).every((side) => visibleBorder(style, side) > 0)) return true;
  const fill = resolveColor(style.backgroundColor);
  if (!fill || fill[3] <= 0) return false;
  const behind = backdropOf(el.parentElement);
  if (!behind) return true;
  const drawn = blend(fill, behind);
  return [0, 1, 2].some((channel) => Math.abs((drawn[channel] ?? 0) - (behind[channel] ?? 0)) >= 2);
}

function opacityOf(el: Element): number {
  let opacity = 1;
  for (let node: Element | null = el; node; node = node.parentElement) opacity *= Number(styleOf(node).opacity) || 0;
  return opacity;
}

function majority<T>(values: readonly T[]): T | undefined {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= Math.max(2, values.length * 0.6) ? top[0] : undefined;
}

/**
 * Where a cell's text sits inside its padding box: left, right or center. Measured from the text itself, because
 * flex cells and inner wrappers place content without `text-align`. Null when the text fills the cell.
 */
function placementOf(cell: Element): 'left' | 'right' | 'center' | null {
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  const rects: DOMRect[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue?.trim()) continue;
    // Text inside a drawn box (a button) is placed by that box, not by its glyphs inside the box's padding.
    let box: Element | null = null;
    for (let el = node.parentElement; el && el !== cell; el = el.parentElement) {
      const style = styleOf(el);
      const filled = !['transparent', 'rgba(0, 0, 0, 0)'].includes(style.backgroundColor);
      if (filled || style.boxShadow !== 'none' || visibleBorder(style, 'Left') > 0) box = el;
    }
    if (box) rects.push(box.getBoundingClientRect());
    else rects.push(...rectsOf(node));
  }
  const text = union(rects);
  if (!text) return null;
  const style = styleOf(cell);
  const rect = cell.getBoundingClientRect();
  const left = text.left - rect.left - parseFloat(style.paddingLeft) - parseFloat(style.borderLeftWidth);
  const right = rect.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth) - text.right;
  if (left < 2 && right < 2) return null;
  if (Math.abs(left - right) <= 2) return alignmentOf('center');
  return left < right ? 'left' : 'right';
}

export function runDesignAudit(): AuditReport {
  styles.clear();
  backdrops.clear();
  const html = document.documentElement;
  const system = html.dataset.ocDs ?? 'classic';
  const scales = readScales();
  const raw: RawFinding[] = [];
  // Classic is Codeforces' own look, so there only Overclock's own roots are held to the system.
  const inScope = (el: Element): boolean => system !== 'classic' || !!el.closest('.oc');
  const add = (rule: string, el: Element, value: string, rect?: DOMRect): void => {
    raw.push({ rule, signature: signature(el), value, sample: sampleOf(el, rect) });
  };

  const elements = [...document.body.querySelectorAll('*')].filter(
    (el) => inScope(el) && !el.closest(SKIPPED_SUBTREES) && isVisible(el),
  );
  // Text drawn at size 0 or in a transparent color is hidden on purpose (a pseudo element shows instead).
  const textElements = elements.filter(
    (el) =>
      ownTextNodes(el).length > 0 &&
      parseFloat(styleOf(el).fontSize) >= 1 &&
      (parseColor(styleOf(el).color)?.[3] ?? 1) > 0,
  );

  // 1. Token conformity: radii and borders of drawn boxes, size and family of text.
  for (const el of elements) {
    const style = styleOf(el);
    const rect = el.getBoundingClientRect();
    const sides = (['Top', 'Right', 'Bottom', 'Left'] as const).map((side) => visibleBorder(style, side));
    if (!sides.some(Boolean) && !hasFill(style)) continue;
    const off = new Set<string>();
    for (const corner of [
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius,
    ]) {
      const radius = cornerRadius(corner, rect);
      if (!isAllowedRadius(radius, rect.width, rect.height, scales.radii)) off.add(`${+radius.toFixed(2)}px`);
    }
    if (off.size) add('radius-off-scale', el, [...off].join(' '));
    const badBorders = unique(sides.filter((w) => w > 0 && !onScale(w, scales.borders, 0.2)));
    if (badBorders.length) add('border-off-scale', el, badBorders.map((w) => `${w}px`).join(' '));
  }
  for (const el of textElements) {
    // sub and sup shrink on purpose; an author's own font inside a post or statement is content.
    if (el.closest('sub, sup, font, .ttypography [style*="font"]')) continue;
    const style = styleOf(el);
    const size = parseFloat(style.fontSize);
    if (!onScale(size, scales.typeSizes, 0.25)) add('type-off-scale', el, `${+size.toFixed(2)}px`);
    const family = firstFamily(style.fontFamily);
    if (scales.families.length && !scales.families.includes(family)) add('family-off-token', el, family);
    if (el.closest(MATHS)) continue;
    const weight = Number(style.fontWeight) || 400;
    const thin = thinTextRule(size, weight, family === scales.families[1]);
    if (thin) add(thin, el, `${weight} ${+size.toFixed(2)}px`);
  }

  // 2. Controls: centred text, equal padding, and rows of equal heights with gaps on the spacing scale.
  const controlSet = new Set(elements.filter((el) => el.matches(CONTROL_SELECTOR)));
  const controls = [...controlSet].filter((el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (controlSet.has(p)) return false;
    return true;
  });
  for (const el of controls) {
    const style = styleOf(el);
    const rect = el.getBoundingClientRect();
    // A button that is a whole list row follows the row scale: 32 in a menu, 36 in a list.
    const isRow = [...el.classList].some((name) => /(row|item|option)$/.test(name));
    const heights = isRow ? [...scales.controlHeights, 36] : scales.controlHeights;
    // Over 48 px it is not a control of a row but a surface that takes clicks, such as a column of a chart.
    if (rect.height > 48) continue;
    if (heights.length && !onScale(rect.height, heights) && !el.closest('.ttypography, p') && textLineCount(el) <= 1) {
      add('control-height-off-scale', el, `${+rect.height.toFixed(1)}px`, rect);
    }
    if (el.matches('input, select, textarea')) {
      const top = parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth);
      const bottom = parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth);
      if (Math.abs(top - bottom) > 1) add('control-padding-unequal', el, `${top}px top, ${bottom}px bottom`);
      continue;
    }
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const rects: DOMRect[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeValue?.trim() && node.parentElement && isVisible(node.parentElement)) rects.push(...rectsOf(node));
    }
    const text = union(rects);
    const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.3;
    if (!text || text.height > lineHeight * 1.6) continue;
    const innerTop = rect.top + parseFloat(style.borderTopWidth);
    const innerBottom = rect.bottom - parseFloat(style.borderBottomWidth);
    const delta = (text.top + text.bottom) / 2 - (innerTop + innerBottom) / 2;
    if (Math.abs(delta) > 1) add('control-text-off-center', el, `${delta > 0 ? '+' : ''}${delta.toFixed(1)}px`);
  }
  // Click targets: icon only buttons and links, and every Overclock button.
  for (const el of elements) {
    const iconOnly = el.matches('button, [role="button"], a[href]') && !el.textContent.trim();
    if (!iconOnly && ![...el.classList].some(isButtonClass)) continue;
    // A formula or picture linked inside a statement or post is the author's content.
    if (el.closest('.ttypography')) continue;
    // An inline link is as high as its line, while the picture it holds may be taller and is clickable too.
    const { width, height } =
      union([el, ...[...el.children].filter(isVisible)].map((node) => node.getBoundingClientRect())) ?? new DOMRect();
    if (hitAreaTooSmall(width, height)) add('hit-area-small', el, `${+width.toFixed(1)}x${+height.toFixed(1)}px`);
  }

  // Drawn boxes: equal padding left and right, and top and bottom unless a title row opens the box.
  for (const el of elements) {
    if (el.matches(BOX_EXCEPTIONS) || controlSet.has(el)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 40 || !isDrawnBox(el)) continue;
    const style = styleOf(el);
    const first = [...el.children].find(isVisible);
    const uneven = unevenPadding(
      {
        top: parseFloat(style.paddingTop),
        right: parseFloat(style.paddingRight),
        bottom: parseFloat(style.paddingBottom),
        left: parseFloat(style.paddingLeft),
      },
      !!first && isTitleRow(labelOf(first)),
    );
    if (uneven) add('box-padding-uneven', el, uneven);
  }

  // A row: controls under the nearest ancestor (up to 4 levels) that holds two or more of them, that overlap vertically.
  const holders = new Map<Element, number>();
  const ancestorsOf = (el: Element): Element[] => {
    const list: Element[] = [];
    for (let p = el.parentElement; p && list.length < 4; p = p.parentElement) list.push(p);
    return list;
  };
  const rowControls = controls.filter((el) => el.getBoundingClientRect().height <= 48 && !el.matches('textarea'));
  for (const el of rowControls) for (const p of ancestorsOf(el)) holders.set(p, (holders.get(p) ?? 0) + 1);
  const groups = new Map<Element, Element[]>();
  for (const el of rowControls) {
    const holder = ancestorsOf(el).find((p) => (holders.get(p) ?? 0) >= 2);
    if (holder) groups.set(holder, [...(groups.get(holder) ?? []), el]);
  }
  for (const group of groups.values()) {
    const rows: { el: Element; r: DOMRect }[][] = [];
    for (const item of group.map((el) => ({ el, r: el.getBoundingClientRect() }))) {
      const row = rows.find((candidate) =>
        candidate.some(({ r }) => {
          const overlap = Math.min(r.bottom, item.r.bottom) - Math.max(r.top, item.r.top);
          return overlap >= Math.min(r.height, item.r.height) / 2;
        }),
      );
      if (row) row.push(item);
      else rows.push([item]);
    }
    for (const row of rows) {
      if (row.length < 2) continue;
      row.sort((x, y) => x.r.left - y.r.left);
      const heights = row.map(({ r }) => Math.round(r.height * 2) / 2);
      const equal = Math.max(...heights) - Math.min(...heights) <= 0.5;
      const offToken = row.find(({ r }) => !onScale(r.height, scales.controlHeights));
      if (!equal && offToken) add('row-heights-mixed', offToken.el, unique(heights).join('/') + 'px', offToken.r);
      for (let i = 1; i < row.length; i++) {
        const prev = row[i - 1];
        const cur = row[i];
        if (!prev || !cur) continue;
        const gap = cur.r.left - prev.r.right;
        const joined = !!cur.el.closest(SEGMENTED) && gap >= -1.5 && gap <= 2.5;
        if (joined || gap > 48) continue;
        // A label between two controls ("from 800 to 1600") is part of the gap, not spacing.
        const between = document.createRange();
        between.setStartAfter(prev.el);
        between.setEndBefore(cur.el);
        if (!between.collapsed && between.toString().trim()) continue;
        if (gap < -0.5) add('controls-overlap', cur.el, `${gap.toFixed(1)}px`, cur.r);
        else if (gap <= 0.5) add('controls-touching', cur.el, `${gap.toFixed(1)}px`, cur.r);
        else if (!onScale(gap, scales.spaces)) add('gap-off-scale', cur.el, `${+gap.toFixed(1)}px`, cur.r);
      }
    }
  }

  // A line of facts: the flex items of one row keep their text on one centre line, compared within one font size.
  for (const box of elements) {
    const style = styleOf(box);
    if (!style.display.endsWith('flex') || !style.flexDirection.startsWith('row')) continue;
    const items: { el: Element; r: DOMRect; middle: number; size: number }[] = [];
    const collect = (parent: Element): void => {
      for (const kid of parent.children) {
        const kidStyle = styleOf(kid);
        if (kidStyle.display === 'contents') {
          collect(kid);
          continue;
        }
        if (/absolute|fixed/.test(kidStyle.position) || kid.closest(SKIPPED_SUBTREES) || !isVisible(kid)) continue;
        const rects: DOMRect[] = [];
        const walker = document.createTreeWalker(kid, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node.nodeValue?.trim() && node.parentElement && isVisible(node.parentElement))
            rects.push(...rectsOf(node));
        }
        const text = union(rects);
        const size = parseFloat(kidStyle.fontSize);
        const lineHeight = parseFloat(kidStyle.lineHeight) || size * 1.3;
        if (!text || text.height > lineHeight * 1.6) continue;
        items.push({ el: kid, r: kid.getBoundingClientRect(), middle: (text.top + text.bottom) / 2, size });
      }
    };
    collect(box);
    if (items.length < 3) continue;
    const rows: (typeof items)[] = [];
    for (const item of items) {
      const row = rows.find((candidate) =>
        candidate.some(({ r }) => Math.min(r.bottom, item.r.bottom) - Math.max(r.top, item.r.top) >= 1),
      );
      if (row) row.push(item);
      else rows.push([item]);
    }
    for (const row of rows) {
      if (row.length < 3) continue;
      for (const { index, offset } of itemsOffTextLine(row)) {
        const item = row[index];
        if (item) add('row-text-off-line', item.el, `${offset > 0 ? '+' : ''}${offset.toFixed(1)}px`, item.r);
      }
    }
  }

  // 3. Text fit: clipped without an ellipsis, ellipsis cutting a list, text out of its box, line length of prose.
  for (const el of textElements) {
    const style = styleOf(el);
    if (style.display.startsWith('inline') && style.display !== 'inline-block') continue;
    const hiddenX = style.overflowX === 'hidden' || style.overflowX === 'clip';
    const hiddenY = style.overflowY === 'hidden' || style.overflowY === 'clip';
    const cutX = el.scrollWidth > el.clientWidth + 1;
    if (hiddenX && cutX && style.textOverflow !== 'ellipsis')
      add('text-clipped', el, `${el.scrollWidth - el.clientWidth}px`);
    else if (hiddenX && cutX && el.childElementCount >= 2) {
      add('ellipsis-cuts-list', el, `${el.scrollWidth - el.clientWidth}px hidden`);
    }
    if (
      hiddenY &&
      el.scrollHeight > el.clientHeight + 2 &&
      style.webkitLineClamp === 'none' &&
      style.overflowY !== 'auto'
    ) {
      add('text-clipped-vertical', el, `${el.scrollHeight - el.clientHeight}px`);
    }
    if (!hiddenX && style.overflowX === 'visible') {
      const rect = el.getBoundingClientRect();
      const text = union(ownTextNodes(el).flatMap(rectsOf));
      const spill = text ? Math.max(text.right - rect.right, rect.left - text.left) : 0;
      if (spill > 1) add('text-overflows-box', el, `${spill.toFixed(1)}px`);
    }
  }
  for (const el of elements) {
    if (!el.matches('p, li, dd, blockquote') || el.closest('table, nav, header, button, pre, .oc-btn')) continue;
    if (el.querySelector('div, p, ul, ol, table, pre, blockquote')) continue;
    const style = styleOf(el);
    if (firstFamily(style.fontFamily) === scales.families[1]) continue;
    let length = 0;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.parentElement?.closest(SKIPPED_SUBTREES)) length += (node.nodeValue ?? '').replace(/\s+/g, ' ').length;
    }
    // Math counts as text even though the audit skips its glyphs: one formula reads like a short word.
    const formulas = [...el.querySelectorAll('.MathJax, mjx-container')];
    length += formulas.length * 3;
    // Only the narrow reading width promises a measure; the comfortable width fills the column like Codeforces.
    if (length > MAX_LINE_CHARACTERS && document.documentElement.dataset.ocReading === 'narrow') {
      const boxes = [
        ...characterBoxes(el),
        ...formulas.flatMap((formula) => Array.from({ length: 3 }, () => formula.getBoundingClientRect())),
      ];
      const longest = Math.max(...charactersPerRenderedLine(boxes));
      if (longest > MAX_LINE_CHARACTERS) add('measure-too-long', el, `${longest} chars on a line`);
    }
    if (length < 160) continue;
    const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4;
    const height = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const cpl = charsPerLine(length, height, lineHeight);
    const lines = Math.round(height / lineHeight);
    if (lines >= 3 && cpl < 20) add('measure-too-narrow', el, `${Math.round(cpl)} chars per line`);
  }

  // 4. Alignment: head cells align like their column, stacked siblings share a left edge.
  for (const table of elements.filter((el): el is HTMLTableElement => el instanceof HTMLTableElement)) {
    if (system !== 'classic' && table.matches('#pageContent table.problems')) continue;
    const rows = [...table.rows].filter((row) => row.closest('table') === table && isVisible(row));
    const headIndex = rows.findIndex((row) => [...row.cells].some((cell) => cell.tagName === 'TH'));
    const head = rows[headIndex];
    if (!head || head.cells.length < 2) continue;
    const columnOf = (row: HTMLTableRowElement): Map<number, HTMLTableCellElement> => {
      const map = new Map<number, HTMLTableCellElement>();
      let column = 0;
      for (const cell of row.cells) {
        if (cell.colSpan === 1) map.set(column, cell);
        column += cell.colSpan;
      }
      return map;
    };
    const body = rows
      .slice(headIndex + 1, headIndex + 21)
      .filter((row) => ![...row.cells].some((cell) => cell.tagName === 'TH'))
      .map(columnOf);
    for (const [column, th] of columnOf(head)) {
      if (!th.textContent.trim() || !isVisible(th)) continue;
      const cells = body.flatMap((map) => {
        const cell = map.get(column);
        const placed = cell && isVisible(cell) ? placementOf(cell) : null;
        return placed ? [placed] : [];
      });
      const usual = majority(cells);
      const own = placementOf(th);
      if (usual && own && usual !== own) add('table-head-misaligned', th, `head ${own}, cells ${usual}`);
    }
  }
  for (const parent of elements) {
    const kids = [...parent.children].filter((kid) => {
      if (!isVisible(kid) || kid.closest(SKIPPED_SUBTREES)) return false;
      const style = styleOf(kid);
      if (style.position === 'absolute' || style.position === 'fixed' || style.float !== 'none') return false;
      return (
        kid.tagName === 'LI' ||
        (kid.getBoundingClientRect().width > 40 &&
          (visibleBorder(style, 'Top') > 0 || visibleBorder(style, 'Left') > 0 || hasFill(style)))
      );
    });
    if (kids.length < 3) continue;
    const boxes = kids.map((kid) => ({ kid, r: kid.getBoundingClientRect() }));
    const stacked = boxes.every((box, i) => i === 0 || box.r.top >= (boxes[i - 1]?.r.bottom ?? 0) - 1);
    if (!stacked) continue;
    const usual = majority(boxes.map(({ r }) => Math.round(r.left)));
    if (usual === undefined) continue;
    for (const { kid, r } of boxes) {
      if (Math.abs(r.left - usual) > 1) add('sibling-left-misaligned', kid, `${(r.left - usual).toFixed(1)}px`);
    }
  }

  // Every block of the aside starts its text on one edge, whatever kind of box holds it.
  const asideBlocks = [...(document.querySelector('html[data-oc-ds] #sidebar')?.children ?? [])]
    .filter(isVisible)
    .flatMap((block) => {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.nodeValue?.trim() || !node.parentElement || !isVisible(node.parentElement)) continue;
        const first = rectsOf(node)[0];
        if (first) return [{ block, left: first.left }];
      }
      return [];
    });
  const asideEdge = majority(asideBlocks.map(({ left }) => Math.round(left)));
  for (const { block, left } of asideBlocks) {
    if (asideEdge !== undefined && Math.abs(left - asideEdge) > 1)
      add('aside-text-misaligned', block, `${(left - asideEdge).toFixed(1)}px`);
  }
  // A row's trailing icon (lock, star, fold chevron) ends on the aside's right edge like the others.
  const asideRight = document.querySelector('html[data-oc-ds] #sidebar')?.getBoundingClientRect().right ?? 0;
  const trailingIcons = [...document.querySelectorAll('html[data-oc-ds] #sidebar :is(svg, i, img)')].flatMap((icon) => {
    const r = icon.getBoundingClientRect();
    return isVisible(icon) && r.width > 0 && r.width <= 24 && asideRight - r.right < 16
      ? [{ icon, right: r.right }]
      : [];
  });
  const iconEdge = majority(trailingIcons.map(({ right }) => Math.round(right)));
  for (const { icon, right } of trailingIcons) {
    if (iconEdge !== undefined && Math.abs(right - iconEdge) > 1)
      add('aside-text-misaligned', icon, `trailing icon ${(right - iconEdge).toFixed(1)}px from the right edge`);
  }

  // 5. Contrast of text against its effective background. Disabled controls and authors' own colors are skipped.
  for (const el of textElements) {
    if (
      el.closest(
        ':disabled, [aria-disabled="true"], .disabled, .pagination .inactive, .ttypography [style*="color"], font[color]',
      )
    )
      continue;
    const style = styleOf(el);
    const fg = parseColor(style.color);
    const bg = backdropOf(el);
    if (!fg || !bg) continue;
    const ratio = contrastRatio([fg[0], fg[1], fg[2], fg[3] * opacityOf(el)], bg);
    const needed = requiredContrast(parseFloat(style.fontSize), Number(style.fontWeight) || 400);
    if (ratio < needed) add('contrast', el, `${ratio.toFixed(2)} < ${needed}`);
  }

  // 6. Form controls: the value the user types and the placeholder, which the text walk above cannot see.
  for (const el of elements) {
    if (!el.matches(FORM_TEXT_SELECTOR) || el.matches(':disabled')) continue;
    const style = styleOf(el);
    const backdrop = backdropOf(el);
    const fill =
      style.webkitTextFillColor && style.webkitTextFillColor !== style.color ? style.webkitTextFillColor : style.color;
    const text = resolveColor(fill) ?? [0, 0, 0, 0];
    if (!backdrop) continue;
    const opacity = opacityOf(el);
    const placeholder = el.hasAttribute('placeholder')
      ? resolveColor(getComputedStyle(el, '::placeholder').color)
      : null;
    const failures = formTextContrastFailures(
      [text[0], text[1], text[2], text[3] * opacity],
      placeholder && [placeholder[0], placeholder[1], placeholder[2], placeholder[3] * opacity],
      backdrop,
    );
    for (const failure of failures) add('form-text-contrast', el, failure);
  }

  // 7. Table cells: text keeps the block padding token from its row's edges, so a cell of two lines is never cramped.
  if (system !== 'classic') {
    const root = getComputedStyle(html);
    const padding = parseFloat(root.getPropertyValue('--oc-table-cell-pad-y'));
    const dense = parseFloat(root.getPropertyValue('--oc-table-cell-pad-y-dense'));
    for (const cell of elements) {
      // A one-row table without a head is layout (a line of footer links); it has no row edge to keep text from.
      const table = cell.closest('table');
      if (cell.tagName !== 'TD' || !(padding > 0) || !table || table.rows.length < 2) continue;
      const own = parseFloat(styleOf(cell).paddingTop);
      const needed = dense > 0 && Math.abs(own - dense) < 0.5 ? dense : padding;
      const glyphs: DOMRect[] = [];
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!node.nodeValue?.trim() || !parent || parent.closest(SKIPPED_SUBTREES)) continue;
        // Lines a clamp or an ellipsis hides still have boxes; keep only the part inside the clipping box.
        let clip: DOMRect | null = null;
        for (let el: Element | null = parent; el && el !== cell; el = el.parentElement) {
          if (styleOf(el).overflowY !== 'visible') clip = el.getBoundingClientRect();
        }
        for (const box of rectsOf(node)) {
          if (!clip || (box.top < clip.bottom - 1 && box.bottom > clip.top + 1)) glyphs.push(box);
        }
      }
      const text = union(glyphs);
      if (!text) continue;
      // A cell laid out as a grid item is as tall as its text; there the row holds the padding.
      const row = styleOf(cell).display === 'table-cell' ? cell : (cell.parentElement ?? cell);
      const rect = row.getBoundingClientRect();
      const gap = crowdedCellGap(rect, text, needed);
      if (gap !== null) add('table-cell-crowded', cell, `${gap.toFixed(1)}px < ${needed}px`, rect);
    }
  }

  // 8. Table rows: one head height, one height for rows of one line, and one text line across the cells of a row.
  const headToken = parseFloat(getComputedStyle(html).getPropertyValue('--oc-table-head-height'));
  for (const table of elements.filter((el): el is HTMLTableElement => el instanceof HTMLTableElement)) {
    // A table inside a statement or a post is the author's content; a form or a single row of links is layout.
    if (table.closest('.ttypography') || table.matches('.table-form') || table.rows.length < 2) continue;
    const rows = [...table.rows].filter(isVisible);
    const cellsOf = (row: HTMLTableRowElement): HTMLTableCellElement[] => [...row.cells].filter(isVisible);
    const isOneLine = (row: HTMLTableRowElement): boolean =>
      cellsOf(row).every((cell) => cell.rowSpan === 1 && !cell.querySelector('table') && textLineCount(cell) <= 1);
    const inPage = !!table.closest('#pageContent');
    const head = rows.find((row) => row.cells.length >= 2 && [...row.cells].every((cell) => cell.tagName === 'TH'));
    if (inPage && head && isOneLine(head)) {
      const height = head.getBoundingClientRect().height;
      if (headHeightOffset(height, headToken) !== null) {
        add('table-head-height-off', head, `${+height.toFixed(1)}px, token ${headToken}px`);
      }
    }
    const body = rows.filter((row) => ![...row.cells].some((cell) => cell.tagName === 'TH'));
    // Problem lists of the page content have problem-row-height-uneven, which also covers names of two lines beside them.
    // Rows drawn as cards side by side (Board) take the height of their own line of cards, not of the list.
    const areCards = !!body[0]?.parentElement && styleOf(body[0].parentElement).display === 'grid';
    if (inPage && body.length >= 4 && !areCards && !table.matches('.problems')) {
      const oneLine = body.filter((row) => row.cells.length >= 2 && isOneLine(row));
      for (const { index, height, usual } of rowsOffMedianHeight(
        oneLine.map((row) => row.getBoundingClientRect().height),
      )) {
        const row = oneLine[index];
        if (row) add('table-row-height-uneven', row, `${+height.toFixed(1)}px, others ${+usual.toFixed(1)}px`);
      }
    }
    for (const row of body) {
      const items = cellsOf(row).flatMap((cell) => {
        const nodes = visibleTextNodes(cell);
        const sizes = new Set(nodes.map((node) => parseFloat(styleOf(node.parentElement ?? cell).fontSize)));
        const [size] = sizes;
        const text = union(nodes.flatMap(rectsOf));
        // A cell that mixes sizes has no single text centre to compare.
        if (!text || size === undefined || sizes.size > 1 || cell.rowSpan > 1 || textLineCount(cell) > 1) return [];
        return [{ cell, middle: (text.top + text.bottom) / 2, size }];
      });
      for (const { index, offset } of itemsOffTextLine(items)) {
        const item = items[index];
        if (item) add('table-row-text-off-line', item.cell, `${offset > 0 ? '+' : ''}${offset.toFixed(1)}px`);
      }
    }
  }

  if (system !== 'classic') {
    for (const table of document.querySelectorAll('#pageContent table.problems')) {
      const holder = table.parentElement;
      if (holder && holder.scrollWidth > holder.clientWidth + 1) {
        add('problem-table-scrolls', holder, `${holder.scrollWidth - holder.clientWidth}px`);
      }
      const slack: number[] = [];
      const filled: boolean[] = [];
      const sample: (HTMLTableCellElement | undefined)[] = [];
      for (const row of (table as HTMLTableElement).rows) {
        if (!row.querySelector('td.id')) continue;
        [...row.cells].forEach((cell, column) => {
          const style = styleOf(cell);
          if (style.display === 'none') return;
          const boxes: DOMRect[] = [];
          const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (node instanceof Text) {
              if (node.nodeValue?.trim()) boxes.push(...rectsOf(node));
            } else if (
              node instanceof Element &&
              node.childElementCount === 0 &&
              (!node.textContent.trim() || styleOf(node).backgroundColor !== 'rgba(0, 0, 0, 0)')
            ) {
              const box = node.getBoundingClientRect();
              if (box.width > 0 && styleOf(node).visibility !== 'hidden') boxes.push(box);
            }
          }
          const content = union(boxes);
          const room = cell.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          const free = content ? room - content.width : room;
          if (content) filled[column] = true;
          if (slack[column] === undefined || free < (slack[column] ?? 0)) {
            slack[column] = free;
            sample[column] = cell;
          }
        });
      }
      slack.forEach((free, column) => {
        const cell = sample[column];
        if (!cell || !filled[column] || free <= 24 || cell.matches('td[data-oc-col="name"]')) return;
        add('problem-column-slack', cell, `${Math.round(free)}px`);
      });
      const oneLineRows = [...(table as HTMLTableElement).rows].filter((row) => {
        const name = row.querySelector('td[data-oc-col="name"] a[href*="/problem/"]');
        return name?.getClientRects().length === 1;
      });
      const heights = oneLineRows.map((row) => row.getBoundingClientRect().height).sort((x, y) => x - y);
      const usual = heights[Math.floor(heights.length / 2)] ?? 0;
      for (const row of oneLineRows) {
        const height = row.getBoundingClientRect().height;
        if (Math.abs(height - usual) > 1) {
          add('problem-row-height-uneven', row, `${height.toFixed(1)}px, others ${usual.toFixed(1)}px`);
        }
      }
      const contentBoxes = (cell: Element): DOMRect | null => {
        const boxes: DOMRect[] = [];
        const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node instanceof Text) {
            if (node.nodeValue?.trim()) boxes.push(...rectsOf(node));
          } else if (node instanceof Element && node.childElementCount === 0 && styleOf(node).visibility !== 'hidden') {
            const box = node.getBoundingClientRect();
            if (box.width > 0 && box.height > 0) boxes.push(box);
          }
        }
        return union(boxes);
      };
      const head = (table as HTMLTableElement).rows[0];
      const edges: { left: number; right: number }[] = [];
      for (const row of (table as HTMLTableElement).rows) {
        if (!row.querySelector('td.id')) continue;
        const rowBox = row.getBoundingClientRect();
        [...row.cells].forEach((cell, column) => {
          if (styleOf(cell).display === 'none') return;
          const content = contentBoxes(cell);
          if (!content) return;
          const offset = content.top + content.height / 2 - (rowBox.top + rowBox.height / 2);
          if (Math.abs(offset) > 1) add('problem-cell-off-centre', cell, `${offset.toFixed(1)}px`);
          const edge = edges[column];
          edges[column] = {
            left: Math.min(edge?.left ?? Infinity, content.left),
            right: Math.max(edge?.right ?? -Infinity, content.right),
          };
        });
      }
      [...(head?.cells ?? [])].forEach((cell, column) => {
        const label = [...cell.childNodes].some((node) => node instanceof Text && node.nodeValue?.trim())
          ? contentBoxes(cell)
          : null;
        const edge = edges[column];
        if (!label || !edge || styleOf(cell).display === 'none') return;
        const right = /right|end/.test(styleOf(cell).textAlign);
        const gap = right ? label.right - edge.right : label.left - edge.left;
        if (Math.abs(gap) > 1)
          add('problem-head-edge-off', cell, `${gap.toFixed(1)}px from the ${right ? 'right' : 'left'} edge`);
      });
    }
  }

  if (system !== 'classic' && html.scrollWidth > innerWidth + 1) {
    add('page-overflow', html, `${html.scrollWidth - innerWidth}px`);
  }

  const findings = groupFindings(raw);
  const counts: Record<string, number> = {};
  for (const finding of findings) counts[finding.rule] = (counts[finding.rule] ?? 0) + finding.count;
  return {
    url: location.pathname + location.search,
    theme: [...html.classList].filter((c) => c.startsWith('oc-theme')).join(' ') || 'classic',
    system,
    scales,
    counts,
    findings,
  };
}

/** Outlines the sample of every finding in red with its rule name, for screenshots. */
export function markDesignFindings(report: AuditReport): void {
  for (const el of document.querySelectorAll('.oc-audit-mark')) el.remove();
  for (const finding of report.findings) {
    const { x, y, w, h } = finding.sample;
    const mark = document.createElement('div');
    mark.className = 'oc-audit-mark';
    mark.dataset.rule = finding.rule;
    Object.assign(mark.style, {
      position: 'absolute',
      left: `${x - 2}px`,
      top: `${y - 2}px`,
      width: `${w + 4}px`,
      height: `${h + 4}px`,
      outline: '2px solid #ff2d55',
      zIndex: '2147483647',
      pointerEvents: 'none',
    });
    document.body.append(mark);
  }
}
