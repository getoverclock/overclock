import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import postcss from 'postcss';

import { CARD_VARIANTS } from '@/platforms/codeforces/profile-layout';
import { displayRankColors, rankTints } from '@/platforms/codeforces/ranks';
import { rankAt, readContest } from '@/platforms/codeforces/rating-graph/model';
import { contrast } from '@/themes/color';
import { PALETTE_THEMES } from '@/themes/palette-themes';

import { fillHero, mountHero } from './hero-card';
import { contestValues, type HeroRating, type HeroValues, type LateValues, readInlineContests } from './hero-values';
import { CARD_TABLE } from './variants';

// Local noon: the card names the day in the time zone of the machine.
const NOW = new Date(2026, 11, 22, 12);
const DAY_MS = 86_400_000;

const rated = (value: number): HeroRating => {
  const rank = rankAt(value);
  return { value, rank, title: rank.title };
};

const contest = (change: number, daysAgo: number, name = 'Lab Round 7') => ({
  id: 1,
  name,
  time: NOW.getTime() - daysAgo * DAY_MS,
  rating: 1424,
  change,
  place: 10,
  rated: true,
});

const LATE: LateValues = {
  contests: 31,
  change: contestValues([contest(42, 3) as never], NOW).change!,
  solved: { all: 738, year: 61, month: 9 },
  bestStreak: { all: 95, year: 12, month: 1 },
  currentStreak: 0,
};

const values = (patch: Partial<HeroValues> = {}): HeroValues => ({
  handle: 'lab_person',
  rankClass: 'user-cyan',
  realName: 'Lab Person',
  badges: [],
  photo: 'https://userpic.codeforces.org/1/title/a.jpg',
  rating: rated(1424),
  peak: rated(1650),
  hasContests: true,
  organization: { name: 'Lab University', href: '/ratings/organization/7' },
  place: {
    links: [
      { text: 'Pune', href: '/ratings/country/India/city/Pune' },
      { text: 'India', href: '/ratings/country/India' },
    ],
    flag: 'IN',
  },
  memberSince: { text: 'Nov 2020', exact: 'Nov/12/2020 18:31' },
  friends: 252,
  isOwn: false,
  contribution: 173,
  presence: { online: false, text: 'Seen 2 days ago', exact: 'Dec/20/2026 01:15' },
  late: { ...LATE },
  ...patch,
});

function mount(patch: Partial<HeroValues> = {}, variant: (typeof CARD_VARIANTS)[number] = 'standard') {
  document.body.innerHTML = '<div id="native"></div>';
  const place = document.querySelector('#native');
  if (!place) throw new Error('missing place');
  const actions = document.createElement('div');
  actions.innerHTML = '<button type="button">More</button>';
  const card = mountHero(place, values(patch), actions, variant);
  const hero = (): HTMLElement => {
    const node = document.querySelector<HTMLElement>('#oc-profile-hero');
    if (!node) throw new Error('missing card');
    return node;
  };
  return { card, hero, actions, text: () => hero().textContent.replace(/\u00a0/g, ' ') };
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))),
  );
});

it('has one card for each saved choice', () => {
  expect(CARD_TABLE.map(({ id }) => id)).toEqual([...CARD_VARIANTS]);
});

