import { describe, expect, it } from 'vitest';

import type { RatingChange } from '@/platforms/codeforces/api/types';
import type { Promotion } from '@/platforms/codeforces/promotion/rank-record';

import { cardFacts } from './card-facts';
import type { CardFacts, Poster } from './card-model';
import { POSTERS } from './posters';
import { createShareState, type ShareChoices } from './share-state';

const PROMOTION: Promotion = {
  was: 1371,
  now: 1408,
  from: 1200,
  to: 1400,
  contest: 'Codeforces Round 1069 (Div. 2)',
  contestAt: 1000,
  shownAt: 0,
};
const change = (newRating: number, at: number, rank = 214): RatingChange => ({
  contestId: at,
  contestName: at === 1000 ? PROMOTION.contest : 'Codeforces Round',
  handle: 'oc_ada',
  rank,
  ratingUpdateTimeSeconds: at,
  oldRating: 0,
  newRating,
});
const WAY = Array.from({ length: 9 }, (_, i) => change(1300 + i, i)).concat(change(1408, 1000), change(1390, 2000));
const USER = { handle: 'oc_ada', firstName: 'Ada', lastName: 'Lindqvist' };

const poster = (id: string, parts: Poster['parts']): Poster => ({
  id,
  parts,
  name: id,
  fits: () => true,
  draw: () => undefined,
});
const ALL = poster('all', ['photo', 'name', 'handle', 'line', 'rating', 'contest', 'place', 'mark']);
const RESULT = poster('result', ['name', 'handle', 'mark']);
const state = (facts: CardFacts, choices: ShareChoices = {}) =>
  createShareState(facts, [ALL, RESULT], { choices, language: 'en', pageTone: 'dark' });
const known = (more: Partial<CardFacts> = {}): CardFacts => ({
  ...cardFacts(PROMOTION, 'oc_ada', WAY, USER),
  ...more,
});
/** The person still has the rank of the promotion today. */
const HELD = cardFacts(PROMOTION, 'oc_ada', WAY.slice(0, -1), USER);

describe('cardFacts', () => {
  it('reads the contest of the promotion, not a later one', () => {
    expect(known()).toMatchObject({ place: 214, name: 'Ada Lindqvist', earlyContests: null });
    expect(known().ratings).toHaveLength(10);
  });

  it('says only what is known', () => {
    expect(cardFacts(PROMOTION, 'oc_ada', [], null)).toMatchObject({
      name: null,
      handle: 'oc_ada',
      place: null,
      fieldSize: null,
      ratings: [],
    });
  });

  it('shows no gain in the contests with gift points and no rank before the first one', () => {
    const first = { ...PROMOTION, was: 0, now: 392, from: null, to: 0 };
    expect(cardFacts(first, 'oc_ada', [change(392, 1000)], USER)).toMatchObject({
      before: null,
      ratingBefore: null,
      line: 'First rank',
    });
    expect(cardFacts(PROMOTION, 'oc_ada', WAY.slice(7), USER).earlyContests).toBe(3);
  });
});

