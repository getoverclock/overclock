import type { SkinAdapter } from './adapter';
import { isUnusualIo } from './contest-problem-columns';

const LIMITS_ATTRIBUTE = 'data-oc-problem-limits';
const FILE_IO_ATTRIBUTE = 'data-oc-problem-file-io';
const CELL_ATTRIBUTE = 'data-oc-problem-limits-cell';

const originalStyles = new WeakMap<HTMLElement, string>();
const originalIoTexts = new WeakMap<Text, string>();

function ioTextNode(limits: HTMLElement): Text | null {
  const io = limits.querySelector(':scope > div');
  const walker = io ? document.createTreeWalker(io, NodeFilter.SHOW_TEXT) : null;
  for (let node = walker?.nextNode(); node; node = walker?.nextNode()) if (node.nodeValue?.trim()) return node as Text;
  return null;
}

/**
 * The limits of a problem in a contest's problem list ("standard input/output" over "2 s, 256 MB") become one quiet
 * line after the name: the file names show only when they are not standard, as "input.txt, output.txt".
 */
export const problemLimitsLine: SkinAdapter = {
  name: 'problem-limits-line',
  selector: "table.problems td > div[style*='position: relative'] > div.notice",
  reason:
    'Codeforces positions the limits block with an inline absolute position over the right end of the name cell, which no stylesheet rule can undo, so long names run into it.',
  looks: 'skinned',
  when: 'parsed',
  adapt(limits) {
    if (originalStyles.has(limits)) return;
    originalStyles.set(limits, limits.getAttribute('style') ?? '');
    for (const property of ['position', 'top', 'right']) limits.style.removeProperty(property);
    const io = ioTextNode(limits);
    const ioText = io?.data.replace(/\s+/g, ' ').trim() ?? '';
    limits.setAttribute(LIMITS_ATTRIBUTE, '');
    limits.closest('td')?.setAttribute(CELL_ATTRIBUTE, '');
    if (!io || !isUnusualIo(ioText)) return;
    limits.setAttribute(FILE_IO_ATTRIBUTE, '');
    originalIoTexts.set(io, io.data);
    io.data = ioText.replace(/\s*\/\s*/g, ', ');
  },
  revert(limits) {
    const style = originalStyles.get(limits);
    if (style === undefined) return;
    limits.setAttribute('style', style);
    originalStyles.delete(limits);
    limits.removeAttribute(LIMITS_ATTRIBUTE);
    limits.closest('td')?.removeAttribute(CELL_ATTRIBUTE);
    limits.removeAttribute(FILE_IO_ATTRIBUTE);
    const io = ioTextNode(limits);
    const original = io ? originalIoTexts.get(io) : undefined;
    if (io && original !== undefined) {
      io.data = original;
      originalIoTexts.delete(io);
    }
  },
};
