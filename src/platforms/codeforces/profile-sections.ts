import type { Settings } from '@/settings/settings';

/** Whose profile has a section: every profile, only the signed-in user's own, or only another user's. */
export type ProfileAudience = 'all' | 'own' | 'others';

/** One block of the profile page that the Customize profile control switches. */
export interface ProfileSection {
  readonly id: string;
  /** The name in the Customize profile list and, for Overclock's own sections, the section title. */
  readonly label: string;
  /** The name on another user's profile, where it differs. */
  readonly labelOnOthers?: string;
  /** On the page unless the user switched it off. The rest wait under More insights until the user opens it. */
  readonly onByDefault: boolean;
  readonly audience: ProfileAudience;
  /** A Codeforces block that palette themes redraw. Classic keeps it as Codeforces draws it and offers no switch. */
  readonly codeforcesBlock: boolean;
}

/** Every profile section, in the default order of the page. */
export const PROFILE_SECTIONS = [
  { id: 'poster', label: 'Profile card', onByDefault: true, audience: 'all', codeforcesBlock: true },
  { id: 'rating', label: 'Rating graph', onByDefault: true, audience: 'all', codeforcesBlock: true },
  { id: 'activity', label: 'Activity', onByDefault: true, audience: 'all', codeforcesBlock: true },
  {
    id: 'contests',
    label: 'Contest upsolve tracker',
    labelOnOthers: 'Past contests',
    onByDefault: true,
    audience: 'all',
    codeforcesBlock: false,
  },
  { id: 'upsolve', label: 'Upsolve queue', onByDefault: true, audience: 'own', codeforcesBlock: false },
  { id: 'solved', label: 'Solved by rating', onByDefault: true, audience: 'all', codeforcesBlock: false },
  { id: 'practice', label: 'Next practice', onByDefault: false, audience: 'own', codeforcesBlock: false },
  { id: 'topics', label: 'Topics near your level', onByDefault: false, audience: 'own', codeforcesBlock: false },
  {
    id: 'compare',
    label: 'Solved by them, not by you',
    onByDefault: false,
    audience: 'others',
    codeforcesBlock: false,
  },
  { id: 'strengths', label: 'Contest strengths', onByDefault: true, audience: 'all', codeforcesBlock: false },
] as const satisfies readonly ProfileSection[];

export type ProfileSectionId = (typeof PROFILE_SECTIONS)[number]['id'];

/** What decides which sections a profile page has. */
export interface ProfileView {
  /** The signed-in user looks at their own profile. */
  readonly viewingSelf: boolean;
  readonly signedIn: boolean;
  /** A palette theme draws the page. In Classic the Codeforces blocks have no switch. */
  readonly skinned: boolean;
}

/** The sections this profile page can show, in page order. */
export function profileSectionsFor(view: ProfileView): ProfileSection[] {
  return PROFILE_SECTIONS.filter(
    (section: ProfileSection) =>
      (view.skinned || !section.codeforcesBlock) &&
      (section.audience === 'all' ||
        (section.audience === 'own' ? view.viewingSelf : view.signedIn && !view.viewingSelf)),
  );
}

/** True when the section sits on the page: the user's saved choice, or else the section's default. */
export function isProfileSectionOn(settings: Pick<Settings, 'profileSections'>, id: ProfileSectionId): boolean {
  const saved = settings.profileSections[id];
  return typeof saved === 'boolean'
    ? saved
    : PROFILE_SECTIONS.some((section) => section.id === id && section.onByDefault);
}

/** The profile card stays first, and the upsolve queue shares the tracker's place, so neither is in a saved order. */
const DEFAULT_ORDER: readonly string[] = PROFILE_SECTIONS.map(({ id }) => id).filter(
  (id) => id !== 'poster' && id !== 'upsolve',
);

/** Every movable section: the saved ones first, then the rest in their default order. */
function fullOrder(saved: readonly string[]): string[] {
  const known = [...new Set(saved)].filter((id) => DEFAULT_ORDER.includes(id));
  return [...known, ...DEFAULT_ORDER.filter((id) => !known.includes(id))];
}

