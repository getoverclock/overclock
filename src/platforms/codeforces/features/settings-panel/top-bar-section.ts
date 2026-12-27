import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { settingsSection, switchRow } from '@/platforms/codeforces/settings-ui/settings-sections';
import { TOP_BAR_ROWS } from '@/platforms/codeforces/settings-ui/top-bar-names';
import { REORDER_ICON } from '@/platforms/codeforces/ui/bar-parts';
import { barPreview, type PreviewSources, tabLightPreview } from '@/platforms/codeforces/ui/bar-preview';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import type { RatingDisplay } from '@/settings/settings';
import {
  BAR_STYLE_GROUPS,
  BAR_STYLES,
  type BarOption,
  type BarStyle,
  DEFAULT_TOP_BAR,
  findBarStyle,
  isDefaultTopBar,
  TAB_LIGHTS,
  type TabLight,
  type TopBarSettings,
} from '@/themes/bar-styles';
import { choicesOf } from '@/themes/choices';

const LABELS: readonly (readonly [TopBarSettings['labels'], string])[] = [
  ['auto', 'Auto'],
  ['text', 'Text'],
  ['icons', 'Icons'],
  ['both', 'Both'],
];
const STICKY: readonly (readonly [TopBarSettings['sticky'], string])[] = [
  ['tall', 'On tall windows'],
  ['always', 'Always'],
  ['never', 'Never'],
];
const STICKY_HINTS: Readonly<Record<TopBarSettings['sticky'], string>> = {
  tall: 'On problems, on a laptop and in full screen it scrolls away with the page, so you see more.',
  always: 'It stays while the page scrolls.',
  never: 'It scrolls away with the page.',
};
const ACCENTS: readonly (readonly [TopBarSettings['accent'], string])[] = [
  ['theme', 'Theme'],
  ['neutral', 'Neutral'],
];

export interface TopBarSectionOptions {
  readonly topBar: TopBarSettings;
  /** The choice from before the panel opened, which Undo brings back. */
  readonly opened: TopBarSettings;
  /** False in Classic, which keeps Codeforces' own header. */
  readonly drawn: boolean;
  /** Where the site shows the user's rating; the bar's own rating option works only while it is shown. */
  readonly ratingDisplay: RatingDisplay;
  /** The parts of the page's bar that the previews copy. */
  readonly sources: PreviewSources;
  /** The row of the home mark, which stays the same element while the panel is open. */
  readonly homeMark: HTMLElement;
  readonly save: (next: TopBarSettings) => void;
  /** Opens the editor of the tabs; null on a page without Codeforces' menu. */
  readonly editTabs: (() => void) | null;
}

function styleCard(style: BarStyle, picked: boolean, light: TabLight, sources: PreviewSources): HTMLElement {
  return el('div', { class: 'oc-bar-card' }, [
    el('div', { class: 'oc-bar-card__preview' }, barPreview(style.id, light, sources)),
    el(
      'button',
      {
        type: 'button',
        class: 'oc-bar-card__pick',
        'data-bar-style': style.id,
        'aria-pressed': String(picked),
        tabindex: picked ? 0 : -1,
      },
      [
        el('span', { class: 'oc-bar-card__name' }, style.label),
        el('span', { class: 'oc-bar-card__note' }, `${style.bestFor}, ${String(style.height)} px tall`),
      ],
    ),
  ]);
}

/** A row with one choice out of a few. A style that refuses the option shows its reason and turns the row off. */
function choiceRow<T extends string>(
  label: string,
  hint: string,
  choices: readonly (readonly [T, string])[],
  current: T,
  refused: string | undefined,
  choose: (value: T) => void,
): HTMLElement {
  const buttons = choices.map(([value, name]) =>
    el(
      'button',
      {
        type: 'button',
        'data-value': value,
        'aria-pressed': String(value === current),
        disabled: refused ? true : null,
        onclick: byUser(() => {
          choose(value);
        }),
      },
      name,
    ),
  );
  return el('div', { class: 'oc-settings__row oc-settings__row--data' }, [
    el('span', {}, [el('span', { class: 'oc-settings__text' }, label), el('small', {}, refused ?? hint)]),
    el('div', { class: 'oc-segmented oc-segmented--sm', role: 'group', 'aria-label': label }, buttons),
  ]);
}

/** The lights, each as a piece of the bar in the picked style. A style with a mark of its own shows its reason alone. */
function lightRow(topBar: TopBarSettings, refused: string | undefined, choose: (light: TabLight) => void): HTMLElement {
  const picked = TAB_LIGHTS.find(({ id }) => id === topBar.light);
  const text = el('span', {}, [
    el('span', { class: 'oc-settings__text' }, TOP_BAR_ROWS.light),
    el('small', {}, refused ?? picked?.hint),
  ]);
  if (refused) return el('div', { class: 'oc-settings__row oc-settings__row--data' }, text);
  const picks = TAB_LIGHTS.map(({ id, label }) =>
    el(
      'button',
      {
        type: 'button',
        class: 'oc-light',
        'data-value': id,
        'aria-pressed': String(id === topBar.light),
        tabindex: id === topBar.light ? 0 : -1,
        onclick: byUser(() => {
          if (id !== topBar.light) choose(id);
        }),
      },
      [
        el('span', { class: 'oc-light__preview' }, tabLightPreview(topBar.style, id)),
        el('span', { class: 'oc-light__name' }, label),
      ],
    ),
  );
  const lights = el('div', { class: 'oc-lights', role: 'group', 'aria-label': TOP_BAR_ROWS.light }, picks);
  lights.addEventListener('keydown', moveWithArrows(picks));
  return el('div', { class: 'oc-settings__row oc-settings__row--data oc-lights-row' }, [text, lights]);
}

