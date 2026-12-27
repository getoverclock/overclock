import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { themeRankColors } from '@/platforms/codeforces/ranks';
import { derivedColor, type PaletteTheme } from '@/themes/theme-model';
import {
  appearanceMode,
  findPaletteTheme,
  keptThemeId,
  settingsForAppearanceMode,
  settingsForKeptTheme,
  type ThemeChoice,
  themesOfKind,
} from '@/themes/themes';

/**
 * CSS that gives each card's small page the roles of its own theme, so every card draws from the theme data with
 * CSS variables and no colors live in a stylesheet. Classic's card takes its colors from `tokens.css`.
 */
export function themeCardStylesheet(themes: readonly PaletteTheme[]): string {
  return themes
    .map((theme) => {
      const ranks = themeRankColors(theme);
      const roles = {
        'color-scheme': theme.kind,
        '--site-bg': theme.colors.bg,
        '--site-surface': theme.colors.surface,
        '--site-surface-2': derivedColor(theme, 'surface2'),
        '--site-text': theme.colors.text,
        '--site-text-3': theme.colors.text3,
        '--site-line': theme.colors.line,
        '--site-accent': theme.colors.accent,
        '--rank-red': ranks.red.srgb,
        '--rank-blue': ranks.blue.srgb,
      };
      const body = Object.entries(roles)
        .map(([name, value]) => `${name}: ${value};`)
        .join(' ');
      return `.oc-theme-card__page[data-theme='${theme.id}'] { ${body} }`;
    })
    .join('\n');
}

/** A schematic page in the theme `id`: a top bar, a title, text lines, an accent button and two rank colors. */
function smallPage(id: string): HTMLElement {
  return el('span', { class: 'oc-theme-card__page', 'data-theme': id }, [
    el('span', { class: 'oc-theme-card__bar' }, el('span', { class: 'oc-theme-card__site' })),
    el('span', { class: 'oc-theme-card__title' }),
    el('span', { class: 'oc-theme-card__line' }),
    el('span', { class: 'oc-theme-card__line oc-theme-card__line--short' }),
    el('span', { class: 'oc-theme-card__foot' }, [
      el('span', { class: 'oc-theme-card__button' }),
      el('span', { class: 'oc-theme-card__rank', 'data-rank': 'red' }),
      el('span', { class: 'oc-theme-card__rank', 'data-rank': 'blue' }),
    ]),
  ]);
}

function card(choice: string, name: string, pressed: boolean, pages: HTMLElement[], note = ''): HTMLElement {
  return el(
    'button',
    {
      type: 'button',
      class: 'oc-theme-card',
      'data-choice': choice,
      'aria-pressed': String(pressed),
      tabindex: pressed ? 0 : -1,
    },
    [
      el('span', { class: 'oc-theme-card__preview', 'aria-hidden': 'true' }, pages),
      el('span', { class: 'oc-theme-card__name' }, name),
      note ? el('span', { class: 'oc-theme-card__note' }, note) : null,
    ],
  );
}

/** The settings a click on the card `choice` saves: Classic, Match system, or one palette theme. */
function choiceForCard(cardChoice: string, choice: ThemeChoice): ThemeChoice {
  if (cardChoice === 'classic') return settingsForAppearanceMode('classic', choice);
  if (cardChoice === 'auto') return settingsForAppearanceMode('system', choice);
  return settingsForKeptTheme(cardChoice, choice);
}

/**
 * The theme picker of the settings panel: Classic and Match system, then a card per light and dark theme. A click
 * on a card saves through `choose`; the arrow keys move between cards, so the whole picker is one tab stop.
 */
export function themeCards(choice: ThemeChoice, choose: (next: ThemeChoice) => void): HTMLElement {
  const mode = appearanceMode(choice);
  const light = keptThemeId(choice, 'light');
  const dark = keptThemeId(choice, 'dark');
  const nameOf = (id: string): string => findPaletteTheme(id)?.name ?? id;
  const grid = (label: string, cards: HTMLElement[]): HTMLElement[] => [
    el('h3', { class: 'oc-theme-cards__group' }, label),
    el('div', { class: 'oc-theme-cards', role: 'group', 'aria-label': label }, cards),
  ];
  const themeGrid = (kind: 'light' | 'dark', label: string): HTMLElement[] =>
    grid(
      label,
      themesOfKind(kind).map((theme) => {
        const systemNote = mode === 'system' && theme.id === (kind === 'light' ? light : dark);
        return card(
          theme.id,
          theme.name,
          mode !== 'system' && choice.theme === theme.id,
          [smallPage(theme.id)],
          systemNote ? `System ${kind}` : '',
        );
      }),
    );
  const root = el('div', { class: 'oc-theme-picker' }, [
    ...grid('Mode', [
      card('classic', 'Classic', mode === 'classic', [smallPage('classic')], 'Codeforces keeps its own look'),
      card(
        'auto',
        'Match system',
        mode === 'system',
        [smallPage(light), smallPage(dark)],
        `${nameOf(light)} or ${nameOf(dark)}, as the system is`,
      ),
    ]),
    ...themeGrid('light', 'Light'),
    ...themeGrid('dark', 'Dark'),
  ]);
  const cards = [...root.querySelectorAll<HTMLElement>('.oc-theme-card')];
  if (!cards.some((node) => node.tabIndex === 0) && cards[0]) cards[0].tabIndex = 0;
  root.addEventListener(
    'click',
    byUser((event) => {
      const picked = (event.target as Element).closest<HTMLElement>('.oc-theme-card');
      if (picked?.dataset.choice) choose(choiceForCard(picked.dataset.choice, choice));
    }),
  );
  root.addEventListener('keydown', (event) => {
    const at = cards.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    const row = cards.filter((node) => node.parentElement === cards[at]?.parentElement);
    const columns = row.filter((node) => node.offsetTop === row[0]?.offsetTop).length || 1;
    const to = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      ArrowDown: at + columns,
      ArrowUp: at - columns,
      Home: 0,
      End: cards.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = cards[Math.max(0, Math.min(cards.length - 1, to))];
    if (!next) return;
    for (const node of cards) node.tabIndex = node === next ? 0 : -1;
    next.focus();
  });
  return root;
}
