import type { Tone } from '@/platforms/codeforces/promotion/moment-ranks';
import { rankFloor } from '@/platforms/codeforces/promotion/rank-record';

import type { CardFacts, CardPart, Poster, Shape } from './card-model';
import { isPlaceId, type PlaceId, placeOf, placesFor, type TextKind } from './places';
import { grouped } from './posters/drawing/lettering';
import type { PhotoCrop } from './posters/drawing/photo';

/** What was chosen in this browser the last time, kept in `storage.local`. */
export interface ShareChoices {
  readonly place?: string;
  readonly shape?: Shape;
  readonly poster?: string;
  readonly tone?: Tone;
  /** Without the private parts, which another account in this browser must not find turned on. */
  readonly off?: readonly CardPart[];
}

/** The real name and the place are nobody's business until the person says so, each account for itself. */
const PRIVATE_PARTS: readonly CardPart[] = ['name', 'place'];
/** From Master on a person is known by the handle, so the card starts with it alone. */
const KNOWN_FROM = 2100;
const LARGEST_ZOOM = 3;

const withArticle = (title: string): string => `${/^[AEIOU]/.test(title) ? 'an' : 'a'} ${title}`;
const countOf = (contests: number): string => `${grouped(contests)} ${contests === 1 ? 'contest' : 'contests'}`;

/** What the window shows and what is on the card. The window draws it again after each change. */
export interface ShareState {
  /** Every kind of card. */
  readonly posters: readonly Poster[];
  /** Whether the facts are enough for this poster, and no error stopped it. A fact that comes late can bring one more. */
  readonly offers: (poster: Poster) => boolean;
  /** Whether the rating history, which has not come yet, can bring this poster. */
  readonly awaits: (poster: Poster) => boolean;
  readonly place: () => PlaceId;
  readonly shape: () => Shape;
  readonly poster: () => Poster;
  readonly tone: () => Tone;
  readonly crop: () => PhotoCrop;
  readonly hasPhoto: () => boolean;
  /** The parts of this poster that this person has. */
  readonly parts: () => readonly CardPart[];
  readonly shows: (part: CardPart, poster?: Poster) => boolean;
  /** True for the one name that has to stay. */
  readonly isFixed: (part: CardPart) => boolean;
  /** What this poster says, or the chosen one. */
  readonly facts: (poster?: Poster) => CardFacts;
  readonly text: () => string;
  /** A story is saved for the phone; everything else is copied. */
  readonly mainAction: () => 'copy' | 'save';
  readonly choices: () => ShareChoices;
  /** The private parts that this account turned on. */
  readonly turnedOn: () => readonly CardPart[];
  readonly goTo: (place: PlaceId) => void;
  readonly setShape: (shape: Shape) => void;
  readonly setPoster: (id: string) => void;
  readonly setTone: (tone: Tone) => void;
  readonly setPart: (part: CardPart, isOn: boolean) => void;
  readonly setCrop: (crop: Partial<PhotoCrop>) => void;
  readonly setText: (text: string) => void;
  /** More of the facts came from Codeforces. Nothing that the person sees chosen changes by it. */
  readonly learn: (facts: CardFacts, isHistoryComing: boolean) => void;
  /** The text stays as it is until the person goes to another place. */
  readonly settleText: () => void;
  /** An error stopped this poster, so it is offered no more. False when no other one is left. */
  readonly giveUpOn: (poster: Poster) => boolean;
  /** Offers them all again, for another try. */
  readonly tryAllAgain: () => void;
  /** The photo has loaded, or the person chose another one. */
  readonly photoCame: (from: 'codeforces' | 'person', isSmall: boolean) => void;
  /** The photo of Codeforces has too few pixels for a card, so the card starts without it. */
  readonly isPhotoTooSmall: () => boolean;
}

const valueOf: Readonly<Record<Exclude<CardPart, 'photo' | 'mark'>, (facts: CardFacts) => unknown>> = {
  name: (facts) => facts.name,
  handle: (facts) => facts.handle,
  line: (facts) => facts.line,
  rating: (facts) => facts.rating,
  contest: (facts) => facts.contest,
  place: (facts) => facts.place,
};

