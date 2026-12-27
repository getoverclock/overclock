import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';

import {
  isProfileSectionOn,
  movableSections,
  moveSection,
  orderedSections,
  PROFILE_SECTIONS,
  type ProfileSectionId,
  profileSectionsFor,
  type ProfileView,
  type SectionChoices,
  switchSection,
} from './profile-sections';

const OWN: ProfileView = { viewingSelf: true, signedIn: true, skinned: true };
const OTHER: ProfileView = { viewingSelf: false, signedIn: true, skinned: true };
const SIGNED_OUT: ProfileView = { viewingSelf: false, signedIn: false, skinned: true };

const page = (view: ProfileView, settings: Pick<Settings, 'profileSections'> = DEFAULT_SETTINGS): string[] =>
  profileSectionsFor(view)
    .filter((section) => isProfileSectionOn(settings, section.id as ProfileSectionId))
    .map((section) => section.id);

describe('profile sections', () => {
  it('shows the default order the owner chose on the own profile', () => {
    expect(page(OWN)).toEqual(['poster', 'rating', 'activity', 'contests', 'upsolve', 'solved', 'strengths']);
  });

  it('shows the default order the owner chose on another profile, signed in and signed out', () => {
    expect(page(OTHER)).toEqual(['poster', 'rating', 'activity', 'contests', 'solved', 'strengths']);
    expect(page(SIGNED_OUT)).toEqual(['poster', 'rating', 'activity', 'contests', 'solved', 'strengths']);
  });

  it('has no poster, rating or activity switch in Classic', () => {
    expect(page({ ...OWN, skinned: false })).toEqual(['contests', 'upsolve', 'solved', 'strengths']);
  });

  it('offers upsolve, practice and topics only on the own profile, and compare only on another profile while signed in', () => {
    const ids = (view: ProfileView): string[] => profileSectionsFor(view).map((section) => section.id);
    expect(ids(OWN)).toEqual(expect.arrayContaining(['upsolve', 'practice', 'topics']));
    expect(ids(OWN)).not.toContain('compare');
    expect(ids(OTHER)).toContain('compare');
    expect(ids(OTHER)).not.toContain('upsolve');
    expect(ids(OTHER)).not.toContain('practice');
    expect(ids(OTHER)).not.toContain('topics');
    expect(ids(SIGNED_OUT)).not.toContain('compare');
  });

  it('hides a default section saved off and shows an extra one saved on at its own place', () => {
    expect(page(OWN, { profileSections: { solved: false, topics: true } })).toEqual([
      'poster',
      'rating',
      'activity',
      'contests',
      'upsolve',
      'topics',
      'strengths',
    ]);
  });

  it('leaves the page as it is with stored choices that name a part that no longer exists', () => {
    const removed = { findings: true, progress: true, habits: true, labs: true };
    expect(page(OWN, { profileSections: removed })).toEqual(page(OWN));
    expect(page(OTHER, { profileSections: removed })).toEqual(page(OTHER));
    const order = ['labs', 'solved', 'findings'];
    expect(orderedSections(OWN, { profileSectionOrder: order }).map(({ id }) => id)).toEqual(
      orderedSections(OWN, { profileSectionOrder: ['solved'] }).map(({ id }) => id),
    );
  });

  it('keeps every default section on with stored values of older versions', () => {
    const stored = {
      ...DEFAULT_SETTINGS,
      collapsed: { contests: true, __all: true },
      profileCard: false,
      labs: { funnel: false },
    } as Settings;
    expect(page(OWN, stored)).toEqual(page(OWN));
  });
});

describe('skin/kit/profile-order.css', () => {
  const css = readFileSync(join(import.meta.dirname, 'skin/kit/profile-order.css'), 'utf8');

  it.each(PROFILE_SECTIONS.filter(({ id }) => id !== 'poster').map(({ id, codeforcesBlock }) => [id, codeforcesBlock]))(
    'gives section %s its place in a saved order',
    (id, codeforcesBlock) => {
      const property = `order: var(--oc-po-${id === 'upsolve' ? 'contests' : id});`;
      const rules = css.split('}').filter((rule) => rule.includes(property));
      expect(rules).toHaveLength(1);
      if (!codeforcesBlock) expect(rules[0]).toContain(`[data-sec='${id}']`);
    },
  );
});

