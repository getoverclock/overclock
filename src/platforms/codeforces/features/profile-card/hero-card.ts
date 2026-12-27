import { el } from '@/core/dom/create-element';
import { HERO_LAST_CHANGE_AGE_ATTRIBUTE } from '@/platforms/codeforces/profile-contract';
import type { CardVariantId } from '@/platforms/codeforces/profile-layout';
import { HERO_CONTEST_COUNT_ATTRIBUTE, HERO_LAST_CHANGE_ATTRIBUTE } from '@/platforms/codeforces/rating-graph/model';

import type { LateFact, LateText } from './card-parts';
import type { Counts, HeroValues, LateValues } from './hero-values';
import { rankColorName } from './rank-ladder';
import { CARD_TABLE } from './variants';

const thousands = (count: number): string => count.toLocaleString('en-US');
const days = (count: number): string => `${thousands(count)} ${count === 1 ? 'day' : 'days'}`;
const daysShort = (count: number): string => `${thousands(count)} d`;
const noteTexts = (fact: LateFact, year: string, month: string) =>
  ({ [`${fact}-note`]: year, [`${fact}-note-month`]: month }) as Partial<Record<LateText, string>>;
const countNote = (fact: LateFact, { year, month }: Counts): Partial<Record<LateText, string>> =>
  noteTexts(fact, `last year ${thousands(year)}`, ` · last month ${thousands(month)}`);

/** The texts of the late facts that are known, by the node they fill. */
function lateTexts(late: LateValues): Partial<Record<LateText, string>> {
  const { solved, bestStreak, currentStreak, contests, myFriends } = late;
  return {
    ...(myFriends === undefined ? {} : { 'my-friends': thousands(myFriends) }),
    ...(solved ? { solved: thousands(solved.all), ...countNote('solved', solved) } : {}),
    ...(bestStreak
      ? {
          'best-streak': days(bestStreak.all),
          'best-streak-short': daysShort(bestStreak.all),
          ...(currentStreak
            ? noteTexts('best-streak', `now ${days(currentStreak)}`, '')
            : countNote('best-streak', bestStreak)),
        }
      : {}),
    ...(contests === undefined ? {} : { contests: thousands(contests) }),
  };
}

function lateTitles({ solved, bestStreak, currentStreak, contests }: LateValues): Partial<Record<LateFact, string>> {
  return {
    ...(solved
      ? {
          solved: `${thousands(solved.all)} solved in total, ${thousands(solved.year)} in the last year, ${thousands(solved.month)} in the last month`,
        }
      : {}),
    ...(bestStreak
      ? {
          'best-streak': `Longest run of days with a solve: ${days(bestStreak.all)}, ${days(bestStreak.year)} in the last year, ${days(bestStreak.month)} in the last month${currentStreak ? `. Now ${days(currentStreak)} in a row` : ''}`,
        }
      : {}),
    ...(contests === undefined
      ? {}
      : { contests: `${thousands(contests)} rated ${contests === 1 ? 'contest' : 'contests'}` }),
  };
}

/**
 * Writes every value of `late` that is known into `hero`, whichever card it is. Facts the profile does not have leave
 * the card. Safe to run again as more values arrive.
 */
export function fillHero(hero: HTMLElement, late: LateValues): void {
  const texts = lateTexts(late);
  const titles = lateTitles(late);
  const absent: Record<LateFact, boolean> = {
    solved: late.solved === null,
    'best-streak': late.bestStreak === null,
    contests: false,
  };
  for (const box of hero.querySelectorAll<HTMLElement>('[data-oc-fact]')) {
    const fact = box.dataset.ocFact as LateFact;
    if (absent[fact]) box.remove();
    else if (titles[fact]) box.title = titles[fact];
  }
  for (const node of hero.querySelectorAll<HTMLElement>('[data-oc-late]')) {
    const text = texts[node.dataset.ocLate as LateText];
    if (text === undefined) continue;
    node.textContent = text;
    node.closest('.oc-late-note')?.removeAttribute('data-oc-empty');
    // The rating graph script fills the count only while the card has not read it itself.
    node.removeAttribute(HERO_CONTEST_COUNT_ATTRIBUTE);
  }
  const box = hero.querySelector<HTMLElement>('[data-oc-change-box]');
  const { change } = late;
  if (!box || !change) return;
  const [chip, age] = box.children;
  if (chip) chip.textContent = change.text;
  if (age) age.textContent = change.age;
  chip?.removeAttribute(HERO_LAST_CHANGE_ATTRIBUTE);
  age?.removeAttribute(HERO_LAST_CHANGE_AGE_ATTRIBUTE);
  box.dataset.ocTone = change.tone;
  box.title = change.title;
}

/** Copies what the rating graph script wrote into the old card, for a page whose contest data the card could not read. */
function keepScriptTexts(from: HTMLElement, to: HTMLElement): void {
  for (const attribute of [HERO_CONTEST_COUNT_ATTRIBUTE, HERO_LAST_CHANGE_ATTRIBUTE, HERO_LAST_CHANGE_AGE_ATTRIBUTE]) {
    const written = from.querySelector(`[${attribute}]`)?.textContent;
    const node = to.querySelector(`[${attribute}]`);
    if (written && node) node.textContent = written;
  }
  const [old, box] = [from, to].map((card) => card.querySelector<HTMLElement>('[data-oc-change-box]'));
  if (!old?.dataset.ocTone || !box) return;
  box.dataset.ocTone = old.dataset.ocTone;
  box.title = old.title;
}

/** The profile card on the page. */
export interface HeroCard {
  /** The card is the signed-in user's own. */
  readonly isOwn: boolean;
  readonly variant: () => CardVariantId;
  /** Shows another layout of the same values; the buttons move over with their state. */
  readonly show: (variant: CardVariantId) => void;
  /** Adds values that arrived after the card was built. */
  readonly update: (late: LateValues) => void;
}

/** Builds the card in `variant` with `actions` in it and puts it before `place`. */
export function mountHero(place: Element, values: HeroValues, actions: HTMLElement, variant: CardVariantId): HeroCard {
  const build = (id: CardVariantId): HTMLElement => {
    const hero = el(
      'header',
      {
        class: `oc oc-profile-hero${values.photo ? '' : ' oc-profile-hero-no-photo'}`,
        id: 'oc-profile-hero',
        'data-oc-pc': id,
        'data-oc-rank': values.rating ? rankColorName(values.rating.rank) : 'black',
        'data-oc-band': values.rating?.rank.id,
      },
      CARD_TABLE.find((row) => row.id === id)?.build(values),
    );
    fillHero(hero, values.late);
    hero.querySelector('[data-oc-actions-slot]')?.replaceWith(actions);
    return hero;
  };
  let shown = variant;
  let hero = build(variant);
  place.before(hero);
  return {
    isOwn: values.isOwn,
    variant: () => shown,
    show(id) {
      if (id === shown) return;
      const focused = actions.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
      const next = build(id);
      keepScriptTexts(hero, next);
      hero.replaceWith(next);
      hero = next;
      shown = id;
      focused?.focus({ preventScroll: true });
    },
    update(late) {
      Object.assign(values.late, late);
      fillHero(hero, late);
    },
  };
}