export function createShareState(
  known: CardFacts,
  posters: readonly Poster[],
  {
    choices = {},
    turnedOn = [],
    language,
    pageTone,
    isHistoryComing = false,
  }: {
    choices?: ShareChoices;
    turnedOn?: readonly CardPart[];
    language: string;
    pageTone: Tone;
    isHistoryComing?: boolean;
  },
): ShareState {
  let facts = known;
  let hasPhoto = false;
  let isPhotoTooSmall = false;
  let isHeldBack = false;
  const { first } = placesFor(language);
  let place: PlaceId = isPlaceId(choices.place) ? choices.place : (first[0] ?? 'whatsapp');
  let shape = choices.shape && placeOf(place).shapes.includes(choices.shape) ? choices.shape : placeOf(place).shapes[0];
  let wanted = choices.poster;
  let isComing = isHistoryComing;
  const stopped = new Set<Poster>();
  const offers = (one: Poster): boolean => one.fits(facts) && !stopped.has(one);
  // The last choice counts only when the window opens: a poster that comes later may not take the card away.
  let current = posters.find((one) => one.id === wanted && offers(one));
  const poster = (): Poster => {
    if (current && offers(current)) return current;
    const next = posters.find(offers) ?? current ?? posters.find((one) => one.fits(facts));
    if (!next) throw new Error('No poster fits this rank');
    current = next;
    return next;
  };
  let tone = choices.tone ?? pageTone;
  const off = new Set<CardPart>([
    ...(choices.off ?? (known.rank.min >= KNOWN_FROM ? (['photo'] as const) : [])),
    ...PRIVATE_PARTS,
  ]);
  for (const part of turnedOn) off.delete(part);
  const written = new Map<TextKind, string>();
  let factsInText = known;
  let isTextSettled = false;

  const has = (part: CardPart): boolean =>
    part === 'photo' ? hasPhoto : part === 'mark' || valueOf[part](facts) !== null;
  /** Never on a poster without a switch for it: the real name is private, and there the handle is the only name. */
  const hasNameOn = (on: Poster): boolean => on.parts.includes('name') && !off.has('name') && facts.name !== null;
  // A poster without a switch for a part shows that part always: the place is what the result is about.
  const shows = (part: CardPart, on = poster()): boolean =>
    has(part) &&
    !(part === 'photo' && isHeldBack) &&
    (part !== 'name' || hasNameOn(on)) &&
    (!on.parts.includes(part) || !off.has(part) || (part === 'handle' && !hasNameOn(on)));
  const textKind = (): TextKind => (shape === 'story' ? 'story' : placeOf(place).text);

  const ownText = (): string => {
    const { rank } = facts;
    const { ratingToday, contestsToRank: contests } = factsInText;
    const { title } = rank;
    // The person can share a promotion of long ago.
    const isHeld = ratingToday === null || rankFloor(ratingToday) === rank.min;
    const became = `I became ${withArticle(title)} on Codeforces`;
    // Not `shows`: a poster without a rating would bring back one that the person took off.
    const rating = !off.has('rating') && ratingToday !== null ? ` My rating: ${String(ratingToday)}.` : '';
    switch (textKind()) {
      case 'story':
        return '';
      case 'work':
        return `${isHeld ? `I am now ${withArticle(title)} on Codeforces` : became}, a site for timed programming contests.${contests > 1 ? ` It took ${countOf(contests)}.` : ''}`;
      case 'chat':
        return isHeld ? `I'm ${withArticle(title)} on Codeforces now!${rating}` : `${became}!`;
      case 'post':
        return `${isHeld ? `${title} on Codeforces` : became}.${contests > 1 ? ` It took me ${countOf(contests)}.` : ''}`;
    }
  };

  return {
    posters,
    offers,
    awaits: (one) => isComing && !stopped.has(one) && !one.fits(facts) && one.canFitWithHistory?.(facts) === true,
    place: () => place,
    shape: () => shape,
    poster,
    tone: () => tone,
    crop: () => facts.crop,
    hasPhoto: () => hasPhoto,
    isPhotoTooSmall: () => isPhotoTooSmall,
    parts: () => poster().parts.filter(has),
    shows,
    isFixed: (part) =>
      (part === 'handle' && shows('handle') && !shows('name')) ||
      (part === 'name' && shows('name') && !shows('handle')),
    facts(on = poster()) {
      const only = <T>(part: CardPart, value: T): T | null => (shows(part, on) ? value : null);
      return {
        ...facts,
        name: only('name', facts.name),
        handle: only('handle', facts.handle),
        line: only('line', facts.line),
        rating: only('rating', facts.rating),
        ratingBefore: only('rating', facts.ratingBefore),
        contest: only('contest', facts.contest),
        date: only('contest', facts.date),
        place: only('place', facts.place),
        fieldSize: only('place', facts.fieldSize),
        hasMark: shows('mark', on),
      };
    },
    text: () => written.get(textKind()) ?? ownText(),
    mainAction: () => (shape === 'story' ? 'save' : 'copy'),
    choices: () => ({
      place,
      shape,
      ...(wanted && { poster: wanted }),
      tone,
      off: [...off].filter((part) => !PRIVATE_PARTS.includes(part)),
    }),
    turnedOn: () => PRIVATE_PARTS.filter((part) => !off.has(part)),
    goTo(next) {
      if (next !== place) factsInText = facts;
      isTextSettled = true;
      place = next;
      [shape] = placeOf(next).shapes;
    },
    setShape(next) {
      shape = next;
    },
    setPoster(id) {
      wanted = id;
      current = posters.find((one) => one.id === id);
    },
    setTone(next) {
      tone = next;
    },
    setPart(part, isOn) {
      if (part === 'photo') isHeldBack = false;
      if (isOn) off.delete(part);
      else off.add(part);
    },
    setCrop(next) {
      const side = (value: number): number => Math.max(-1, Math.min(1, value));
      const { zoom, x, y } = { ...facts.crop, ...next };
      facts = { ...facts, crop: { zoom: Math.max(1, Math.min(LARGEST_ZOOM, zoom)), x: side(x), y: side(y) } };
    },
    setText(text) {
      isTextSettled = true;
      written.set(textKind(), text);
    },
    learn(next, isStillComing) {
      facts = { ...next, crop: facts.crop };
      isComing = isStillComing;
      if (!isTextSettled) factsInText = facts;
    },
    settleText() {
      isTextSettled = true;
    },
    giveUpOn(one) {
      stopped.add(one);
      return posters.some(offers);
    },
    tryAllAgain() {
      stopped.clear();
    },
    photoCame(from, isSmall) {
      hasPhoto = true;
      isPhotoTooSmall = isSmall && from === 'codeforces';
      isHeldBack = isPhotoTooSmall;
      if (from === 'codeforces') return;
      off.delete('photo');
      facts = { ...facts, crop: { zoom: 1, x: 0, y: 0 } };
    },
  };
}