describe.each(CARD_VARIANTS)('the %s card', (variant) => {
  it('shows who, the rating, the rank, the last change and the numbers of a rated user', () => {
    const { hero, text } = mount({}, variant);
    expect(hero().dataset).toMatchObject({ ocPc: variant, ocRank: 'cyan', ocBand: 'specialist' });
    expect(hero().querySelector('h1')?.textContent).toBe('lab_person');
    expect(hero().querySelector('.oc-rank-hero-rating')?.textContent).toBe('1424');
    for (const fact of ['Specialist', '1650', '176', 'Lab University', '738', '31']) expect(text()).toContain(fact);
    const box = hero().querySelector<HTMLElement>('[data-oc-change-box]');
    expect([...(box?.children ?? [])].map((node) => node.textContent)).toEqual(['+42', '3 d ago']);
    expect(box?.dataset.ocTone).toBe('up');
    expect(box?.title).toBe('Last rated contest: +42 on 19 Dec 2026, Lab Round 7');
    expect(hero().querySelector('.oc-profile-hero-flag')?.getAttribute('src')).toContain('/flags/IN.svg');
  });

  it('never shows a rating of 0, a change or a contest count to a user without a rating', () => {
    const { hero, text } = mount(
      { rating: null, peak: null, hasContests: false, contribution: 0, late: { ...LATE, currentStreak: 4 } },
      variant,
    );
    expect(text()).toContain('Unrated');
    expect(text()).not.toMatch(/(^|[^\d])0([^\d]|$)/);
    expect(hero().querySelector('[data-oc-change-box], [data-oc-fact="contests"], .oc-rank-ladder-pin')).toBeNull();
    expect(hero().dataset.ocBand).toBeUndefined();
  });

  it('says Friend of, names no streak of 0 days, and shows a running streak beside the best one', () => {
    const { text } = mount({}, variant);
    expect(text()).not.toMatch(/\d friends?\b|Current streak|(^|\D)0 d/);
    expect(text()).toContain('Best streak');
    if (variant === 'standard' || variant === 'quiet') {
      expect(text()).toMatch(/Friend of\s*252/);
      expect(text()).toContain('last year 12 · last month 1');
      const running = mount({ late: { ...LATE, currentStreak: 12 } }, variant).text();
      expect(running).toContain('now 12 days');
      expect(running).not.toContain('last year 12');
    }
  });

  it('marks a country without a flag file with a pin', () => {
    const { hero } = mount(
      { place: { links: [{ text: 'Nowhere', href: '/ratings/country/Nowhere' }], flag: null } },
      variant,
    );
    expect(hero().querySelector('.oc-profile-hero-flag')).toBeNull();
    expect(hero().querySelector('[aria-label="Location: Nowhere"] > .oc-ico')).not.toBeNull();
  });

  it('gives a fall of rating and a negative contribution no colour of an error', () => {
    const { hero } = mount({ contribution: -4 }, variant);
    expect(hero().querySelector('.oc-profile-hero-up')).toBeNull();
  });

  it('says At peak once, with no peak pin, when the peak is the rating', () => {
    const { hero, text } = mount({ peak: rated(1424) }, variant);
    expect(text().match(/At peak/g)).toHaveLength(1);
    expect(hero().querySelector('.oc-rank-ladder-peak')).toBeNull();
  });

  it('leaves out what the profile does not have', () => {
    const { hero, text } = mount(
      { photo: null, organization: null, place: null, realName: '', friends: null, contribution: 0, presence: null },
      variant,
    );
    expect(hero().querySelector('a[href*="/ratings/"]')).toBeNull();
    expect(hero().querySelector('img')).toBeNull();
    expect(hero().classList).toContain('oc-profile-hero-no-photo');
    expect(text()).not.toMatch(/Location|Organization|None|null|undefined|Contribution|friend/i);
    for (const item of hero().querySelectorAll('.oc-profile-hero-item')) expect(item.textContent).not.toBe('');
  });

  it('shows the city as text of its own when there is no organization', () => {
    const { text } = mount({ organization: null }, variant);
    expect(text()).toContain('Pune');
    expect(text()).toContain('India');
    expect(text()).not.toContain('Organization');
  });

  it('breaks a long handle only after a separator', () => {
    const { hero } = mount({ handle: 'a_long_handle-of.a_person' }, variant);
    const handle = hero().querySelector('.oc-profile-hero-handle');
    expect(handle?.textContent).toBe('a_long_handle-of.a_person');
    expect(
      [...(handle?.querySelectorAll('wbr') ?? [])].map((node) => node.previousElementSibling?.textContent),
    ).toEqual(['_', '_', '-', '.', '_']);
  });

  it('marks the first letter of the legendary rank and says Top rank', () => {
    const { hero, text } = mount({ rating: rated(3408), peak: rated(3500), rankClass: 'user-legendary' }, variant);
    expect(hero().querySelector('.oc-profile-hero-first-letter')?.textContent).toBe('L');
    expect(text()).toContain('Top rank');
  });

  it('holds the place of the late values until they arrive, and drops the ones the profile does not have', () => {
    const { card, hero } = mount({ late: {} }, variant);
    const chip = hero().querySelector('[data-oc-hero-last-change]');
    expect(chip?.textContent).toBe('\u00a0');
    card.update({ contests: 31, change: LATE.change! });
    expect(chip?.textContent).toBe('+42');
    // The rating graph script fills these nodes only while they have their attributes.
    expect(hero().querySelector('[data-oc-hero-contests], [data-oc-hero-last-change]')).toBeNull();
    card.update({ solved: null, bestStreak: null, currentStreak: null });
    expect(hero().querySelector('[data-oc-fact="solved"], [data-oc-fact="best-streak"]')).toBeNull();
    expect(hero().querySelector('[data-oc-fact="contests"]')).not.toBeNull();
  });

  it('marks a change of 0 as flat and an old one as stale', () => {
    const { hero } = mount({ late: { ...contestValues([contest(0, 1) as never], NOW) } }, variant);
    const box = () => hero().querySelector<HTMLElement>('[data-oc-change-box]');
    expect([box()?.dataset.ocTone, box()?.firstElementChild?.textContent]).toEqual(['flat', '0']);
    fillHero(hero(), contestValues([contest(-17, 210) as never], NOW));
    expect(box()?.dataset.ocTone).toBe('stale');
    expect(mount({ late: contestValues([contest(-17, 20) as never], NOW) }, variant).text()).toContain('\u221217');
  });
});

