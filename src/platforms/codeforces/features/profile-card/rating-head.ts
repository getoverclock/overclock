import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { graphOf, readProfileLayoutCopy } from '@/platforms/codeforces/profile-layout';
import {
  GRAPH_TITLE_LINE_CLASS,
  GRAPH_VIEW_SWITCH_CLASS,
  type GraphContest,
  type GraphView,
  recentViewName,
} from '@/platforms/codeforces/rating-graph/model';
import { getSettings, onSettingsChanged, saveSettings } from '@/settings/settings';

const optionButton = (label: string, isPressed: boolean, press: () => void): HTMLButtonElement =>
  el(
    'button',
    { type: 'button', class: 'oc-plot-head-option', 'aria-pressed': String(isPressed), onclick: byUser(press) },
    label,
  );

/**
 * Codeforces' select of the contests in the graph as a switch, and as a menu for a phone, where the row has no room for
 * two switches. Both send Codeforces' own form.
 */
function contestsShown(select: HTMLSelectElement): HTMLElement[] {
  const options = [...select.options].map(({ value, selected }) => ({
    value,
    selected,
    label: value === 'rated' ? 'Rated' : 'With unrated',
  }));
  const choose = (value: string): void => {
    if (value === select.value) return;
    select.value = value;
    select.form?.submit();
  };
  const menu = el(
    'select',
    { 'aria-label': 'Contests shown' },
    options.map(({ value, selected, label }) => el('option', { value, selected }, label)),
  );
  menu.addEventListener('change', () => {
    choose(menu.value);
  });
  return [
    el(
      'div',
      { class: 'oc-plot-head-switch oc-plot-head-contests', role: 'group', 'aria-label': 'Contests shown' },
      options.map(({ value, selected, label }) =>
        optionButton(label, selected, () => {
          choose(value);
        }),
      ),
    ),
    el('span', { class: 'oc-plot-head-menu' }, menu),
  ];
}

/**
 * Title row of the rating graph with Codeforces' filter of rated contests. The rating graph script, which runs in the
 * page's world, fills in the contest count and range.
 */
export const ratingHead = (select: HTMLSelectElement | null): HTMLElement =>
  el('div', { class: 'oc oc-plot-head' }, [
    el('h2', { class: 'oc-plot-head-title' }, 'Rating'),
    el('span', { class: GRAPH_TITLE_LINE_CLASS }),
    ...(select ? contestsShown(select) : []),
  ]);

/**
 * The switch between the whole career and the last contests, or nothing for a history too short for two views. The
 * choice is a setting; the rating graph script follows it through `data-oc-graph` on `<html>`.
 */
export function graphViewSwitch(contests: readonly GraphContest[]): HTMLElement[] {
  const recentName = recentViewName(contests);
  if (!recentName) return [];
  const views: readonly (readonly [GraphView, string])[] = [
    ['all', 'All time'],
    ['recent', recentName],
  ];
  // The layout copy has the saved view already, so the switch is right from its first paint.
  const saved = readProfileLayoutCopy().graph;
  const buttons = views.map(([view, label]) =>
    optionButton(label, view === saved, () => {
      show(view);
      saveSettings({ ratingGraphView: view }).catch((error: unknown) => {
        console.error('[Overclock] the view of the rating graph was not saved', error);
      });
    }),
  );
  const show = (shown: string): void => {
    for (const [i, [view]] of views.entries()) buttons[i]?.setAttribute('aria-pressed', String(view === shown));
  };
  void getSettings().then((settings) => {
    show(graphOf(settings));
  });
  onSettingsChanged((settings) => {
    show(graphOf(settings));
  });
  return [
    el(
      'div',
      { class: `oc-plot-head-switch ${GRAPH_VIEW_SWITCH_CLASS}`, role: 'group', 'aria-label': 'Part of the history' },
      buttons,
    ),
  ];
}
