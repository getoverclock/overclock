import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { PRACTICE_BAND_NAME, practiceBand } from '@/platforms/codeforces/practice-band';
import { PROBLEM_RATINGS } from '@/platforms/codeforces/ranks';
import { ratingRangeFor } from '@/platforms/codeforces/ui/rating-level';
import type { Settings } from '@/settings/settings';
import { count } from '@/telemetry/count';

import { chevronIcon } from './icons';
import { currentRating, type ProfilePanel, signedInRating } from './panel-state';
import { toggle } from './panel-widgets';

/** A rating filter preset: label, lowest and highest rating, and the range shown quietly after the label. */
type RangePreset = readonly [label: string, low: number, high: number, hint: string];

const TOP_PROBLEM_RATING = PROBLEM_RATINGS.at(-1) ?? 3500;

/**
 * The rating filter presets: all ratings, then ranges from low to high, the user's practice band among them. Every
 * end stays within the problem ratings the pickers offer, so a preset always opens Custom with both pickers set.
 */
export function rangePresets(
  rating: number,
  myRating: number,
  viewingSelf: boolean,
  handle: string,
  settings: Pick<Settings, 'ratingDisplay'>,
): RangePreset[] {
  const [myBase] = ratingRangeFor(
    settings,
    Math.min(TOP_PROBLEM_RATING, Math.max(800, Math.round(myRating / 100) * 100)),
    TOP_PROBLEM_RATING,
  );
  const band = (of: number): readonly [number, number] => ratingRangeFor(settings, ...practiceBand(of));
  const [myLow, myHigh] = band(myRating);
  const [low, high] = band(rating);
  const [, lowestHigh] = ratingRangeFor(settings, 800, settings.ratingDisplay === 'shown' ? 1200 : 1100);
  const all: RangePreset = ['All', 800, TOP_PROBLEM_RATING, ''];
  const ranges: (RangePreset | null)[] = [
    myRating ? [PRACTICE_BAND_NAME, myLow, myHigh, `${myLow} to ${myHigh}`] : null,
    !viewingSelf && rating ? [`Around ${handle}`, low, high, `${low} to ${high}`] : null,
    [`800 to ${lowestHigh}`, 800, lowestHigh, ''],
    myRating ? [`${myBase}+`, myBase, TOP_PROBLEM_RATING, ''] : null,
  ];
  // A low rating gives two presets one range, and both would show as pressed: the first of them stays.
  const taken = new Set([`${all[1]}-${all[2]}`]);
  const distinct = ranges.filter((preset) => {
    if (!preset || taken.has(`${preset[1]}-${preset[2]}`)) return false;
    taken.add(`${preset[1]}-${preset[2]}`);
    return true;
  }) as RangePreset[];
  return [all, ...distinct.sort((a, b) => a[1] - b[1] || a[2] - b[2])];
}

function rangeButton(pressed: boolean, label: string, hint: string, onClick: () => void): HTMLButtonElement {
  return el('button', { type: 'button', 'aria-pressed': pressed ? 'true' : 'false', onclick: byUser(onClick) }, [
    label,
    hint ? el('span', { class: 'oc-faint' }, hint) : null,
  ]);
}

function ratingPicker(label: string, value: number, focusKey: string, onChange: (rating: number) => void): HTMLElement {
  const select = el(
    'select',
    {
      class: 'oc-input oc-range-pick__select',
      'aria-label': label,
      'data-focus-key': focusKey,
      onchange: (event) => {
        onChange(Number((event.target as HTMLSelectElement).value));
      },
    },
    PROBLEM_RATINGS.map((rating) => el('option', { value: rating }, rating)),
  );
  select.value = String(Math.min(TOP_PROBLEM_RATING, value));
  return el('span', { class: 'oc-range-pick' }, [select, chevronIcon(false)]);
}

/** The rating range of the panel's title row: one segmented control whose Custom segment holds the two pickers. */
export function toolbar(panel: ProfilePanel): HTMLElement[] {
  const { settings, ui, data } = panel;
  const ratingsKnown =
    (data.hist !== null || !!data.errors.hist) &&
    (panel.viewingSelf || !panel.signedInHandle || data.myHist !== undefined);
  // The presets depend on both ratings; drawing them before both load moves every segment under the pointer.
  if (!ratingsKnown) return [el('span', { class: 'oc-skeleton oc-range-skel', 'aria-hidden': 'true' })];
  const rating = currentRating(panel);
  const myRating = panel.viewingSelf ? rating : signedInRating(panel);
  const presets = rangePresets(rating, myRating, panel.viewingSelf, panel.handle, settings);
  const matchesPreset = presets.some(([, low, high]) => settings.minRating === low && settings.maxRating === high);
  const custom = !!ui.customRange || !matchesPreset;
  const customButton = rangeButton(custom, 'Custom', '', () => {
    ui.customRange = true;
    panel.render();
  });
  const customSegment = custom
    ? el('span', { class: 'oc-range-seg__custom', role: 'group', 'aria-label': 'Custom rating range' }, [
        customButton,
        ratingPicker('Lowest rating', settings.minRating, 'range-min', (low) => {
          ui.customRange = true;
          void panel.save({ minRating: low, maxRating: Math.max(low, panel.settings.maxRating) });
        }),
        el('span', { class: 'oc-range-seg__to', 'aria-hidden': 'true' }, 'to'),
        ratingPicker('Highest rating', settings.maxRating, 'range-max', (high) => {
          ui.customRange = true;
          void panel.save({ maxRating: high, minRating: Math.min(high, panel.settings.minRating) });
        }),
      ])
    : customButton;
  if (custom) customButton.classList.add('oc-seg-btn');
  const range = el(
    'div',
    { class: 'oc-segmented oc-segmented--sm oc-range-seg', role: 'group', 'aria-label': 'Rating range' },
    [
      ...presets.map(([label, low, high, hint]) =>
        rangeButton(!custom && settings.minRating === low && settings.maxRating === high, label, hint, () => {
          ui.customRange = false;
          void panel.save({ minRating: low, maxRating: high });
        }),
      ),
      customSegment,
    ],
  );
  range.querySelectorAll('button').forEach((button, i) => {
    button.dataset.focusKey = `range-${i}`;
  });
  return [range];
}

/** The Unrated switch of the Solved by rating title row, with the count of unrated solves. */
export function unratedSwitch(panel: ProfilePanel): HTMLElement {
  const unratedCount = panel.data.sum?.problems.filter((p) => p.solvedAt && !p.rating).length ?? 0;
  const label = toggle(
    `Unrated ${unratedCount}`,
    panel.settings.showUnrated,
    (on) => void panel.save({ showUnrated: on }),
  );
  label.querySelector('input')?.setAttribute('data-focus-key', 'unrated');
  return label;
}

/** The switch that marks the signed-in user's solves on another user's bars; null on the own profile and signed out. */
export function showMineSwitch(panel: ProfilePanel): HTMLElement | null {
  if (panel.viewingSelf || !panel.signedInHandle) return null;
  const label = toggle('Show mine', !!panel.ui.showMine, (on) => {
    count('profile.compare');
    panel.ui.showMine = on;
    panel.render();
  });
  label.querySelector('input')?.setAttribute('data-focus-key', 'show-mine');
  return label;
}