it('names the organization with its mark in every card', () => {
  for (const variant of ['standard', 'compact', 'player'] as const) {
    expect(mount({}, variant).hero().querySelector('.oc-institute-mark'), variant).not.toBeNull();
  }
});

it('shows a pin in the location plate of a person without an organization or a flag', () => {
  const place = { links: [{ text: 'Nowhere', href: '/ratings/country/Nowhere' }], flag: null };
  expect(mount({ organization: null, place }).hero().querySelector('.oc-institute-flag > .oc-ico')).not.toBeNull();
});

it('keeps the line under the name of the Compact card filled when there is no place and no organization', () => {
  expect(mount({}, 'compact').text()).not.toContain('Member since');
  expect(mount({ place: null, organization: null }, 'compact').text()).toContain('Member since Nov 2020');
});

it('says the peak once in the Player card, with its number in the colour of its own rank', () => {
  const row = mount({}, 'player').hero().querySelector<HTMLElement>('.oc-card-row[data-oc-rank]');
  expect(row?.dataset.ocRank).toBe('blue');
  expect(
    [...(row?.querySelectorAll('.oc-card-peak-label, .oc-rank-hero-number') ?? [])].map((n) => n.textContent),
  ).toEqual(['Peak', '1650']);
  expect(row?.textContent).toBe('Peak1650Expert');
});

it.each([
  ['Specialist', 1424, false],
  ['Candidate Master', 1950, true],
  ['International Grandmaster', 2700, true],
])('writes %s on one line only when it fits beside the emblem', (title, value, broken) => {
  const node = mount({ rating: rated(value), peak: rated(value) })
    .hero()
    .querySelector('.oc-rank-hero-title');
  expect(node?.textContent.replace(' ', '')).toBe(title.replace(' ', ''));
  expect(node?.querySelector('br') !== null).toBe(broken);
});

it.each([
  ['fourteen_chars', undefined],
  ['fifteen_letters', 'long'],
  ['a_handle_of_24_character', 'longest'],
])('marks the length of the handle %s for the cards that hold it on one line', (handle, length) => {
  const name = mount({ handle }, 'compact').hero().querySelector<HTMLElement>('h1');
  expect(name?.dataset.ocLength).toBe(length);
  expect(name?.title).toBe(length ? handle : '');
});

it('takes six columns in the Quiet card when five would leave one cell alone', () => {
  const grid = (patch: Partial<HeroValues>) => mount(patch, 'quiet').hero().querySelector('.oc-card-cells');
  for (const patch of [
    {},
    { contribution: 0 },
    { contribution: 0, friends: null },
    { organization: null, contribution: 0 },
  ]) {
    const cells = grid(patch);
    const columns = (cells?.childElementCount ?? 0) + (cells?.querySelectorAll('.oc-card-cell-wide').length ?? 0);
    expect(cells?.classList.contains('oc-card-cells-six')).toBe(columns % 5 === 1);
  }
  expect(grid({ place: null, contribution: 0 })?.classList).toContain('oc-card-cells-six');
});

describe('a change of card', () => {
  it('keeps the same buttons, the focus and the values that arrived', () => {
    const { card, hero, actions } = mount({ late: {} });
    card.update(LATE);
    actions.querySelector('button')?.focus();
    for (const variant of ['player', 'compact', 'quiet', 'standard'] as const) {
      card.show(variant);
      expect(card.variant()).toBe(variant);
      expect(hero().dataset.ocPc).toBe(variant);
      expect(hero().contains(actions)).toBe(true);
      expect(hero().querySelector('[data-oc-late="solved"]')?.textContent).toBe('738');
    }
    expect(document.querySelectorAll('.oc-profile-hero')).toHaveLength(1);
    expect(document.activeElement).toBe(actions.querySelector('button'));
  });

  it('keeps what the rating graph script wrote when the card has not read the contests itself', () => {
    const { card, hero } = mount({ late: {} });
    const chip = hero().querySelector('[data-oc-hero-last-change]');
    const age = hero().querySelector('[data-oc-hero-last-change-age]');
    const count = hero().querySelector('[data-oc-hero-contests]');
    if (!chip?.parentElement || !age || !count) throw new Error('missing contract nodes');
    chip.textContent = '+7';
    age.textContent = 'today';
    count.textContent = '12';
    chip.parentElement.dataset.ocTone = 'up';
    card.show('player');
    expect(hero().querySelector('[data-oc-hero-last-change]')?.textContent).toBe('+7');
    expect(hero().querySelector('[data-oc-hero-last-change-age]')?.textContent).toBe('today');
    expect(hero().querySelector('[data-oc-hero-contests]')?.textContent).toBe('12');
    expect(hero().querySelector<HTMLElement>('[data-oc-change-box]')?.dataset.ocTone).toBe('up');
  });
});

