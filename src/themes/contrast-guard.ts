import { fromLinear, oklchToLinear, toLinear } from './color';
import { LOOK_CHANGING } from './look-change';

/** An sRGB color with channels from 0 to 255. */
export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** An sRGB color with alpha from 0 to 1. */
export interface Rgba extends Rgb {
  readonly a: number;
}

type StyledElement = Element & ElementCSSInlineStyle & HTMLOrSVGElement;

/** WCAG AA contrast for normal text. */
const MIN_CONTRAST = 4.5;
const FALLBACK_BACKGROUND: Rgb = { r: 13, g: 17, b: 23 };
const LIGHT_TEXT: Rgb = { r: 230, g: 237, b: 243 };
const DARK_TEXT: Rgb = { r: 20, g: 20, b: 20 };
const SKIPPED_ANCESTORS =
  '.oc-no-contrast, svg, canvas, .MathJax_SVG, body [class^="oc-"], body [class*=" oc-"], body .oc';

/**
 * Parses a computed color: `rgb()`, `rgba()`, and the forms Chrome reports for `color-mix()` and wide gamut colors,
 * which are `color(srgb …)`, `color(display-p3 …)`, `oklab()` and `oklch()`. A color outside sRGB is clipped to it.
 * Returns null for any other form, so the guard never acts on a color it would misread.
 */
export function parseColor(color: string | null | undefined): Rgba | null {
  const match = /^(rgba?|oklab|oklch|color)\((.+)\)$/.exec(color?.trim() ?? '');
  if (!match) return null;
  const [channels = '', alphaWord] = (match[2] ?? '').split('/');
  const words = channels.trim().split(/[\s,]+/);
  const space = match[1] === 'color' ? words.shift() : match[1];
  const number = (word: string | undefined): number =>
    word === undefined || word === 'none' ? 0 : Number.parseFloat(word) / (word.endsWith('%') ? 100 : 1);
  const [x, y, z] = [number(words[0]), number(words[1]), number(words[2])];
  if (![x, y, z].every(Number.isFinite)) return null;
  const a = alphaWord === undefined ? (words[3] === undefined ? 1 : number(words[3])) : number(alphaWord.trim());
  if (space === 'rgb' || space === 'rgba') return { r: x, g: y, b: z, a };
  if (space === 'srgb') return { r: x * 255, g: y * 255, b: z * 255, a };
  let linear: readonly [number, number, number];
  if (space === 'oklab') linear = oklchToLinear([x, Math.hypot(y, z), Math.atan2(z, y)]);
  else if (space === 'oklch') linear = oklchToLinear([x, y, (z * Math.PI) / 180]);
  else if (space === 'display-p3') {
    const [r, g, b] = [toLinear(x * 255), toLinear(y * 255), toLinear(z * 255)];
    linear = [
      1.224_940_176_3 * r - 0.224_940_176_3 * g,
      -0.042_056_954_7 * r + 1.042_056_954_7 * g,
      -0.019_637_554_6 * r - 0.078_636_045_6 * g + 1.098_273_600_1 * b,
    ];
  } else return null;
  const [r, g, b] = linear.map((channel) => Math.min(255, Math.max(0, fromLinear(Math.max(0, channel)))));
  return { r: r ?? 0, g: g ?? 0, b: b ?? 0, a };
}

