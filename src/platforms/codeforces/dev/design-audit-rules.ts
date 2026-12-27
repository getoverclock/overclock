/**
 * Development builds only: the pure parts of the design audit (color math, scale matching, finding signatures), kept
 * apart from the DOM walk in design-audit.ts so they can be unit tested.
 */

export type Rgba = [number, number, number, number];

/** One element in the chain from a flagged element up to the body, as the signature builder needs it. */
export interface ElementLabel {
  readonly tag: string;
  readonly id: string;
  readonly classes: readonly string[];
}

/** The resolved design system scales, read from the root's custom properties. */
export interface DesignScales {
  readonly radii: readonly number[];
  readonly borders: readonly number[];
  readonly controlHeights: readonly number[];
  readonly typeSizes: readonly number[];
  readonly spaces: readonly number[];
  readonly families: readonly string[];
}

export interface FindingSample {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly text: string;
}

/** One rule broken by elements that share a signature, with the first element as the sample. */
export interface GroupedFinding {
  rule: string;
  signature: string;
  count: number;
  values: string[];
  sample: FindingSample;
}

export interface RawFinding {
  readonly rule: string;
  readonly signature: string;
  readonly value: string;
  readonly sample: FindingSample;
}

export function parseColor(value: string): Rgba | null {
  const rgb = /^rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+)(%?))?\)$/.exec(value.trim());
  if (rgb) {
    const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]) / (rgb[5] === '%' ? 100 : 1);
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), alpha];
  }
  const srgb = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)$/.exec(value.trim());
  if (srgb) {
    return [
      Number(srgb[1]) * 255,
      Number(srgb[2]) * 255,
      Number(srgb[3]) * 255,
      srgb[4] === undefined ? 1 : Number(srgb[4]),
    ];
  }
  return null;
}