describe('the contest data in the page', () => {
  const row = (id: number, change: number): string =>
    `[1766142300000, 1424, ${String(id)}, "Lab [Div. 2]; Round", ${String(change)}, 10, "/contest/${String(id)}", "/x", "", ""]`;

  it('is read from the inline script of the rating graph', () => {
    const contests = readInlineContests(
      `var data = []; data.push([${row(1, 5)}, ${row(2, -9)}]); data.push([[1677951300000, 1527]]); plot(data);`,
    );
    expect(contests.map(({ change }) => change)).toEqual(
      [row(1, 5), row(2, -9)].map((text) => readContest(JSON.parse(text) as unknown[])?.change),
    );
  });

  it('gives nothing for a script of another shape', () => {
    expect(readInlineContests('data.push([broken]);')).toEqual([]);
    expect(contestValues([], NOW)).toEqual({});
  });
});

describe('large rank colors in every card', () => {
  /** What each background under a large rank color is, as its lowest contrast there. A new background must join it. */
  const GROUNDS: readonly (readonly [pattern: RegExp, name: 'surface' | 'tint' | 'glow'])[] = [
    [/^var\(--site-surface\)$/, 'surface'],
    [/^radial-gradient\(.*var\(--oc-band-tint,.*var\(--site-surface\)$/, 'tint'],
    [/^radial-gradient\(.*var\(--oc-card-glow,/, 'glow'],
  ];
  const large: string[] = [];
  const backgrounds: { selector: string; value: string }[] = [];
  for (const sheet of ['profile.css', 'profile-cards.css'])
    postcss
      .parse(readFileSync(join(import.meta.dirname, '../../skin/kit', sheet), 'utf8'))
      .walkDecls(/^(?:color|background|background-color)$/, (decl) => {
        const rule = decl.parent;
        if (rule?.type !== 'rule') return;
        const selectors = rule.selectors.filter((one) => !/^:--|::/.test(one));
        if (decl.prop !== 'color')
          for (const selector of selectors) backgrounds.push({ selector, value: decl.value.replace(/\s+/g, ' ') });
        else if (decl.value.startsWith('var(--oc-rank-type')) large.push(...selectors);
      });

  /** The backgrounds of the nearest element at or above `node` that has one, all of them where several rules set it. */
  const groundsOf = (node: Element | null): string[] => {
    for (let at = node; at; at = at.parentElement) {
      const here = backgrounds.filter(({ selector, value }) => value !== 'transparent' && at.matches(selector));
      if (here.length) return here.map(({ value }) => value);
    }
    return [];
  };

  it.each(CARD_VARIANTS)('%s: draws them only on surfaces with 3:1 in every theme', (variant) => {
    const { hero } = mount({}, variant);
    const nodes = [...hero().querySelectorAll(large.join(', '))];
    expect(nodes.length).toBeGreaterThan(1);
    const faults = new Set<string>();
    for (const node of nodes) {
      const values = groundsOf(node);
      if (!values.length) faults.add(`${node.className} has no background under it`);
      for (const value of values) {
        const ground = GROUNDS.find(([pattern]) => pattern.test(value))?.[1];
        if (!ground) {
          faults.add(`${node.className} is on an unknown background: ${value}`);
          continue;
        }
        for (const { id, colors } of PALETTE_THEMES) {
          const display = displayRankColors(colors.bg, colors.surface);
          for (const { band, color, onTint, onGlow } of rankTints(colors.bg, colors.surface)) {
            const ratio = { surface: contrast(display[color], colors.surface), tint: onTint, glow: onGlow }[ground];
            if (ratio < 3) faults.add(`${node.className} has ${ratio.toFixed(2)}:1 on the ${ground} of ${band}, ${id}`);
          }
        }
      }
    }
    expect([...faults]).toEqual([]);
  });
});