/** The sections of this profile page in the user's order: the card first, the upsolve queue right after the tracker. */
export function orderedSections(
  view: ProfileView,
  { profileSectionOrder }: Pick<Settings, 'profileSectionOrder'>,
): ProfileSection[] {
  const sections = profileSectionsFor(view);
  if (!profileSectionOrder.length) return sections;
  const order = fullOrder(profileSectionOrder);
  const place = ({ id }: ProfileSection): number =>
    id === 'poster' ? -1 : id === 'upsolve' ? order.indexOf('contests') + 0.5 : order.indexOf(id);
  return sections.toSorted((a, b) => place(a) - place(b));
}

/** The saved choices behind the page: which sections are on, and in which order. */
export type SectionChoices = Pick<Settings, 'profileSections' | 'profileSectionOrder'>;

const isOn = (settings: SectionChoices, id: string): boolean => isProfileSectionOn(settings, id as ProfileSectionId);

/** True when the user can move section `id`: not the card, and the upsolve queue only while the tracker is off. */
export function isMovableSection(settings: SectionChoices, id: string): boolean {
  return id !== 'poster' && (id !== 'upsolve' || !isOn(settings, 'contests'));
}

/** The id that stands for section `id` in a saved order. */
const placeOf = (id: string): string => (id === 'upsolve' ? 'contests' : id);
const isPlaceTaken = (settings: SectionChoices, place: string): boolean =>
  isOn(settings, place) || (place === 'contests' && isOn(settings, 'upsolve'));

/** The movable sections on this profile page, in the user's order. */
export function movableSections(view: ProfileView, settings: SectionChoices): ProfileSection[] {
  return orderedSections(view, settings).filter(({ id }) => isMovableSection(settings, id) && isOn(settings, id));
}

/** The movable sections that are on for any profile. One order serves every profile, so it holds more than one page shows. */
const orderOfSectionsOn = (settings: SectionChoices): string[] =>
  fullOrder(settings.profileSectionOrder).filter((place) => isPlaceTaken(settings, place));

/** `order` to save: nothing when it equals the default, so the page keeps its default layout and cost. */
function orderToSave(order: string[], settings: SectionChoices): string[] {
  const byDefault = orderOfSectionsOn({ ...settings, profileSectionOrder: [] });
  return order.every((id, index) => id === byDefault[index]) ? [] : order;
}

/**
 * The change that puts section `id` at `index` among {@link movableSections}. Sections that this profile does not
 * show keep their places between the others.
 */
export function moveSection(
  view: ProfileView,
  settings: SectionChoices,
  id: string,
  index: number,
): Pick<Settings, 'profileSectionOrder'> {
  const here = movableSections(view, settings).map((section) => placeOf(section.id));
  const moved = here.filter((other) => other !== placeOf(id));
  moved.splice(index, 0, placeOf(id));
  const next = moved.values();
  const order = orderOfSectionsOn(settings).map((other) =>
    here.includes(other) ? (next.next().value ?? other) : other,
  );
  return { profileSectionOrder: orderToSave(order, settings) };
}

/**
 * The change that switches section `id`: on puts it last on the page, off takes it out of the order. The tracker and
 * the upsolve queue share a place, so the one that is switched while the other shows changes no order.
 */
export function switchSection(settings: SectionChoices, id: string, on: boolean): SectionChoices {
  const next = { ...settings, profileSections: { ...settings.profileSections, [id]: on } };
  const place = placeOf(id);
  const { profileSections, profileSectionOrder } = next;
  if (id === 'poster' || (isPlaceTaken(settings, place) && isPlaceTaken(next, place))) {
    return { profileSections, profileSectionOrder };
  }
  const others = orderOfSectionsOn(settings).filter((other) => other !== place);
  const order = on ? [...others, place] : profileSectionOrder.length ? others : [];
  return { profileSections, profileSectionOrder: orderToSave(order, next) };
}

/** The section's name on this profile. */
export function profileSectionLabel(section: ProfileSection, viewingSelf: boolean): string {
  return viewingSelf ? section.label : (section.labelOnOthers ?? section.label);
}
