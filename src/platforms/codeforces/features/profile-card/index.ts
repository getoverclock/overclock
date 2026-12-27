import { el } from '@/core/dom/create-element';
import { whenElementParsed } from '@/core/dom/document-ready';
import { byUser } from '@/core/dom/user-gesture';
import type { ContentFeature } from '@/core/features/content-feature';
import { readActivityDays } from '@/platforms/codeforces/activity-days';
import { friendStore } from '@/platforms/codeforces/components/user-handle/friend-store';
import { cardVariantOf, readProfileLayoutCopy } from '@/platforms/codeforces/profile-layout';
import { isProfileSectionOn } from '@/platforms/codeforces/profile-sections';
import { GRAPH_TITLE_LINE_CLASS } from '@/platforms/codeforces/rating-graph/model';
import { getSettings, onSettingsChanged, saveSettings, type Settings } from '@/settings/settings';
import { count } from '@/telemetry/count';

import { heroActions } from './actions';
import { mountActivity } from './activity/section';
import { currentStreak } from './activity-heatmap';
import { cardPicker } from './card-picker';
import { type HeroCard, mountHero } from './hero-card';
import { activityCounts, contestValues, readHeroValues, readInlineContests } from './hero-values';
import { longBreakText } from './last-change';
import { graphViewSwitch, ratingHead } from './rating-head';
import { readUserbox } from './read-userbox';
import { requestCardEmblem } from './variants';