describe('section order', () => {
  const choices = (order: string[] = [], profileSections: Record<string, boolean> = {}): SectionChoices => ({
    profileSections,
    profileSectionOrder: order,
  });
  const onPage = (view: ProfileView, settings: SectionChoices): string[] =>
    orderedSections(view, settings)
      .filter((section) => isProfileSectionOn(settings, section.id as ProfileSectionId))
      .map((section) => section.id);
  const movable = (view: ProfileView, settings: SectionChoices): string[] =>
    movableSections(view, settings).map((section) => section.id);

  it('is the default order while nothing is saved', () => {
    for (const view of [OWN, OTHER, SIGNED_OUT]) {
      expect(orderedSections(view, choices())).toEqual(profileSectionsFor(view));
    }
  });

  it('puts the saved sections first and the rest after them in the default order', () => {
    expect(onPage(OWN, choices(['solved', 'rating']))).toEqual([
      'poster',
      'solved',
      'rating',
      'activity',
      'contests',
      'upsolve',
      'strengths',
    ]);
  });

  it('drops unknown ids, repeats and the two sections without a place of their own', () => {
    expect(onPage(OTHER, choices(['gone', 'upsolve', 'solved', 'poster', 'solved']))).toEqual([
      'poster',
      'solved',
      'rating',
      'activity',
      'contests',
      'strengths',
    ]);
    expect(movable(OWN, choices())).toEqual(['rating', 'activity', 'contests', 'solved', 'strengths']);
  });

  it('skips sections of the own profile on other profiles and in Classic the Codeforces blocks', () => {
    const settings = choices(['practice', 'strengths', 'activity'], { practice: true });
    expect(movable(OWN, settings)).toEqual(['practice', 'strengths', 'activity', 'rating', 'contests', 'solved']);
    expect(movable(OTHER, settings)).toEqual(['strengths', 'activity', 'rating', 'contests', 'solved']);
    expect(movable({ ...OWN, skinned: false }, settings)).toEqual(['practice', 'strengths', 'contests', 'solved']);
  });

  it('keeps the upsolve queue beside the tracker', () => {
    expect(onPage(OWN, choices(['contests', 'solved'])).slice(0, 4)).toEqual([
      'poster',
      'contests',
      'upsolve',
      'solved',
    ]);
  });

  it('gives the upsolve queue the place of a tracker that is off, and moves it there', () => {
    const queueOnly = switchSection(choices(['contests', 'solved']), 'contests', false);
    expect(queueOnly).toEqual(choices(['contests', 'solved'], { contests: false }));
    expect(movable(OWN, queueOnly)).toEqual(['upsolve', 'solved', 'rating', 'activity', 'strengths']);
    const moved = moveSection(OWN, queueOnly, 'upsolve', 1);
    expect(moved).toEqual({ profileSectionOrder: ['solved', 'contests', 'rating', 'activity', 'strengths'] });
    expect(onPage(OWN, { ...queueOnly, ...moved }).slice(0, 4)).toEqual(['poster', 'solved', 'upsolve', 'rating']);
    const none = switchSection({ ...queueOnly, ...moved }, 'upsolve', false);
    expect(none.profileSectionOrder).toEqual(['solved', 'rating', 'activity', 'strengths']);
    expect(onPage(OWN, switchSection(none, 'upsolve', true)).at(-1)).toBe('upsolve');
  });

  it('moves a section among the ones the page shows and leaves the others in their places', () => {
    const settings = choices(['practice', 'solved', 'rating', 'activity', 'contests', 'strengths'], { practice: true });
    expect(moveSection(OTHER, settings, 'strengths', 0)).toEqual({
      profileSectionOrder: ['practice', 'strengths', 'solved', 'rating', 'activity', 'contests'],
    });
    expect(moveSection({ ...OTHER, skinned: false }, choices(), 'strengths', 0)).toEqual({
      profileSectionOrder: ['rating', 'activity', 'strengths', 'contests', 'solved'],
    });
  });

  it('saves nothing when a move brings the default order back', () => {
    const { profileSectionOrder } = moveSection(OWN, choices(), 'solved', 0);
    expect(profileSectionOrder).toEqual(['solved', 'rating', 'activity', 'contests', 'strengths']);
    expect(moveSection(OWN, choices(profileSectionOrder), 'solved', 3)).toEqual({ profileSectionOrder: [] });
  });

  it('puts a section that is switched on last and takes one that is switched off out of the order', () => {
    const shown = switchSection(choices(), 'topics', true);
    expect(shown.profileSections).toEqual({ topics: true });
    expect(onPage(OWN, shown).at(-1)).toBe('topics');
    const hidden = switchSection(shown, 'topics', false);
    expect(hidden).toEqual({ profileSections: { topics: false }, profileSectionOrder: [] });
    expect(switchSection(choices(), 'solved', false).profileSectionOrder).toEqual([]);
    expect(switchSection(choices(['solved', 'rating']), 'upsolve', false)).toEqual(
      choices(['solved', 'rating'], { upsolve: false }),
    );
  });
});