/** WCAG relative luminance, from 0 for black to 1 for white. */
export function relativeLuminance({ r, g, b }: Rgb): number {
  const linear = (channel: number): number => {
    const x = channel / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG contrast ratio between two colors, from 1 to 21. */
export function contrastRatio(first: Rgb, second: Rgb): number {
  const x = relativeLuminance(first);
  const y = relativeLuminance(second);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Converts a color to `[hue, saturation, lightness]`, each from 0 to 1. */
export function toHsl({ r, g, b }: Rgb): [number, number, number] {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === red
      ? (green - blue) / d + (green < blue ? 6 : 0)
      : max === green
        ? (blue - red) / d + 2
        : (red - green) / d + 4;
  return [h / 6, s, l];
}

/** Converts hue, saturation and lightness (each from 0 to 1) to a color with whole channels. */
export function fromHsl(h: number, s: number, l: number): Rgb {
  if (!s) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (hue: number): number => {
    const x = (hue + 1) % 1;
    return x < 1 / 6 ? p + (q - p) * 6 * x : x < 0.5 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p;
  };
  return {
    r: Math.round(channel(h + 1 / 3) * 255),
    g: Math.round(channel(h) * 255),
    b: Math.round(channel(h - 1 / 3) * 255),
  };
}

/**
 * Returns the color nearest to `foreground` in hue that reaches the minimum contrast on `background`, with saturation
 * capped at 0.75: lighter on a dark background and darker on a light one, then the other way when that runs out (white
 * text on a mid blue button turns dark). When neither reaches it, the most readable of the original, near white and
 * near black, so the result is never worse than the original.
 */
export function readableColor(foreground: Rgb, background: Rgb): Rgb {
  const [h, s, start] = toHsl(foreground);
  const saturation = Math.min(s, 0.75);
  const lightenFirst = relativeLuminance(background) < 0.4;
  for (const lighten of [lightenFirst, !lightenFirst]) {
    for (let l = start; l >= 0 && l <= 1; l += lighten ? 0.03 : -0.03) {
      const candidate = fromHsl(h, saturation, l);
      if (contrastRatio(candidate, background) >= MIN_CONTRAST) return candidate;
    }
  }
  return [LIGHT_TEXT, DARK_TEXT].reduce(
    (best, color) => (contrastRatio(color, background) > contrastRatio(best, background) ? color : best),
    foreground,
  );
}

function blend(top: Rgba, bottom: Rgb): Rgb {
  return {
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
  };
}

/**
 * Elements that can carry a color the theme did not choose: inline colors and backgrounds from blog authors and
 * Codeforces, and legacy color attributes. The skin kit gives every Codeforces class a color role with checked
 * contrast, so the guard looks only at these and the text inside them.
 */
const FOREIGN_COLOR_SELECTOR = '[style*="color" i], [style*="background" i], font[color], [bgcolor], [color]';

/** The kit's stylesheet can arrive after the page on the first load of a look; the guard waits this long for it. */
const KIT_WAIT_MS = 3000;

/**
 * The guard's own time, how often it ran (`wakes`) and how often its observer was called, read by the development
 * perf probe.
 */
export const contrastGuardCost = { ms: 0, wakes: 0, observerCalls: 0 };

function isElement(node: Node): node is StyledElement {
  return node.nodeType === Node.ELEMENT_NODE;
}

/**
 * While an Overclock theme is on (not Classic), recolors Codeforces text that is hard to read on its background, such as
 * inline colors in blog posts. Overclock's own elements are skipped. Call once at `document_start`.
 */
export function startContrastGuard(): void {
  const root = document.documentElement;
  const fixed = new Set<StyledElement>();
  let roots = new Set<Element>();
  let scheduled = false;
  let observer: MutationObserver | null = null;
  let backgroundCache = new Map<Element, Rgb>();
  let pending: StyledElement[] = [];
  let startedAt = 0;

  // `--oc-motion` is set by the kit on its root, so it is empty until the kit applies.
  const kitIsLate = (): boolean =>
    root.hasAttribute('data-oc-ds') &&
    !getComputedStyle(root).getPropertyValue('--oc-motion') &&
    performance.now() - startedAt < KIT_WAIT_MS;

  // The color the eye sees behind an element: see-through backgrounds are blended over what lies under them.
  function background(element: Element): Rgb {
    const layers: [Element, Rgba | null][] = [];
    let base: Rgb | null = null;
    for (let node: Element | null = element; node; node = node.parentElement) {
      const hit = backgroundCache.get(node);
      if (hit) {
        base = hit;
        break;
      }
      const color = parseColor(getComputedStyle(node).backgroundColor);
      layers.push([node, color && color.a > 0 ? color : null]);
      if (color && color.a >= 0.99) break;
    }
    base ??= parseColor(getComputedStyle(document.body).backgroundColor) ?? FALLBACK_BACKGROUND;
    for (const [node, color] of layers.reverse()) {
      if (color) base = blend(color, base);
      backgroundCache.set(node, base);
    }
    return base;
  }

  function needsFix(element: StyledElement): Rgb | null {
    if (fixed.has(element)) return null;
    if (![...element.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) return null;
    if (element.closest(SKIPPED_ANCESTORS)) return null;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none') return null;
    const foreground = parseColor(style.color);
    if (!foreground || foreground.a < 0.3) return null;
    const behind = background(element);
    return contrastRatio(foreground, behind) >= MIN_CONTRAST ? null : readableColor(foreground, behind);
  }

  // A foreign color reaches the element itself and the text it holds, so both are checked.
  function collect(from: Element): void {
    const found = new Set<StyledElement>();
    const add = (element: Element): void => {
      if (!isElement(element) || found.has(element)) return;
      found.add(element);
      for (const inner of element.querySelectorAll<StyledElement>('*')) found.add(inner);
    };
    // An element added inside a container with a foreign color inherits it, as a formula rendered into a table cell does.
    // The page root is never that container: an inline style there would send every element of the page to the check.
    const container = from.matches(FOREIGN_COLOR_SELECTOR) ? from : from.parentElement?.closest(FOREIGN_COLOR_SELECTOR);
    if (container && container !== document.body && container !== root) add(from);
    for (const element of from.querySelectorAll(FOREIGN_COLOR_SELECTOR)) {
      if (!found.has(element as StyledElement)) add(element);
    }
    // Not a spread: more than about 100,000 arguments overflow the stack.
    for (const element of found) pending.push(element);
  }

  // Reads for a whole slice happen before any write, so the page restyles once per slice, not once per fix.
  function run(deadline?: IdleDeadline): void {
    // A color measured before the kit applies is measured against the wrong background.
    if (kitIsLate()) {
      scheduled = true;
      setTimeout(run, 50);
      return;
    }
    const begin = performance.now();
    contrastGuardCost.wakes++;
    scheduled = false;
    for (const added of roots) {
      if (added.isConnected) collect(added);
    }
    roots = new Set();
    backgroundCache = new Map();
    const budget = deadline ? Math.max(4, Math.min(12, deadline.timeRemaining())) : 16;
    const writes: [StyledElement, Rgb][] = [];
    // The first read waits for the browser to restyle the page after the last slice's writes, which on a large page
    // can take the whole budget; the budget starts after it.
    let end = 0;
    while (pending.length) {
      for (const element of pending.splice(0, 200)) {
        const color = element.isConnected && needsFix(element);
        if (color) writes.push([element, color]);
      }
      end ||= performance.now() + budget;
      if (performance.now() >= end) break;
    }
    for (const [element, color] of writes) {
      element.dataset.ocOrigColor = `${element.style.getPropertyValue('color')}|${element.style.getPropertyPriority('color')}`;
      element.style.setProperty('color', `rgb(${color.r}, ${color.g}, ${color.b})`, 'important');
      fixed.add(element);
    }
    // A backlog runs in back-to-back tasks: idle time is rare while a page loads.
    if (pending.length) {
      scheduled = true;
      setTimeout(run, 0);
    }
    contrastGuardCost.ms += performance.now() - begin;
  }

  function schedule(): void {
    if (scheduled) return;
    scheduled = true;
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 100 });
    else
      setTimeout(() => {
        run();
      }, 30);
  }

  function start(): void {
    startedAt = performance.now();
    roots.add(document.body);
    schedule();
    // Only added elements matter: text-only changes, such as Codeforces' countdowns, never schedule a run.
    observer = new MutationObserver((records) => {
      const begin = performance.now();
      contrastGuardCost.observerCalls++;
      for (const record of records) {
        if (record.type === 'attributes') {
          if (isElement(record.target) && !fixed.has(record.target)) roots.add(record.target);
          continue;
        }
        for (const node of record.addedNodes) {
          if (isElement(node)) roots.add(node);
        }
      }
      if (roots.size) schedule();
      contrastGuardCost.ms += performance.now() - begin;
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'color', 'bgcolor'],
    });
  }

  function stop(): void {
    observer?.disconnect();
    observer = null;
    roots = new Set();
    pending = [];
    for (const element of fixed) {
      const [value, priority] = (element.dataset.ocOrigColor ?? '|').split('|');
      if (value) element.style.setProperty('color', value, priority);
      else element.style.removeProperty('color');
      delete element.dataset.ocOrigColor;
    }
    fixed.clear();
  }

  let on = false;
  let isPrinting = false;
  const sync = (): void => {
    // A fix chosen for one theme is wrong in the next: light text from a dark theme cannot stay on a light one. So the
    // fixes go when a change starts, and the colors of the new look are read only when it is drawn.
    const canMeasure = root.classList.contains('oc-skin') && !root.hasAttribute(LOOK_CHANGING) && !isPrinting;
    if (canMeasure === on) return;
    on = canMeasure;
    if (on) start();
    else stop();
  };
  const setPrinting = (printing: boolean) => (): void => {
    isPrinting = printing;
    sync();
  };
  const boot = (): void => {
    sync();
    // A theme is on the screen only, and light text for a dark theme cannot be read on paper.
    addEventListener('beforeprint', setPrinting(true));
    addEventListener('afterprint', setPrinting(false));
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class', LOOK_CHANGING] });
  };
  // At document_start the body may not exist yet.
  if (document.body as HTMLElement | null) boot();
  else document.addEventListener('DOMContentLoaded', boot);
}