const PROFILE_PATH = /^\/profile\/[^/?#]+\/?$/;
/** The first block after the user box: the box around the rating graph, or the activity of a user without a graph. */
const AFTER_USERBOX = '.roundbox:has(> .userbox) ~ :not(style, script)';
/** The first line of the user box is the rating, or for a person without one the contribution. */
const AFTER_RATING = '.userbox .info > ul > li + li';
/** On `<html>` until the activity is drawn: its look can be taller than the calendar, and would push what stands below. */
const ACTIVITY_WAITING_ATTRIBUTE = 'data-oc-activity-wait';
/** Not only right after the frame: the sections of Overclock can already stand between the two. */
const ACTIVITY_DATA = '._UserActivityFrame_frame ~ script';
/** After this time without our drawing, Codeforces' own calendar shows. */
const LONGEST_HIDDEN_MS = 1500;
/** On `<html>` until the card is in place: the stylesheet keeps the Codeforces box unpainted meanwhile. */
const WAITING_ATTRIBUTE = 'data-oc-pc-wait';
const GRAPH_SCRIPT = ':has(> #usersRatingGraphPlaceholder) + script';

async function showPoster(on: boolean): Promise<void> {
  try {
    const { profileSections } = await getSettings();
    await saveSettings({ profileSections: { ...profileSections, poster: on } });
  } catch (error) {
    console.error('[Overclock] profile card setting was not saved', error);
  }
}

function restoreButton(): HTMLElement {
  return el(
    'button',
    {
      type: 'button',
      class: 'oc oc-pc-restore',
      onclick: byUser(() => {
        void showPoster(true);
      }),
    },
    'Show the Overclock profile card',
  );
}

/** Requests the emblem as soon as the rating is read: the card itself waits for the whole user box and what follows it. */
async function requestEmblem(): Promise<void> {
  await whenElementParsed(AFTER_RATING);
  const userbox = document.querySelector('#pageContent .userbox');
  const { card, off } = readProfileLayoutCopy();
  if (userbox && !off.includes('poster')) requestCardEmblem(card, readHeroValues(readUserbox(userbox), false).rating);
}

/** The card in place of the Codeforces user box, or null on a page without one. */
async function replaceUserbox(): Promise<HeroCard | null> {
  document.documentElement.setAttribute(WAITING_ATTRIBUTE, '');
  try {
    // Waiting for anything later lets the browser paint the graph under a box of another height, and then it moves.
    await whenElementParsed(AFTER_USERBOX);
    const userbox = document.querySelector('#pageContent .userbox');
    const nativeBox = userbox?.closest<HTMLElement>('.roundbox');
    if (!userbox || !nativeBox || document.querySelector('#oc-profile-hero')) return null;
    const card = buildCard(userbox, nativeBox, document.querySelector(AFTER_USERBOX)?.matches('.roundbox') ?? false);
    // Only now, so the Codeforces box stays when the card cannot be built.
    nativeBox.classList.add('oc-native-userbox');
    nativeBox.prepend(restoreButton());
    return card;
  } finally {
    document.documentElement.removeAttribute(WAITING_ATTRIBUTE);
  }
}

/** Keeps the count of "My friends" equal to the friend list that the page already keeps; it asks for nothing. */
function followMyFriends(card: HeroCard, handle: string): void {
  const show = (): void => {
    // Before the header is read, the store can still hold the list of the last account in this browser.
    if (friendStore.known && friendStore.ownerHandle === handle.toLowerCase())
      card.update({ myFriends: friendStore.writtenHandles.length });
  };
  show();
  friendStore.subscribe(show);
}

/** Builds the card before `nativeBox` in the saved variant, with the values the page holds up to here. */
function buildCard(userbox: Element, nativeBox: Element, hasRatingGraph: boolean): HeroCard {
  const facts = readUserbox(userbox);
  const values = readHeroValues(facts, hasRatingGraph);
  const restoreOriginal = (): void => {
    void showPoster(false);
  };
  const picker = cardPicker({
    isOwn: facts.isOwn,
    current: () => card.variant(),
    pick: (variant) => {
      if (variant === card.variant()) return;
      count('profile.card_style');
      card.show(variant);
      saveSettings({ profileCardVariant: variant }).catch((error: unknown) => {
        console.error('[Overclock] profile card style was not saved', error);
      });
    },
    restoreOriginal,
  });
  const card = mountHero(
    nativeBox,
    values,
    heroActions(facts, values, userbox, picker, restoreOriginal),
    readProfileLayoutCopy().card,
  );
  if (facts.isOwn) followMyFriends(card, values.handle);
  return card;
}

/**
 * In palette themes, replaces the Codeforces user box on profile pages with the profile card in the layout the user
 * picked, puts title rows on the rating graph and the activity block and draws the activity as Overclock's own
 * heatmap. Each of the three follows its switch in Customize profile. Classic shows every part of the profile as
 * Codeforces draws it; the stylesheet keeps these parts hidden there.
 */
export const profileCard: ContentFeature = {
  name: 'profile-card',
  matches: (url) => PROFILE_PATH.test(url.pathname),
  async start() {
    const show = (): void => {
      document.documentElement.removeAttribute(ACTIVITY_WAITING_ATTRIBUTE);
    };
    document.documentElement.setAttribute(ACTIVITY_WAITING_ATTRIBUTE, '');
    setTimeout(show, LONGEST_HIDDEN_MS);
    try {
      await drawProfile();
    } finally {
      show();
    }
  },
};

/**
 * The activity in the look the person picked. Codeforces' calendar needs the same data, so while that is late our title
 * and empty drawing stay, and without it Codeforces' part shows as it is.
 */
async function drawActivity(today: Date): Promise<{ frame: HTMLElement | null; days: ReadonlyMap<string, number> }> {
  await whenElementParsed('._UserActivityFrame_footer');
  const frame = document.querySelector<HTMLElement>('._UserActivityFrame_frame');
  // Before the drawing, which measures the frame.
  document.documentElement.removeAttribute(ACTIVITY_WAITING_ATTRIBUTE);
  const section = frame && mountActivity(frame, today);
  // The element after the script: on a slow line the script stands on the page before all of its text.
  await whenElementParsed(`${ACTIVITY_DATA} + *`);
  const data = document.querySelector(ACTIVITY_DATA);
  if (!data) {
    section?.showCodeforcesCalendar();
    return { frame, days: new Map() };
  }
  const days = readActivityDays(data.textContent);
  section?.fill(days);
  return { frame, days };
}

async function drawProfile(): Promise<void> {
  void requestEmblem();
  const card = await replaceUserbox();
  if (!card) return;
  const today = new Date();
  // Not after the graph: a person without a rated contest has none, and the wait for it ends with the page.
  const activity = drawActivity(today);
  await whenElementParsed('#usersRatingGraphPlaceholder, ._UserActivityFrame_frame');
  const ratingGraph = document.querySelector('#usersRatingGraphPlaceholder');
  ratingGraph?.parentElement?.prepend(ratingHead(document.querySelector('#typeSelectForm select')));
  if (ratingGraph) {
    await whenElementParsed(GRAPH_SCRIPT);
    const script = document.querySelector(GRAPH_SCRIPT)?.textContent ?? '';
    const contests = readInlineContests(script);
    document.querySelector('.oc-plot-head-switch, .oc-plot-head-menu')?.before(...graphViewSwitch(contests));
    card.update(contestValues(contests, new Date()));
    const longBreak = card.isOwn ? longBreakText(contests, new Date()) : null;
    if (longBreak) {
      document
        .querySelector(`.${GRAPH_TITLE_LINE_CLASS}`)
        ?.after(
          el('span', { class: 'oc-plot-head-break' }, [
            longBreak,
            ' ',
            el('a', { href: '/contests' }, 'Upcoming contests'),
          ]),
        );
    }
  }
  const { frame: activityFrame, days } = await activity;
  const applySettings = (loaded: Settings): void => {
    document.documentElement.classList.toggle('oc-pc-on', isProfileSectionOn(loaded, 'poster'));
    ratingGraph?.parentElement?.toggleAttribute('data-oc-profile-off', !isProfileSectionOn(loaded, 'rating'));
    activityFrame?.toggleAttribute('data-oc-profile-off', !isProfileSectionOn(loaded, 'activity'));
    card.show(cardVariantOf(loaded));
  };
  // Read here, not at the start: the card is there since then, and its picker may have saved another variant.
  void getSettings().then(applySettings);
  card.update({
    ...activityCounts(activityFrame?.querySelector('._UserActivityFrame_footer')),
    currentStreak: activityFrame ? currentStreak(days, today) : null,
  });
  onSettingsChanged(applySettings);
}
