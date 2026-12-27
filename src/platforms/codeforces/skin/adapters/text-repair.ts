import { isInStatement } from '@/platforms/codeforces/statement-text';

import type { SkinAdapter } from './adapter';

/** One text repair: in elements that match `selector`, a child text node that matches `pattern` is rewritten. */
interface TextRepair {
  readonly selector: string;
  readonly pattern: RegExp;
  readonly replacement: string;
}

const GAP = '\u2003';
/** A label is short. The patterns below take quadratic time on a long run of spaces. */
const MAX_LABEL_LENGTH = 500;

/**
 * Codeforces' 2010 label text and what the design writes instead: "Enter »" is "Enter", a pipe between two links is a
 * gap, "Language:" is "Language". First match wins.
 */
export const TEXT_REPAIRS: readonly TextRepair[] = [
  {
    selector: '.topic-options a, .collapsible-topic-options a, .datatable td > a, .sidebox a',
    pattern: /\s*»\s*$/,
    replacement: '',
  },
  {
    selector: '.topic-options a, .collapsible-topic-options a, .datatable td > a, .sidebox a',
    pattern: /^\s*«\s*/,
    replacement: '',
  },
  {
    selector: '#sidebar .sidebox td, .title-photo .smaller, .collapsible-topic-options, .userbox .info li',
    pattern: /^\s*\|\s*$/,
    replacement: GAP,
  },
  { selector: 'td.field-name, form label', pattern: /\s*:\s*$/, replacement: '' },
];

const SELECTOR = [...new Set(TEXT_REPAIRS.flatMap((repair) => repair.selector.split(', ')))].join(', ');

/** The repaired text for a text node inside an element that matches `matches`, or undefined when nothing applies. */
export function repairText(text: string, matches: (selector: string) => boolean): string | undefined {
  if (text.length > MAX_LABEL_LENGTH) return undefined;
  for (const repair of TEXT_REPAIRS) {
    if (!repair.pattern.test(text) || !matches(repair.selector)) continue;
    const repaired = text.replace(repair.pattern, repair.replacement);
    if (repair.replacement === GAP || repaired.trim()) return repaired;
  }
  return undefined;
}

const originals = new WeakMap<HTMLElement, (readonly [Text, string])[]>();

/** Rewrites Codeforces' 2010 label text in the design's words, and puts the original text back on revert. */
export const textRepair: SkinAdapter = {
  name: 'text-repair',
  selector: SELECTOR,
  reason:
    'The guillemets, pipes and colons are characters inside Codeforces text nodes, which a stylesheet cannot edit.',
  looks: 'skinned',
  when: 'parsed',
  adapt(element) {
    if (originals.has(element) || isInStatement(element)) return;
    const changed: (readonly [Text, string])[] = [];
    for (const node of element.childNodes) {
      if (!(node instanceof Text)) continue;
      const text = node.data;
      const repaired = repairText(text, (selector) => element.matches(selector));
      if (repaired === undefined || repaired === text || /«[^»]*»/.test(text)) continue;
      changed.push([node, text]);
      node.data = repaired;
    }
    if (changed.length > 0) originals.set(element, changed);
  },
  revert(element) {
    const changed = originals.get(element);
    if (!changed) return;
    originals.delete(element);
    for (const [node, text] of changed) node.data = text;
  },
};
