import { el, type ElementAttributes } from '@/core/dom/create-element';
import type { PreviewTarget } from '@/core/dom/live-preview';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';
import { type HandleUser, renderUserHandleText } from '@/platforms/codeforces/components/user-handle/user-handle';
import { drawPicture } from '@/platforms/codeforces/pictures/draw-picture';
import { rankColor } from '@/platforms/codeforces/ranks';
import type { GroupSection } from '@/platforms/codeforces/ratings/organizations';
import { hintedKeys } from '@/platforms/codeforces/shortcut-keys';
import { monogramLetters } from '@/platforms/codeforces/skin/adapters/ratings/ratings-filter-bar';
import { HIDDEN_RATING_READ_ONLY_TITLE, hiddenRatingLabel } from '@/platforms/codeforces/ui/hidden-rating';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { ratingDisplayOf, ratingLevelChip } from '@/platforms/codeforces/ui/rating-level';
import type { RatingDisplay, Settings } from '@/settings/settings';

import { startsIn } from './next-contest';
import type { RevealQuestion } from './reveal-question';
import { colourOf, iconOfRow } from './row-icons';
import { kindInfo, type SearchKind } from './search-kinds';

/** One row of the palette list: a link, an action, or an information line (`info`). */
export interface PaletteItem {
  /** Decides the group heading, see {@link groupOf}. */
  readonly kind: string;
  readonly title: string;
  /** What the row is called when its title also says a state: "Practice timer" for "Practice timer: on". */
  readonly name?: string;
  /** Other full names of the row, in lower case: typing one finds the row as its title does. */
  readonly aliases?: readonly string[];
  /** Extra words that find the row. */
  readonly keywords?: string;
  /** A sentence about the row that is searched after ">" only. */
  readonly help?: string;
  /** The row shows only once a text matches it, never in the empty palette. */
  readonly typedOnly?: boolean;
  /** The setting the row changes. */
  readonly setting?: string;
  /** A row for a person: the title is drawn as their handle, with the friend star. */
  readonly user?: HandleUser;
  readonly sub?: string;
  /** Information rows are shown but cannot be selected. */
  readonly info?: boolean;
  readonly href?: string | null;
  /** Opened instead of `href` with Shift held. */
  readonly shiftHref?: string;
  /** Opened instead of `href` with Alt held. */
  readonly altHref?: string;
  readonly run?: () => void;
  /** Asked before `run`, for a command that shows something the user hid. */
  readonly asks?: RevealQuestion;
  /** Runs when the keyboard selection lands on the item, such as a sound pack playing a sample. */
  readonly audition?: () => void;
  /** Keeps the palette open after `run`. */
  readonly stay?: boolean;
  readonly rating?: number;
  readonly solved?: boolean;
  readonly tried?: boolean;
  readonly done?: boolean;
  /** How many people solved the problem. */
  readonly count?: number;
  readonly tags?: readonly string[] | null;
  /** Keycaps shown instead of the subtitle. */
  readonly keys?: readonly string[];
  readonly example?: string;
  /** Contest start in Unix seconds, shown as a live countdown. */
  readonly start?: number;
  /** A row of keycaps only. */
  readonly hint?: boolean;
  /** A footnote row. */
  readonly note?: string;
  /** A theme row: the theme id it stands for. */
  readonly themeId?: string;
  /** Shown live on the page while the row is selected; kept when chosen, undone on Escape. */
  readonly preview?: PreviewTarget;
  /** A theme row: the theme's own colors, drawn as its swatch. */
  readonly swatch?: ThemeSwatchColors;
  /** A mode row (Match system, Classic): the icon that takes the swatch's place. */
  readonly modeIcon?: 'system' | 'classic';
  /** A theme or mode row the saved choice uses now; it shows the check. */
  readonly kept?: boolean;
  /** A person row: picture, real name and rating beside the handle in `user`. */
  readonly person?: { readonly name: string; readonly rating: number; readonly picture?: string };
  /** An organization row: the file of its logo, country flag and how many people it has on Codeforces. */
  readonly organization?: {
    readonly logo: string | null;
    readonly flag: string | null;
    readonly people: number;
    readonly isCompany?: boolean;
  };
  /** A group of organizations: what it holds, and the logos of its members that work as a small symbol, most people first. */
  readonly members?: { readonly section: GroupSection; readonly logos: readonly string[] };
  /** A person row without the details of the last day, which the open palette asks for. */
  readonly needsDetails?: boolean;
  /** A heading of its own instead of the one of the kind, such as "Close matches". */
  readonly group?: string | undefined;
  /** What the row is, in a search: its colour, and what "only this kind" lists. */
  readonly of?: SearchKind;
  /** On the first row of a group: how many match in all, and the text that lists them. */
  readonly more?: { readonly total: number; readonly query: string };
  /** The one row a search puts above every group, drawn larger. */
  readonly isBest?: boolean;
  /** The other name that found the row, shown when the title does not hold what was typed. */
  readonly foundBy?: string;
  /** A switch: whether it is on, and what to save to turn it over. */
  readonly isOn?: boolean;
  readonly turnedOver?: Partial<Settings>;
  /** What a setting is set to now. */
  readonly value?: string;
  /** The choices of a setting, for the list its row opens. */
  readonly choices?: readonly PaletteItem[];
  /** One choice in the list of a setting. */
  readonly isChoice?: boolean;
  /** One choice of a setting, found by its own name. */
  readonly isOption?: boolean;
  /** A row of the search that the list after ">" leaves out, because it has a command per choice. */
  readonly searchOnly?: boolean;
  readonly isTheme?: boolean;
  /** The row opens Customize Overclock. */
  readonly opensSettings?: boolean;
  /** What the row does cannot be undone at once, so a search never puts it under Enter. */
  readonly isUnsafe?: boolean;
  /** The flag of a country, or of the country of a city. */
  readonly flag?: string | undefined;
  readonly people?: number;
  /** The row opens something and changes nothing, so a search may put it first. */
  readonly opens?: boolean;
  /** Offered because nothing was found, so rows that are found later take the selection from it. */
  readonly isFallback?: boolean;
  /** A row whose dot spins while its answer loads. */
  readonly loading?: boolean;
}

