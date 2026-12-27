/** The list inside the log column: day groups with their rows, dividers, and the rows of the Left open filter. */
import { el } from '@/core/dom/create-element';
import { dateLabel } from '@/platforms/codeforces/practice/mark-words';
import type { ContestItem, OpenItem, ProblemItem } from '@/platforms/codeforces/practice/practice-log';

import { countContests, dayTitle, idleRange } from './labels';
import { NodeCache, setChildren } from './patch';
import { cardDrawsTiles, contestRow, openRow, problemRow, redrawMeta, type RowContext } from './rows';
import type { Block, DayBlock, GapBlock, WeekBlock } from './timeline';

export const OPEN_RECENT_SECONDS = 30 * 86_400;

export interface DrawOptions {
  readonly context: RowContext;
  /** Changes when a setting changes what a row shows. */
  readonly settingsKey: string;
  /** Fresh data came in, so a row that was not there fades in. */
  readonly isPatch: boolean;
}

export interface LogList {
  readonly element: HTMLElement;
  drawDays(blocks: readonly Block[], options: DrawOptions): void;
  drawOpen(items: readonly OpenItem[], options: DrawOptions): void;
  /** Draws the time left of the running contests again. */
  tick(nowMs: number): void;
  dayGroup(day: string): HTMLElement | undefined;
}

interface DayGroup {
  readonly section: HTMLElement;
  readonly head: HTMLElement;
  readonly contests: HTMLElement;
  readonly problems: HTMLElement;
  headSignature: string;
}

function dayHead({ day, solved, open }: DayBlock, today: string): HTMLElement[] {
  const [title, date] = dayTitle(day, today);
  const sum = [solved && `${solved.toString()} solved`, open && `${open.toString()} left open`].filter(Boolean);
  return [
    el('h2', {}, title),
    ...(date ? [el('span', { class: 'oc-practice__date' }, date)] : []),
    ...(sum.length ? [el('span', { class: 'oc-practice__sum' }, sum.join(' · '))] : []),
  ];
}

function weekDivider({ monday, solved, contests, complete }: WeekBlock, today: string): HTMLElement {
  const sum = complete
    ? [solved && `${solved.toString()} solved`, contests && countContests(contests)].filter(Boolean)
    : [];
  return el('div', { class: 'oc-practice__divider' }, [
    el('span', { class: 'oc-practice__divider-label' }, `Week of ${dateLabel(monday, today)}`),
    ...(sum.length ? [el('span', { class: 'oc-practice__sum' }, sum.join(' · '))] : []),
  ]);
}

const gapLine = ({ older, newer }: GapBlock, today: string): HTMLElement =>
  el(
    'div',
    { class: 'oc-practice__divider', 'data-gap': '' },
    el('span', { class: 'oc-practice__divider-label' }, idleRange(older, newer, today)),
  );

const card = (): HTMLElement => el('div', { class: 'oc-practice__card oc-practice__rows', role: 'list' });

/** `onRun` hears about every contest row it draws, so the view can ask for a missing problem list once it is seen. */
export function createLogList(onRun: (row: HTMLElement) => void): LogList {
  const element = el('div', { class: 'oc-practice__list' });
  const cache = new NodeCache();
  const groups = new Map<string, DayGroup>();
  const recentOpen = card();
  const olderOpen = card();
  for (const openCard of [recentOpen, olderOpen]) openCard.dataset.list = 'open';
  const olderDivider = el(
    'div',
    { class: 'oc-practice__divider' },
    el('span', { class: 'oc-practice__divider-label' }, 'Older than 30 days'),
  );
  let running: readonly (readonly [ContestItem, HTMLElement])[] = [];

  const tick = (nowMs: number): void => {
    for (const [item, row] of running) redrawMeta(row, item, nowMs);
  };

  const fadeIn = (node: HTMLElement): void => {
    node.classList.add('is-new');
  };

  const rowOf = (
    item: ContestItem | ProblemItem,
    { context, settingsKey, isPatch }: DrawOptions,
    inTile = false,
  ): HTMLElement =>
    cache.get(
      item.id,
      JSON.stringify([item, context.today, settingsKey, inTile]),
      () => {
        if (item.type === 'problem') return problemRow(item, context, inTile);
        const row = contestRow(item, context);
        if (row.dataset.contest) onRun(row);
        return row;
      },
      isPatch ? fadeIn : undefined,
    );

  const groupOf = (block: DayBlock, options: DrawOptions): HTMLElement => {
    let group = groups.get(block.day);
    if (!group) {
      const head = el('div', { class: 'oc-practice__day-head' });
      const section = el('section', { class: 'oc-practice__day', 'data-day': block.day }, head);
      group = { section, head, contests: card(), problems: card(), headSignature: '' };
      groups.set(block.day, group);
    }
    const { today } = options.context;
    const signature = [today, block.solved, block.open].join('/');
    if (signature !== group.headSignature) {
      group.head.replaceChildren(...dayHead(block, today));
      group.headSignature = signature;
    }
    const contests = block.items.filter((item) => item.type === 'contest');
    const problems = block.items.filter((item) => item.type === 'problem');
    setChildren(
      group.contests,
      contests.map((item) => rowOf(item, options)),
    );
    const inTile = cardDrawsTiles(problems);
    setChildren(
      group.problems,
      problems.map((item) => rowOf(item, options, inTile)),
    );
    // A problem solved on its own is not part of the contest of that day, so it has a card of its own.
    setChildren(group.section, [
      group.head,
      ...(contests.length ? [group.contests] : []),
      ...(problems.length ? [group.problems] : []),
    ]);
    return group.section;
  };

  return {
    element,
    drawDays(blocks, options) {
      const { today, nowMs } = options.context;
      setChildren(
        element,
        blocks.map((block) => {
          if (block.type === 'day') return groupOf(block, options);
          if (block.type === 'gap')
            return cache.get(`gap:${block.older}`, `${block.newer}/${today}`, () => gapLine(block, today));
          return cache.get(`week:${block.monday}`, JSON.stringify([block, today]), () => weekDivider(block, today));
        }),
      );
      running = blocks.flatMap((block) =>
        block.type === 'day'
          ? block.items.flatMap((item) =>
              item.type === 'contest' && item.phase === 'running' ? [[item, rowOf(item, options)] as const] : [],
            )
          : [],
      );
      tick(nowMs);
    },
    drawOpen(items, options) {
      const { context, settingsKey } = options;
      const oldest = context.nowMs / 1000 - OPEN_RECENT_SECONDS;
      const nodesOf = (card: readonly OpenItem[]): HTMLElement[] => {
        const inTile = cardDrawsTiles(card);
        return card.map((item) =>
          cache.get(
            `left:${item.key}`,
            JSON.stringify([item, context.today, settingsKey, context.retryOf(item.key), inTile]),
            () => openRow(item, context, inTile),
          ),
        );
      };
      const recent = items.filter((item) => item.lastAt >= oldest);
      const older = items.filter((item) => item.lastAt < oldest);
      setChildren(recentOpen, nodesOf(recent));
      setChildren(olderOpen, nodesOf(older));
      const hasRatings = [recentOpen, olderOpen].some((list) => list.querySelector('.oc-practice__end-rating'));
      for (const openCard of [recentOpen, olderOpen]) openCard.toggleAttribute('data-ratings', hasRatings);
      setChildren(element, [
        ...(recent.length ? [recentOpen] : []),
        ...(older.length ? [olderDivider, olderOpen] : []),
      ]);
      running = [];
    },
    tick,
    dayGroup: (day) => groups.get(day)?.section,
  };
}
