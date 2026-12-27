/** The column beside the log: the newest problems left open in the last 30 days, then one line each for Notes and Saved. */
import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { FAVOURITE_ICON_PATHS } from '@/platforms/codeforces/favourite-icon';
import type { PracticeLog } from '@/platforms/codeforces/practice/practice-log';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import { OPEN_RECENT_SECONDS } from './log-list';
import { NodeCache, setChildren } from './patch';
import { cardDrawsTiles, NOTE_ICON, openAsideRow, type RowContext } from './rows';

const CHEVRON_ICON = ['m9 6 6 6-6 6'];
const ASIDE_ROWS = 5;
const OLDER_ICON = ['M12 7v5l3 2', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'];

export interface AsideActions {
  readonly showAllOpen: () => void;
  readonly openNotes: (mode?: 'revise') => void;
}

export interface Aside {
  readonly element: HTMLElement;
  /** Draws the blocks that have content. Returns false when none has, and the log then takes the whole width. */
  draw(log: PracticeLog, context: RowContext, settingsKey: string, isSignedIn: boolean): boolean;
}

export function createAside(actions: AsideActions): Aside {
  const cache = new NodeCache();
  const openRows = el('div', { class: 'oc-practice__open-rows', role: 'list' });
  const openCount = el('span', { class: 'oc-practice__count' });
  const openBlock = el('section', {}, [
    el('div', { class: 'oc-practice__aside-head' }, [
      el('h2', { 'data-tip': 'Problems you tried or worked on and have not solved' }, 'Left open'),
      openCount,
    ]),
    el('div', { class: 'oc-practice__card' }, [
      openRows,
      el(
        'div',
        { class: 'oc-practice__aside-foot' },
        el(
          'button',
          { type: 'button', class: 'oc-button oc-button--ghost oc-button--sm', onclick: actions.showAllOpen },
          'Show all',
        ),
      ),
    ]),
  ]);
  const links = el('div', { class: 'oc-practice__card' });
  const element = el('aside', { class: 'oc-practice__aside', 'aria-label': 'Left open, notes and saved problems' });

  const notesRow = (total: number, notReviewed: number): HTMLElement =>
    el('div', { class: 'oc-practice__link-row' }, [
      el(
        'button',
        {
          type: 'button',
          class: 'oc-practice__link oc-practice__cover',
          'data-focus': 'notes',
          onclick: byUser(() => {
            actions.openNotes();
          }),
        },
        [lineIcon(NOTE_ICON, 16), el('b', {}, 'Notes'), el('span', { class: 'oc-practice__count' }, total)],
      ),
      notReviewed > 0 &&
        el(
          'button',
          {
            type: 'button',
            class: 'oc-practice__revise',
            'data-tip': 'Go through the notes you have not reviewed yet',
            'data-focus': 'revise',
            onclick: byUser(() => {
              actions.openNotes('revise');
            }),
          },
          `Revise ${notReviewed.toString()}`,
        ),
    ]);
  const olderRow = (): HTMLElement =>
    el('div', { class: 'oc-practice__link-row' }, [
      el(
        'button',
        {
          type: 'button',
          class: 'oc-practice__link oc-practice__cover',
          'data-focus': 'older',
          onclick: actions.showAllOpen,
        },
        [lineIcon(OLDER_ICON, 16), el('b', {}, 'Older problems left open')],
      ),
      lineIcon(CHEVRON_ICON, 16),
    ]);
  const savedRow = (icon: readonly string[]): HTMLElement =>
    el('a', { class: 'oc-practice__link-row', href: '/favourite/problems' }, [
      el('span', { class: 'oc-practice__link' }, [lineIcon(icon, 16), el('b', {}, 'Saved')]),
      lineIcon(CHEVRON_ICON, 16),
    ]);

  return {
    element,
    draw(log, context, settingsKey, isSignedIn) {
      const recentItems = log.open.filter((item) => item.lastAt >= context.nowMs / 1000 - OPEN_RECENT_SECONDS);
      const recent = log.openRecent ? log.openRecent.toString() : '';
      if (openCount.textContent !== recent) openCount.textContent = recent;
      const shownItems = recentItems.slice(0, ASIDE_ROWS);
      const inTile = cardDrawsTiles(shownItems);
      setChildren(
        openRows,
        shownItems.map((item) =>
          cache.get(
            `open:${item.key}`,
            JSON.stringify([item, context.today, settingsKey, context.retryOf(item.key), inTile]),
            () => openAsideRow(item, context, inTile),
          ),
        ),
      );
      const { total, notReviewed } = log.notes;
      const icon = FAVOURITE_ICON_PATHS[context.settings.favouriteIcon];
      const linkRows = [
        ...(!recentItems.length && log.open.length ? [cache.get('older', '', olderRow)] : []),
        ...(total && !flagsOnPage().has(featureFlag('notes-view'))
          ? [cache.get('notes', `${total.toString()}/${notReviewed.toString()}`, () => notesRow(total, notReviewed))]
          : []),
        ...(log.anySaved || isSignedIn
          ? [cache.get('saved', context.settings.favouriteIcon, () => savedRow(icon))]
          : []),
      ];
      setChildren(links, linkRows);
      const blocks = [...(recentItems.length ? [openBlock] : []), ...(linkRows.length ? [links] : [])];
      setChildren(element, blocks);
      return blocks.length > 0;
    },
  };
}