describe('createShareState', () => {
  it('keeps the real name and the place off until the person says so', () => {
    expect(state(known({ fieldSize: 18_342 })).facts()).toMatchObject({
      name: null,
      handle: 'oc_ada',
      place: null,
      fieldSize: null,
    });
  });

  it('turns the real name and the place on for one account, and keeps the other choices for the browser', () => {
    const ofA = state(known());
    ofA.setPart('name', true);
    ofA.setPart('place', true);
    ofA.setPart('contest', false);
    const choices = ofA.choices();
    expect(state(known(), choices).facts()).toMatchObject({ name: null, place: null, contest: null });
    expect(state(known(), { off: [] }).facts()).toMatchObject({ name: null, place: null });
    const again = createShareState(known(), [ALL, RESULT], {
      choices,
      turnedOn: ofA.turnedOn(),
      language: 'en',
      pageTone: 'dark',
    });
    expect(again.facts()).toMatchObject({ name: 'Ada Lindqvist', place: 214, contest: null });
  });

  it('shows the place on a poster that is about it', () => {
    expect(state(known({ fieldSize: 18_342 })).facts(RESULT)).toMatchObject({ place: 214, fieldSize: 18_342 });
  });

  it('never leaves a card without a name', () => {
    const share = state(known());
    expect(share.isFixed('handle')).toBe(true);
    share.setPart('handle', false);
    expect(share.facts().handle).toBe('oc_ada');
    share.setPart('name', true);
    expect(share.facts()).toMatchObject({ name: 'Ada Lindqvist', handle: null });
    expect(share.isFixed('name')).toBe(true);
  });

  it('shows the handle of a person without a real name even when a saved choice hides it', () => {
    expect(state(known({ name: null }), { off: ['handle'] }).facts().handle).toBe('oc_ada');
  });

  it('opens with Winter Night for a person who chose no picture yet, and keeps a saved choice', () => {
    const opened = (choices?: ShareChoices): string =>
      createShareState(known(), POSTERS, { choices, language: 'en', pageTone: 'dark' }).poster().id;
    expect(opened()).toBe('winter-night');
    expect(opened({ place: 'x', shape: 'wide', off: ['mark'] })).toBe('winter-night');
    for (const { id } of POSTERS) expect(opened({ poster: id })).toBe(id);
  });

  it('keeps the handle on a poster without the real name, and the rating that was taken off out of its text', () => {
    const share = createShareState(HELD, [ALL, poster('painting', ['handle', 'mark'])], {
      choices: { poster: 'painting', off: ['handle', 'rating'] },
      turnedOn: ['name'],
      language: 'en',
      pageTone: 'dark',
    });
    expect([share.facts().handle, share.facts().name, share.isFixed('handle')]).toEqual(['oc_ada', null, true]);
    expect(share.parts()).toEqual(['handle', 'mark']);
    expect(share.text()).toBe("I'm a Specialist on Codeforces now!");
    share.setPoster('all');
    expect(share.facts()).toMatchObject({ name: 'Ada Lindqvist', handle: null });
  });

  it('forgets a saved place, shape or poster that no longer exists', () => {
    const share = state(known(), { place: 'myspace', shape: 'tall', poster: 'gone' });
    expect([share.place(), share.shape(), share.poster().id]).toEqual(['whatsapp', 'post', 'all']);
  });

  const WAY_CARD: Poster = {
    ...poster('way', ['handle']),
    fits: ({ ratings }) => ratings.length > 1,
    canFitWithHistory: () => true,
  };
  const beforeHistory = (choices: ShareChoices = {}) =>
    createShareState(cardFacts(PROMOTION, 'oc_ada', [], USER), [ALL, RESULT, WAY_CARD], {
      choices,
      language: 'en',
      pageTone: 'dark',
      isHistoryComing: true,
    });

  it('waits for a poster that needs the rating history, and leaves the chosen one on the card when it comes', () => {
    const share = beforeHistory({ poster: 'way' });
    expect([share.awaits(WAY_CARD), share.awaits(ALL), share.offers(WAY_CARD)]).toEqual([true, false, false]);
    expect([share.poster().id, share.choices().poster]).toEqual(['all', 'way']);
    share.setPoster('result');
    share.setCrop({ zoom: 2 });
    share.learn(known(), false);
    expect([share.awaits(WAY_CARD), share.offers(WAY_CARD), share.poster().id]).toEqual([false, true, 'result']);
    expect(share.crop().zoom).toBe(2);
  });

  it('does not take the card away when the last choice comes late, and opens with it when it is there', () => {
    const share = beforeHistory({ poster: 'way' });
    share.learn(known(), false);
    expect(share.poster().id).toBe('all');
    const next = createShareState(known(), [ALL, WAY_CARD], {
      choices: share.choices(),
      language: 'en',
      pageTone: 'dark',
    });
    expect(next.poster().id).toBe('way');
  });

  it('waits no more when the history did not come or lacks the contest', () => {
    const share = beforeHistory();
    share.learn(known({ ratings: [] }), false);
    expect([share.awaits(WAY_CARD), share.offers(WAY_CARD)]).toEqual([false, false]);
  });

  it('goes on with the next poster after an error, and says when none is left', () => {
    const share = state(known(), { poster: 'result' });
    expect([share.giveUpOn(RESULT), share.offers(RESULT), share.poster().id]).toEqual([true, false, 'all']);
    expect(share.giveUpOn(ALL)).toBe(false);
    expect(share.poster().id).toBe('all');
    share.tryAllAgain();
    expect([share.offers(ALL), share.offers(RESULT)]).toEqual([true, true]);
  });

  it('adds the count of contests to the text only while the person has not used it', () => {
    const long = 'Specialist on Codeforces. It took me 10 contests.';
    const short = 'Specialist on Codeforces.';
    const untouched = beforeHistory({ place: 'instagram' });
    expect(untouched.text()).toBe(short);
    untouched.learn(HELD, false);
    expect(untouched.text()).toBe(long);

    const copied = beforeHistory({ place: 'instagram' });
    copied.settleText();
    copied.learn(HELD, false);
    expect(copied.text()).toBe(short);
    copied.goTo('instagram');
    expect(copied.text()).toBe(short);
    copied.goTo('x');
    expect(copied.text()).toBe(long);

    const moved = beforeHistory();
    moved.goTo('instagram');
    moved.learn(HELD, false);
    expect(moved.text()).toBe(short);
  });

  it('starts without a very small photo, and does not keep that as a choice of the person', () => {
    const share = state(known());
    share.photoCame('codeforces', true);
    expect([share.shows('photo'), share.parts().includes('photo'), share.isPhotoTooSmall()]).toEqual([
      false,
      true,
      true,
    ]);
    expect(share.choices().off).not.toContain('photo');
    share.setPart('photo', true);
    expect(share.shows('photo')).toBe(true);
  });

  it('writes a text that is true, and keeps what the person wrote for each kind of place', () => {
    const share = state(HELD);
    expect(share.text()).toBe("I'm a Specialist on Codeforces now! My rating: 1408.");
    share.setText('Hello');
    share.goTo('instagram');
    expect(share.text()).toBe('Specialist on Codeforces. It took me 10 contests.');
    share.setPart('rating', false);
    share.goTo('telegram');
    expect(share.text()).toBe('Hello');
  });

  it('says "now" and "my rating" only of what the person has today', () => {
    const later = (rating: number) =>
      state(cardFacts(PROMOTION, 'oc_ada', [...WAY.slice(0, -1), change(rating, 2000)], USER));
    expect(later(1450).text()).toBe("I'm a Specialist on Codeforces now! My rating: 1450.");
    for (const rating of [1390, 1700]) {
      const share = later(rating);
      expect(share.text()).toBe('I became a Specialist on Codeforces!');
      share.goTo('instagram');
      expect(share.text()).toBe('I became a Specialist on Codeforces. It took me 10 contests.');
      share.goTo('linkedin');
      expect(share.text()).toMatch(/^I became a Specialist on Codeforces, a site/);
    }
  });

  it('names no contest, date or place that did not bring the rating on the card', () => {
    const history = [change(1190, 1), change(1410, 1000), change(1390, 2000)];
    const promotion = { ...PROMOTION, was: 1190, now: 1390, from: 0, to: 1200, contest: '', contestAt: 2000 };
    const facts = cardFacts(promotion, 'oc_ada', history, USER);
    expect(facts).toMatchObject({ rating: 1390, contest: null, date: null, place: null, fieldSize: null });
    expect(facts.ratings).toEqual([1190, 1410, 1390]);
    const share = state(facts);
    expect(share.text()).toBe("I'm a Pupil on Codeforces now! My rating: 1390.");
    share.goTo('instagram');
    expect(share.text()).toBe('Pupil on Codeforces. It took me 2 contests.');
  });

  it('saves a story and copies everything else', () => {
    const share = state(known());
    expect(share.mainAction()).toBe('copy');
    share.goTo('snapchat');
    expect(share.mainAction()).toBe('save');
  });
});