/** The arrow keys, Home and End move between the cards, so the picker is one tab stop. */
function moveWithArrows(picks: readonly HTMLElement[]): (event: KeyboardEvent) => void {
  return (event) => {
    const at = picks.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    const to = {
      ArrowDown: at + 1,
      ArrowRight: at + 1,
      ArrowUp: at - 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: picks.length - 1,
    }[event.key];
    const next = to === undefined ? undefined : picks[to];
    if (!next) return;
    event.preventDefault();
    for (const pick of picks) pick.tabIndex = pick === next ? 0 : -1;
    next.focus();
  };
}

function actionButton(label: string | readonly Node[], hidden: boolean, run: () => void): HTMLElement {
  const button = el(
    'button',
    { type: 'button', class: 'oc-button oc-button--ghost oc-button--sm', onclick: byUser(run) },
    label,
  );
  button.hidden = hidden;
  return button;
}

/**
 * The Top bar group of Customize Overclock: the options, a card with a live preview per style of `BAR_STYLES` once
 * there are two to choose from, then the home mark, whose grid opens downwards and moves no other row. It reads
 * everything it shows from that list, so a new style needs no change here, and the options stay at the top however long
 * the list of cards grows.
 */
export function topBarSection(options: TopBarSectionOptions): HTMLElement {
  const { topBar, opened, drawn, ratingDisplay, sources, homeMark, save, editTabs } = options;
  if (!drawn) {
    return settingsSection(
      'Top bar',
      el(
        'p',
        { class: 'oc-bar-note' },
        "Classic keeps Codeforces' own header. Pick a Light or Dark theme to choose a top bar.",
      ),
    );
  }
  const set = (patch: Partial<TopBarSettings>): void => {
    save({ ...topBar, ...patch });
  };
  const style = findBarStyle(topBar.style);
  const refusal = (option: BarOption): string | undefined => style.refuses?.[option];
  // Off in every style, an option is no choice: no other style could turn its row on.
  const isTaken = (option: BarOption): boolean =>
    (BAR_STYLES as readonly BarStyle[]).some(({ refuses }) => !refuses?.[option]);
  const changed = JSON.stringify(topBar) !== JSON.stringify(opened);

  const groups = BAR_STYLE_GROUPS.flatMap(({ id, label }) => {
    const styles = choicesOf<BarStyle>(BAR_STYLES).filter((row) => row.group === id);
    if (styles.length === 0) return [];
    const cards = styles.map((row) => styleCard(row, row.id === topBar.style, topBar.light, sources));
    return [
      el('h3', { class: 'oc-theme-cards__group' }, label),
      el('div', { class: 'oc-bar-cards', role: 'group', 'aria-label': `Top bar, ${label}` }, cards),
    ];
  });
  const picker = el('div', { class: 'oc-bar-picker' }, groups);
  const picks = [...picker.querySelectorAll<HTMLElement>('.oc-bar-card__pick')];
  picker.addEventListener('keydown', moveWithArrows(picks));
  picker.addEventListener(
    'click',
    byUser((event) => {
      const picked = (event.target as Element).closest<HTMLElement>('.oc-bar-card__pick')?.dataset.barStyle;
      if (picked && picked !== topBar.style) set({ style: findBarStyle(picked).id });
    }),
  );

  const labelsHint =
    topBar.labels === 'both' ? 'Icon and name on every tab, so fewer tabs fit.' : 'Auto shows the names.';
  const ratingRefusal = {
    shown: undefined,
    color: 'Problem ratings show a colour in place of numbers, so your rating does too.',
    hidden: 'Problem ratings are Hidden, so your rating is too.',
  }[ratingDisplay];

  return settingsSection(
    'Top bar',
    choiceRow(TOP_BAR_ROWS.labels, labelsHint, LABELS, topBar.labels, refusal('labels'), (labels) => {
      set({ labels });
    }),
    switchRow(
      'My rating in the bar',
      ratingRefusal ?? 'Your rating beside your picture.',
      topBar.rating,
      (rating) => {
        set({ rating });
      },
      ratingRefusal !== undefined,
    ),
    choiceRow(TOP_BAR_ROWS.sticky, STICKY_HINTS[topBar.sticky], STICKY, topBar.sticky, refusal('sticky'), (sticky) => {
      set({ sticky });
    }),
    lightRow(topBar, refusal('light'), (light) => {
      set({ light });
    }),
    ...(isTaken('accent')
      ? [
          choiceRow(
            TOP_BAR_ROWS.accent,
            'Neutral uses the text colour in place of the accent.',
            ACCENTS,
            topBar.accent,
            refusal('accent'),
            (accent) => {
              set({ accent });
            },
          ),
        ]
      : []),
    el('div', { class: 'oc-settings__actions oc-bar-actions' }, [
      ...(editTabs
        ? [actionButton([lineIcon(REORDER_ICON, 16), document.createTextNode('Customize tabs')], false, editTabs)]
        : []),
      actionButton('Undo', !changed, () => {
        save(opened);
      }),
      actionButton('Reset top bar', isDefaultTopBar(topBar), () => {
        save({ ...DEFAULT_TOP_BAR });
      }),
    ]),
    ...(groups.length > 0 ? [picker] : []),
    homeMark,
  );
}
