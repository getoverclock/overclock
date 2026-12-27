import { el } from '@/core/dom/create-element';
import { fitRowTags } from '@/platforms/codeforces/skin/adapters/problem-row-tags';
import { tagNodes } from '@/platforms/codeforces/ui/row-tags-panel';
import type { Settings } from '@/settings/settings';

import type { ProblemListsContext } from './context';
import { startProblemsetToolbar } from './problemset-toolbar';

const TAGS_CELL = 'td > div[style*="float: right"]';
const HIDDEN_TAG_MARKS = 4;

/** The tag links of each cell as Codeforces rendered them, kept while a pill replaces them. */
const originalTagNodes = new WeakMap<Element, ChildNode[]>();

/** The tag cells as Codeforces rendered them, with a tag listed twice, so the Classic look can show them again. */
const nativeDuplicateTagNodes = new WeakMap<Element, ChildNode[]>();

/** The problemset list: click to reveal hidden tags, tag pills, and the filter toolbar. */
export async function startProblemsetPage(context: ProblemListsContext): Promise<void> {
  const table = document.querySelector('table.problems');
  if (!table) return;
  table.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return;
      const row = event.target.closest(TAGS_CELL)?.closest('tr');
      if (!row || !context.settings.hideTags || row.classList.contains('oc-reveal-tags')) return;
      event.preventDefault();
      row.classList.add('oc-reveal-tags');
      syncTagPills(context.settings, table);
    },
    true,
  );
  syncTagPills(context.settings, table);
  table.setAttribute('data-oc-refresh', '');
  table.addEventListener('oc-refresh', () => {
    syncTagPills(context.settings, table);
  });
  await startProblemsetToolbar(context);
}

/** The text of a tag pill, for example "3 tags". */
export function tagCountText(count: number): string {
  return `${count} ${count === 1 ? 'tag' : 'tags'}`;
}

/** Replaces hidden tags with a "3 tags" pill, and puts the tags back once they may show. */
function syncTagPills(settings: Settings, table: Element): void {
  const revealed: HTMLElement[] = [];
  for (const cell of table.querySelectorAll<HTMLElement>(TAGS_CELL)) {
    let original = originalTagNodes.get(cell);
    if (!original) {
      if (!cell.querySelector('a')) continue;
      original = tagNodes(cell);
      originalTagNodes.set(cell, original);
    }
    const row = cell.closest('tr');
    const hide =
      settings.hideTags &&
      !row?.classList.contains('oc-reveal-tags') &&
      !(settings.revealAfterSolve && row?.classList.contains('accepted-problem'));
    const isPill = cell.classList.contains('oc-tags-pilled');
    if (hide && !isPill) {
      const count = original.filter((node) => node.nodeName === 'A').length;
      cell.classList.add('oc-tags-pilled');
      cell.setAttribute('data-oc-works-alone', 'tags-of-row');
      cell.replaceChildren(
        el(
          'button',
          {
            class: 'oc oc-tagpill',
            title: 'Click to reveal the tags',
            'aria-label': `Reveal ${count} hidden ${count === 1 ? 'tag' : 'tags'}`,
          },
          [tagCountText(count), ...Array.from({ length: Math.min(count, HIDDEN_TAG_MARKS) }, () => el('i'))],
        ),
      );
    } else if (!hide && isPill) {
      cell.classList.remove('oc-tags-pilled');
      cell.replaceChildren(...original);
      revealed.push(cell);
    }
  }
  if (revealed.length) fitRowTags(revealed);
}

/**
 * Codeforces sometimes lists a tag twice in one row. In a palette look keeps the first of each; in the Classic look puts
 * the native cell back.
 */
export function syncDuplicateTagsWithLook(root: Element, paletteLook: boolean): void {
  for (const cell of root.querySelectorAll(TAGS_CELL)) {
    if (cell.classList.contains('oc-tags-pilled')) continue;
    const native = nativeDuplicateTagNodes.get(cell);
    if (!paletteLook) {
      if (native) cell.replaceChildren(...native);
      nativeDuplicateTagNodes.delete(cell);
      continue;
    }
    if (native) continue;
    const links = [...cell.querySelectorAll('a')];
    const seen = new Set<string | null>();
    const kept = links.filter((link) => {
      const href = link.getAttribute('href');
      if (seen.has(href)) return false;
      seen.add(href);
      return true;
    });
    if (kept.length === links.length) continue;
    nativeDuplicateTagNodes.set(cell, tagNodes(cell));
    cell.replaceChildren(...kept.flatMap((link, i) => (i ? [', ', link] : [link])));
  }
}