export function luminance([r, g, b]: Rgba): number {
  const channel = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Paints `top` over an opaque `bottom`, using the alpha of `top`. */
export function blend(top: Rgba, bottom: Rgba): Rgba {
  const a = top[3];
  return [top[0] * a + bottom[0] * (1 - a), top[1] * a + bottom[1] * (1 - a), top[2] * a + bottom[2] * (1 - a), 1];
}

/** WCAG contrast ratio of a possibly translucent text color over an opaque background. */
export function contrastRatio(fg: Rgba, bg: Rgba): number {
  const [hi, lo] = [luminance(blend(fg, bg)), luminance(bg)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The contrast the text needs: 3 for text of 18 px and more or bold text of 14 px and more, 4.5 otherwise. */
export function requiredContrast(fontSizePx: number, fontWeight: number): number {
  return fontSizePx >= 18 || (fontSizePx >= 14 && fontWeight >= 700) ? 3 : 4.5;
}

/**
 * What a form control fails on: its own value text needs 4.5 against what is behind it, its placeholder 3. Returns
 * one finding value per failure, empty when the control passes. `placeholder` is null for controls without one.
 */
export function formTextContrastFailures(text: Rgba, placeholder: Rgba | null, backdrop: Rgba): string[] {
  const failures: string[] = [];
  const textRatio = contrastRatio(text, backdrop);
  if (textRatio < 4.5) failures.push(`text ${textRatio.toFixed(2)} < 4.5`);
  const placeholderRatio = placeholder ? contrastRatio(placeholder, backdrop) : Infinity;
  if (placeholderRatio < 3) failures.push(`placeholder ${placeholderRatio.toFixed(2)} < 3`);
  return failures;
}

export function onScale(value: number, scale: readonly number[], tolerance = 0.5): boolean {
  return scale.some((step) => Math.abs(value - step) <= tolerance);
}

/**
 * The text rule a size and weight break, or null: no text under 11 px and no weight under 400; 500 or more under 12 px,
 * 450 or more under 14 px. Monospace strokes are heavier, so code of 13 px may keep 400.
 */
export function thinTextRule(
  size: number,
  weight: number,
  monospace = false,
): 'text-too-small' | 'text-too-thin' | null {
  if (size < 10.95) return 'text-too-small';
  let least = 400;
  if (size < 11.95) least = 500;
  else if (size < 12.95 || (size < 13.95 && !monospace)) least = 450;
  return weight < least ? 'text-too-thin' : null;
}

/** A corner radius the system allows: 0, a radius token, or a full pill (half the short side or more). */
export function isAllowedRadius(radius: number, width: number, height: number, radii: readonly number[]): boolean {
  if (radius <= 0.5) return true;
  if (radius >= Math.min(width, height) / 2 - 0.5) return true;
  return onScale(radius, radii);
}

/** The px size out of a `font` shorthand token such as `450 13px/20px var(--oc-font-sans)`. */
export function fontSizeOfShorthand(value: string): number | null {
  const match = /(?:^|\s)([\d.]+)px(?:\s*\/|\s)/.exec(` ${value.trim()} `);
  return match ? Number(match[1]) : null;
}

/** The first family of a `font-family` list, lower case and without quotes. */
export function firstFamily(value: string): string {
  return (value.split(',')[0] ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase();
}

/** Text alignment reduced to left, right or center (start and justify read as left in a left to right page). */
export function alignmentOf(textAlign: string): 'left' | 'right' | 'center' {
  if (textAlign.includes('center')) return 'center';
  if (textAlign.includes('right') || textAlign === 'end') return 'right';
  return 'left';
}

/** Characters per line of a wrapped block, from its text length and its number of lines (the last line counts half). */
export function charsPerLine(textLength: number, height: number, lineHeight: number): number {
  const lines = Math.max(1, Math.round(height / lineHeight));
  return lines <= 1 ? textLength : textLength / (lines - 0.5);
}

/**
 * The gap between a table cell's text and the nearer edge of its row, when that gap is under the cell padding token
 * (half a pixel of rounding allowed); null when the text keeps its padding on both sides.
 */
export function crowdedCellGap(
  cell: { readonly top: number; readonly bottom: number },
  text: { readonly top: number; readonly bottom: number },
  padding: number,
): number | null {
  const gap = Math.min(text.top - cell.top, cell.bottom - text.bottom);
  return gap < padding - 0.5 ? gap : null;
}

/** The four paddings of a box in px. */
export interface BoxPadding {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/**
 * The pairs of a box's padding that differ by more than 1 px, as a finding value, or null when the box is even. A box
 * that starts with a title row may have another top than bottom.
 */
export function unevenPadding(padding: BoxPadding, startsWithTitle: boolean): string | null {
  const px = (value: number): string => `${+value.toFixed(1)}px`;
  const parts: string[] = [];
  if (Math.abs(padding.left - padding.right) > 1) parts.push(`left ${px(padding.left)}, right ${px(padding.right)}`);
  if (!startsWithTitle && Math.abs(padding.top - padding.bottom) > 1) {
    parts.push(`top ${px(padding.top)}, bottom ${px(padding.bottom)}`);
  }
  return parts.length ? parts.join('; ') : null;
}

/** Whether an element is a title row: a heading, or a class that names a title, head or caption. */
export function isTitleRow(label: Pick<ElementLabel, 'tag' | 'classes'>): boolean {
  return /^h[1-6]$/.test(label.tag) || label.classes.some((name) => /title|head|caption/i.test(name));
}

/** The smallest side of a click target. */
export const MIN_HIT_SIZE = 24;

/** Whether a click target is under 24 px in either direction (half a pixel of rounding allowed). */
export function hitAreaTooSmall(width: number, height: number): boolean {
  return Math.min(width, height) < MIN_HIT_SIZE - 0.5;
}

/** Whether a class names a whole button (`oc-button--sm`, `oc-icon-btn`), not a part of one or a row of them. */
export function isButtonClass(name: string): boolean {
  return /^oc-(?:[a-z]+-)*(?:btn|button)(?:--?[a-z-]+)?$/.test(name) && !name.endsWith('-row');
}

/** The rows whose height differs from the median of all given rows by more than the tolerance. */
export function rowsOffMedianHeight(
  heights: readonly number[],
  tolerance = 1,
): { index: number; height: number; usual: number }[] {
  const usual = [...heights].sort((a, b) => a - b)[Math.floor(heights.length / 2)] ?? 0;
  return heights.flatMap((height, index) => (Math.abs(height - usual) > tolerance ? [{ index, height, usual }] : []));
}

/** How far a one line head row is from the head height token, or null within 1 px (or without a token). */
export function headHeightOffset(height: number, token: number): number | null {
  if (!(token > 0)) return null;
  return Math.abs(height - token) > 1 ? height - token : null;
}

/** The longest a rendered text line may be, in characters, before the measure-too-long rule flags it. */
export const MAX_LINE_CHARACTERS = 90;

/** A rendered character box: its top and bottom edge on the page. */
export interface CharacterBox {
  readonly top: number;
  readonly bottom: number;
}

/**
 * The number of characters on each rendered line of a text block, top line first, from its character boxes in any
 * order. A character starts a new line when its middle sits below the bottom of the line above.
 */
export function charactersPerRenderedLine(boxes: readonly CharacterBox[]): number[] {
  const lines: number[] = [];
  let bottom = -Infinity;
  const byMiddle = [...boxes].sort((a, b) => a.top + a.bottom - (b.top + b.bottom));
  for (const box of byMiddle) {
    const middle = (box.top + box.bottom) / 2;
    if (middle > bottom) {
      lines.push(1);
      bottom = box.bottom;
      continue;
    }
    bottom = Math.max(bottom, box.bottom);
    lines[lines.length - 1] = (lines.at(-1) ?? 0) + 1;
  }
  return lines;
}

// Classes with digits, state words and the audit's own marks change between pages or moments, so they split groups.
const UNSTABLE_CLASS = /\d|^(active|selected|current|hover|focus|open|closed|odd|even|dark|light|first|last)$/;

function stableClasses(label: ElementLabel): string[] {
  return label.classes.filter((name) => !UNSTABLE_CLASS.test(name)).slice(0, 2);
}

function partOf(label: ElementLabel): string {
  const classes = stableClasses(label);
  if (classes.length) return `${label.tag}.${classes.join('.')}`;
  if (label.id && !/\d/.test(label.id)) return `${label.tag}#${label.id}`;
  return label.tag;
}

/**
 * A short selector that groups elements built the same way: the element itself, and the nearest ancestor with a
 * stable class or id. A plain element (no class) also keeps its parent's tag, so `td` in two tables differ.
 * `chain[0]` is the element, then its ancestors up to (not including) the body.
 */
/**
 * The items of one flex row whose text sits off the row's text centre line, with how far. Items are compared only
 * with items of the same font size; the line is the most common centre, rounded to half a pixel, and the leftmost
 * item's centre when two are equally common.
 */
export function itemsOffTextLine(
  items: readonly { middle: number; size: number }[],
  tolerance = 1,
): { index: number; offset: number }[] {
  const off: { index: number; offset: number }[] = [];
  for (const size of new Set(items.map((item) => item.size))) {
    const group = items.flatMap((item, index) => (item.size === size ? [{ index, middle: item.middle }] : []));
    if (group.length < 2) continue;
    const counts = new Map<number, number>();
    for (const { middle } of group) {
      const key = Math.round(middle * 2) / 2;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    let line = Math.round((group[0]?.middle ?? 0) * 2) / 2;
    for (const [key, count] of counts) if (count > (counts.get(line) ?? 0)) line = key;
    for (const { index, middle } of group) {
      if (Math.abs(middle - line) > tolerance) off.push({ index, offset: middle - line });
    }
  }
  return off.sort((a, b) => a.index - b.index);
}

export function signatureOf(chain: readonly ElementLabel[]): string {
  const [self, ...ancestors] = chain;
  if (!self) return '';
  const own = partOf(self);
  const parts = [own];
  const plain = own === self.tag;
  const anchorIndex = ancestors.findIndex((label) => partOf(label) !== label.tag);
  if (plain && ancestors[0] && anchorIndex !== 0) parts.unshift(ancestors[0].tag);
  const anchor = anchorIndex < 0 ? undefined : ancestors[anchorIndex];
  if (anchor) parts.unshift(partOf(anchor));
  return parts.join(' ');
}

/** Groups raw findings by rule and signature, keeps the first sample, up to 5 distinct values, most frequent first. */
export function groupFindings(raw: readonly RawFinding[]): GroupedFinding[] {
  const groups = new Map<string, GroupedFinding>();
  for (const finding of raw) {
    const key = `${finding.rule}\u0000${finding.signature}`;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, {
        rule: finding.rule,
        signature: finding.signature,
        count: 1,
        values: [finding.value],
        sample: finding.sample,
      });
      continue;
    }
    group.count++;
    if (group.values.length < 5 && !group.values.includes(finding.value)) group.values.push(finding.value);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.rule.localeCompare(b.rule));
}