/** The four colors of a theme that its swatch shows. */
export interface ThemeSwatchColors {
  readonly bg: string;
  readonly text: string;
  readonly accent: string;
  readonly surface: string;
  readonly line: string;
}

const GROUPS: Readonly<Record<string, string>> = {
  Problem: 'Problems',
  Contest: 'Contests',
  Standings: 'Contests',
  Friends: 'Contests',
  Profile: 'People',
  Organization: 'Organizations',
  Country: 'Places',
  City: 'Places',
  Search: 'Search',
  Note: 'Your notes',
  Command: 'Actions',
  Setting: 'Overclock settings',
  Filter: 'Problems',
  Problemset: 'Actions',
  Upsolve: 'Upsolve queue',
  Today: "Today's plan",
  Virtual: 'Virtual contests',
  'Next contest': 'Next contest',
};

/** Words shown as plain text between keycaps. */
const PLAIN_KEY_WORDS = new Set(['or', 'and', 'problems', 'standings', 'friends']);

/** The group heading an item is listed under. */
export function groupOf(item: PaletteItem): string {
  return item.group ?? GROUPS[item.kind] ?? item.kind;
}

/** A solve count such as "×950" or "×12.3k". */
export function formatSolveCount(n: number): string {
  return n >= 1000 ? `×${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `×${n}`;
}

/** True for a problem or contest id such as 2297B, 1915F1 or #1915, the only meta text set in monospace. */
export function isCodeforcesId(text: string): boolean {
  return /^#?\d+(?:[A-Z]\d*)?$/.test(text);
}

const MODE_ICON_PATHS = {
  system: ['M4 5h16v11H4z', 'M9 20h6', 'M12 16v4'],
  classic: ['M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z', 'M5 17a3 3 0 0 1 3-3h11'],
} as const;

/** A theme row: swatch or mode icon, name, state text and the check of the kept theme. */
function themeRow(item: PaletteItem, index: number, isActive: boolean, rowEvents: ElementAttributes): HTMLElement {
  const { swatch } = item;
  const keptCheck = lineIcon(['m5 12 5 5 9-10']);
  keptCheck.classList.add('oc-theme__check');
  return el(
    'a',
    {
      class: 'oc-palette__item oc-theme' + (isActive ? ' is-active' : ''),
      role: 'option',
      id: `oc-palette-item-${index}`,
      'aria-selected': item.kept ? 'true' : 'false',
      ...rowEvents,
    },
    [
      swatch
        ? el(
            'span',
            {
              class: 'oc-swatch',
              'aria-hidden': 'true',
              style: {
                '--oc-swatch-bg': swatch.bg,
                '--oc-swatch-text': swatch.text,
                '--oc-swatch-accent': swatch.accent,
                '--oc-swatch-surface': swatch.surface,
                '--oc-swatch-line': swatch.line,
              },
            },
            [el('i'), el('i')],
          )
        : el('span', { class: 'oc-theme__glyph' }, lineIcon(MODE_ICON_PATHS[item.modeIcon ?? 'system'])),
      el('span', { class: 'oc-theme__name' }, item.title),
      el('span', { class: 'oc-palette__meta' }, isActive && !item.kept ? 'Previewing' : (item.sub ?? '')),
      keptCheck,
    ],
  );
}

function tilePicture(src: string): HTMLElement {
  return el('img', {
    src,
    alt: '',
    loading: 'lazy',
    decoding: 'async',
    onerror: (event: Event) => {
      (event.currentTarget as HTMLElement).remove();
    },
  });
}

/** A square picture over a monogram, so a picture that never loads leaves the letters. */
function pictureTile(letters: string, picture: string | null | undefined, className: string): HTMLElement {
  return el('span', { class: `oc-pic ${className}`, 'data-letters': letters, 'aria-hidden': 'true' }, [
    picture ? tilePicture(picture) : null,
  ]);
}

function logoTile(letters: string, logo: string | null): HTMLElement {
  const tile = pictureTile(letters, null, 'oc-palette__tile is-logo');
  if (logo) {
    drawPicture(tile, 'logos', logo, (src) => {
      tile.append(tilePicture(src));
    });
  }
  return tile;
}

const MOST_GROUP_LOGOS = 4;
/** One logo says a company, not a group. */
const LEAST_GROUP_LOGOS = 2;

function groupLogosTile(logos: readonly string[]): HTMLElement {
  return el(
    'span',
    { class: 'oc-palette__tile is-logos', 'aria-hidden': 'true' },
    logos.slice(0, MOST_GROUP_LOGOS).map((logo) => {
      const place = el('span');
      drawPicture(place, 'logos', logo, (src) => {
        place.append(tilePicture(src));
      });
      return place;
    }),
  );
}

/** The letter of a problem in the colour of its state, as the problem lists draw it. */
function problemTile({ sub = '', solved, tried, title }: PaletteItem): HTMLElement | null {
  const letter = /^\d+([A-Z]\d*)/.exec(sub)?.[1];
  if (!letter) return null;
  return el(
    'span',
    {
      class: `oc-palette__tile is-letter${solved ? ' is-solved' : tried ? ' is-tried' : ''}`,
      role: 'img',
      'aria-label': solved ? `${title}: solved` : tried ? `${title}: tried, not solved` : sub,
      title: solved ? 'Solved' : tried ? 'Tried, not solved' : null,
    },
    letter,
  );
}

/** What stands before the title of every row, so the eye knows what the row is before it reads. */
function leadingTile(item: PaletteItem): HTMLElement {
  if (item.person)
    return pictureTile(item.title.charAt(0).toUpperCase(), item.person.picture, 'oc-palette__tile is-person');
  if (item.organization && (item.organization.logo || !item.organization.isCompany))
    return logoTile(monogramLetters(item.title), item.organization.logo);
  if (item.members?.section === 'companies' && item.members.logos.length >= LEAST_GROUP_LOGOS)
    return groupLogosTile(item.members.logos);
  if (item.flag)
    return el('span', { class: 'oc-palette__tile is-flag', 'aria-hidden': 'true' }, [
      el('img', { src: item.flag, alt: '', decoding: 'async' }),
    ]);
  if (item.loading)
    return el('span', { class: 'oc-palette__tile', 'aria-hidden': 'true' }, el('i', { class: 'oc-palette__spinner' }));
  if (item.rating !== undefined || item.kind === 'Problem') {
    const tile = problemTile(item);
    if (tile) return tile;
  }
  return el('span', { class: 'oc-palette__tile', 'aria-hidden': 'true' }, lineIcon(iconOfRow(item), 16));
}

/** The title with the typed letters marked, at the start of a word when one starts with them. */
function markedTitle(title: string, typed: readonly string[]): (string | HTMLElement)[] {
  const lower = title.toLowerCase();
  if (typed.length === 0 || lower.length !== title.length) return [title];
  const spans: [from: number, to: number][] = [];
  for (const word of typed) {
    let at = lower.indexOf(word);
    for (let next = at; next >= 0; next = lower.indexOf(word, next + 1)) {
      if (next > 0 && /[\p{L}\p{N}]/u.test(lower[next - 1] ?? '')) continue;
      at = next;
      break;
    }
    if (at >= 0) spans.push([at, at + word.length]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const parts: (string | HTMLElement)[] = [];
  let end = 0;
  for (const [from, to] of spans) {
    if (from < end) continue;
    if (from > end) parts.push(title.slice(end, from));
    parts.push(el('mark', { class: 'oc-palette__mark' }, title.slice(from, to)));
    end = to;
  }
  parts.push(title.slice(end));
  return parts;
}

function keycaps(keys: readonly string[]): HTMLElement {
  return el(
    'span',
    { class: 'oc-palette__keys' },
    keys.map((k) =>
      PLAIN_KEY_WORDS.has(k)
        ? el('span', {}, k)
        : el('kbd', { class: k === "'" ? 'oc-kbd oc-kbd-quote' : 'oc-kbd' }, k),
    ),
  );
}

export interface ListOptions {
  readonly items: readonly PaletteItem[];
  /** How many of the items to draw, from the first. */
  readonly limit?: number;
  readonly active: number;
  readonly settings: Pick<Settings, 'ratingDisplay' | 'revealAfterSolve'>;
  /** The typed text, whose letters are marked in the titles. */
  readonly typed?: string;
  readonly onHover: (index: number) => void;
  readonly onChoose: (item: PaletteItem, newTab: boolean) => void;
  /** Types the text of "Show all" of a group. */
  readonly onShowAll?: (query: string) => void;
}

function ratingMeta(rating: number, display: RatingDisplay): HTMLElement {
  if (display === 'shown')
    return el('span', { class: 'oc-palette__rating', style: { color: rankColor(rating) } }, rating);
  if (display === 'color') return ratingLevelChip(rating);
  return el(
    'span',
    { class: 'oc-palette__rating is-hidden', title: HIDDEN_RATING_READ_ONLY_TITLE },
    hiddenRatingLabel(),
  );
}

const CHEVRON = ['m9 6 6 6-6 6'];
const CHECK = ['m5 12 5 5 9-10'];
const people = (count: number): string => `${count.toLocaleString('en-US')} people`;

/** The words that stand beside the title. A problem id goes there in every row, a sentence only where there is room. */
function detailOf(item: PaletteItem): string | null {
  if (item.person) return item.person.name;
  if ((item.keys && (item.info || hintedKeys(item.keys))) || item.example) return null;
  if (item.isOn !== undefined && item.of && item.help) return item.help;
  return item.sub ?? null;
}

/** The right end of a row: its keys, its countdown, its state or its numbers. */
function metaOf(item: PaletteItem, settings: ListOptions['settings']): (HTMLElement | SVGSVGElement | string)[] {
  const parts: (HTMLElement | SVGSVGElement | string)[] = [];
  const { person, organization } = item;
  if (person) {
    if (item.sub) parts.push(el('span', { class: 'oc-person__source' }, item.sub));
    if (person.rating)
      parts.push(
        el('span', { class: 'oc-palette__rating', style: { color: rankColor(person.rating) } }, person.rating),
      );
    return parts;
  }
  const keys = item.keys && (item.info ? item.keys : hintedKeys(item.keys));
  if (keys) parts.push(keycaps(keys));
  if (item.example) parts.push(el('code', { class: 'oc-palette__example' }, item.example));
  if (item.start) {
    parts.push(
      el('span', { class: 'oc-palette__when' }, [
        el('span', { 'data-start': item.start }, startsIn(item.start)),
        item.sub ? el('span', { class: 'oc-palette__cta' }, item.sub) : null,
      ]),
    );
  }
  if (item.count) {
    parts.push(
      el(
        'span',
        { class: 'oc-palette__count', title: `${item.count.toLocaleString()} people solved it` },
        formatSolveCount(item.count),
      ),
    );
  }
  if (organization) {
    if (organization.flag)
      parts.push(
        el('img', { class: 'oc-person__flag', src: organization.flag, alt: '', loading: 'lazy', decoding: 'async' }),
      );
    if (organization.people) parts.push(people(organization.people));
  }
  if (item.people) parts.push(people(item.people));
  if (item.rating && item.kind !== 'Filter')
    parts.push(ratingMeta(item.rating, ratingDisplayOf(settings, !!item.solved)));
  if (item.value) parts.push(el('span', { class: 'oc-palette__value' }, item.value));
  if (item.isOn !== undefined && item.of)
    parts.push(el('span', { class: `oc-palette__switch${item.isOn ? ' is-on' : ''}`, 'aria-hidden': 'true' }, el('i')));
  if (item.kept) parts.push(lineIcon(CHECK, 16));
  if (item.stay && item.opens) parts.push(lineIcon(CHEVRON, 14));
  return parts;
}

/** What a switch is called in a search, where its state is drawn: "Practice timer", not "Practice timer: on". */
const titleOf = (item: PaletteItem): string =>
  !item.of ? item.title : item.isOn !== undefined && item.name ? item.name : item.title.replace(/\u2026$/, '');

function rowNode(
  item: PaletteItem,
  index: number,
  isActive: boolean,
  typed: readonly string[],
  settings: ListOptions['settings'],
  rowEvents: ElementAttributes,
): HTMLElement {
  const detail = detailOf(item);
  const isShownAtEnd = item.start !== undefined;
  const classes = [
    'oc-palette__item',
    isActive && 'is-active',
    item.info && 'is-info',
    item.done && 'is-done',
    item.isBest && 'is-best',
  ];
  return el(
    item.info ? 'div' : 'a',
    {
      class: classes.filter(Boolean).join(' '),
      'data-kind': colourOf(item),
      href: item.href ?? null,
      role: item.info ? 'presentation' : 'option',
      id: `oc-palette-item-${String(index)}`,
      'aria-selected': isActive ? 'true' : 'false',
      'aria-label': item.isOn !== undefined && item.of ? `${titleOf(item)}, ${item.isOn ? 'on' : 'off'}` : null,
      ...rowEvents,
    },
    [
      leadingTile(item),
      el('span', { class: 'oc-palette__text' }, [
        el(
          'span',
          { class: 'oc-palette__title' },
          item.user ? renderUserHandleText(item.user) : markedTitle(titleOf(item), item.info ? [] : typed),
        ),
        detail && !isShownAtEnd
          ? isCodeforcesId(detail)
            ? keepUntranslated(el('span', { class: 'oc-palette__detail oc-palette__id' }, detail))
            : el('span', { class: 'oc-palette__detail' }, detail)
          : null,
        item.foundBy ? el('span', { class: 'oc-palette__found' }, `\u201c${item.foundBy}\u201d`) : null,
        item.tags?.length ? el('span', { class: 'oc-palette__tags' }, item.tags.join(' \u00b7 ')) : null,
      ]),
      el('span', { class: 'oc-palette__meta' }, metaOf(item, settings)),
    ],
  );
}

function groupHeading(
  group: string,
  item: PaletteItem,
  onShowAll: ListOptions['onShowAll'],
  drawn: number,
): HTMLElement {
  const { more, of } = item;
  return el(
    'div',
    { class: 'oc-palette__group', role: 'presentation', 'data-kind': item.isBest ? null : (of ?? null) },
    [
      of && !item.isBest ? lineIcon(kindInfo(of).icon, 14) : null,
      el('span', {}, group),
      more && more.total > drawn && onShowAll
        ? el(
            'button',
            {
              class: 'oc-palette__all',
              type: 'button',
              tabindex: '-1',
              onclick: byUser((event: MouseEvent) => {
                event.preventDefault();
                onShowAll(more.query);
              }),
            },
            [`Show all ${more.total.toLocaleString('en-US')}`, lineIcon(CHEVRON, 12)],
          )
        : null,
    ],
  );
}

/** Builds the list rows with their group headings. */
export function renderItems({
  items,
  limit = items.length,
  active,
  settings,
  typed = '',
  onHover,
  onChoose,
  onShowAll,
}: ListOptions): HTMLElement[] {
  const nodes: HTMLElement[] = [];
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const rowsOfKind = new Map<string, number>();
  for (const { of, info } of items) if (of && !info) rowsOfKind.set(of, (rowsOfKind.get(of) ?? 0) + 1);
  let lastGroup: string | null = null;
  items.slice(0, limit).forEach((it, i) => {
    const group = groupOf(it);
    if (group !== lastGroup) {
      nodes.push(groupHeading(group, it, onShowAll, rowsOfKind.get(it.of ?? '') ?? 0));
      lastGroup = group;
    }
    if (it.hint) {
      nodes.push(el('div', { class: 'oc-palette__hint', role: 'presentation' }, keycaps(it.keys ?? [])));
      return;
    }
    if (it.note) {
      nodes.push(el('div', { class: 'oc-palette__note', role: 'presentation' }, it.note));
      return;
    }
    const rowEvents: ElementAttributes = it.info
      ? {}
      : {
          onmousemove: (event: MouseEvent) => {
            // A list redrawn under a still pointer sends a move too, and must not move the selection.
            if (event.movementX === 0 && event.movementY === 0) return;
            onHover(i);
          },
          onclick: byUser((event: MouseEvent) => {
            event.preventDefault();
            onChoose(it, event.metaKey || event.ctrlKey);
          }),
        };
    const isActive = i === active && !it.info;
    nodes.push(
      it.themeId ? themeRow(it, i, isActive, rowEvents) : rowNode(it, i, isActive, words, settings, rowEvents),
    );
  });
  return nodes;
}
