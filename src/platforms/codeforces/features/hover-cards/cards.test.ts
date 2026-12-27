import { describe, expect, it } from 'vitest';

import { el } from '@/core/dom/create-element';
import { formatDate } from '@/core/format/time';
import type { StoredAbility } from '@/platforms/codeforces/analytics/skill-model';
import type { ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import type { SubmissionSummary } from '@/platforms/codeforces/submission-summary';
import { DEFAULT_SETTINGS } from '@/settings/settings';

import type { CardPerson, ContestCardData, ProblemCardData } from './card-data';
import { cardHead, type CardParts, fillContestCard, fillProblemCard } from './cards';

const problem: ProblemsetProblem = {
  key: '1A',
  contestId: 1,
  index: 'A',
  name: 'Theatre Square',
  rating: 1000,
  tags: ['math'],
  solvedCount: 200_000,
};
const ability: StoredAbility = { m: 1500, v: 100 * 100, tl: Date.now() / 1000 };
const summary = (solvedAt: number): SubmissionSummary =>
  ({
    problems: [
      {
        ...problem,
        problemsetName: undefined,
        solvedAt,
        tries: 2,
        triesBeforeAc: 2,
        lastAt: 0,
        contestSolve: false,
        lastVerdict: 'OK',
      },
    ],
    log: [],
  }) as unknown as SubmissionSummary;

const parts = (): CardParts => ({
  head: cardHead({ kind: 'problem', contestId: 1, index: 'A', key: '1A', gym: false }, 'A'),
  body: el('div'),
});
const data = (patch: Partial<ProblemCardData> = {}): ProblemCardData => ({
  problem,
  summary: null,
  person: null,
  ability,
  hasNote: false,
  timer: undefined,
  ...patch,
});

const NEVER = { problems: [], log: [] } as unknown as SubmissionSummary;
/** A summary with one problem: 1A, solved at `solvedAt` or only tried. */
const did = (patch: Partial<SubmissionSummary['problems'][number]>): SubmissionSummary => {
  const base = summary(0);
  return { ...base, problems: base.problems.map((entry) => ({ ...entry, ...patch })) };
};
const person = (theirs: SubmissionSummary | null, onProfile = true): CardPerson => ({
  handle: 'alice',
  rankClass: 'user-violet',
  onProfile,
  summary: theirs,
  ratingChanges: null,
});
const JAN_18 = Date.UTC(2024, 0, 18, 12) / 1000;
/** Every named line of the card: who, their status, the class of its color, their number. */
const lines = (card: CardParts): (string | undefined)[][] =>
  [...card.body.querySelectorAll('.oc-hovercard__person')].map((row) => [
    row.children[0]?.textContent,
    row.children[1]?.textContent,
    /oc-verdict--\w+/.exec(row.children[1]?.className ?? '')?.[0],
    row.children[2]?.textContent,
  ]);

describe('fillProblemCard on a page of another person', () => {
  const states: readonly (readonly [SubmissionSummary, string, string, string])[] = [
    [
      did({ solvedAt: JAN_18, contestSolve: true, triesBeforeAc: 1 }),
      'Solved in contest',
      'oc-verdict--ok',
      'first try',
    ],
    [did({ solvedAt: JAN_18, triesBeforeAc: 3 }), `Upsolved ${formatDate(JAN_18)}`, 'oc-verdict--later', '3 tries'],
    [did({ tries: 3, lastVerdict: 'WRONG_ANSWER' }), 'Tried 3 times, not solved', 'oc-verdict--warn', ''],
    [NEVER, 'Not tried', 'oc-verdict--none', ''],
  ];

  it.each(states)('names both people in the same words, %#', (theirs, status, color, tries) => {
    for (const [mine, myStatus, myColor, myTries] of states) {
      const card = parts();
      fillProblemCard(card, '1A', data({ summary: mine, person: person(theirs) }), DEFAULT_SETTINGS, true);
      expect(lines(card)).toEqual([
        ['alice', status, color, tries],
        ['You', myStatus, myColor, myTries],
      ]);
      expect(card.body.querySelector('.oc-hovercard__foot')).toBeNull();
    }
  });

  it('gives the handle its rank color', () => {
    const card = parts();
    fillProblemCard(card, '1A', data({ summary: NEVER, person: person(NEVER) }), DEFAULT_SETTINGS, true);
    expect(card.body.querySelector('.oc-hovercard__who > .user-violet')?.textContent).toBe('alice');
  });

  it('shows only their line when nobody is signed in', () => {
    const card = parts();
    fillProblemCard(card, '1A', data({ person: person(NEVER) }), DEFAULT_SETTINGS, false);
    expect(lines(card)).toEqual([['alice', 'Not tried', 'oc-verdict--none', '']]);
  });

  it('names the viewer alone where the rows of the page tell the status of the person', () => {
    const card = parts();
    fillProblemCard(card, '1A', data({ summary: NEVER, person: person(null, false) }), DEFAULT_SETTINGS, true);
    expect(lines(card)).toEqual([['You', 'Not tried', 'oc-verdict--none', '']]);
  });

  it('keeps the rating and the tags hidden while only the person solved the problem', () => {
    const card = parts();
    const hidden = { ...DEFAULT_SETTINGS, ratingDisplay: 'hidden', hideTags: true, revealAfterSolve: true } as const;
    const theirs = person(did({ solvedAt: JAN_18 }));
    fillProblemCard(card, '1A', data({ summary: NEVER, person: theirs }), hidden, true);
    expect(card.head.outerHTML + card.body.outerHTML).not.toMatch(/1000|math/);
  });
});

describe('fillProblemCard with nothing to add to the link', () => {
  it('asks for no card, and never writes about stored data', () => {
    const card = parts();
    expect(fillProblemCard(card, '1A', data({ problem: undefined }), DEFAULT_SETTINGS, false)).toBe(false);
    expect(card.body.textContent).toBe('');
  });

  it('keeps the own card as it was: one line without a name', () => {
    const card = parts();
    fillProblemCard(card, '1A', data({ summary: did({ solvedAt: JAN_18 }) }), DEFAULT_SETTINGS, true);
    expect(lines(card)).toEqual([]);
    expect(card.body.querySelector('.oc-hovercard__foot')?.textContent).toBe(`Solved ${formatDate(JAN_18)}`);
  });
});

describe('fillProblemCard while Codeforces refuses', () => {
  const listed = { name: 'Listed name', rating: 1700, tags: ['dp'] };

  it('keeps hidden what the person hides', () => {
    const card = parts();
    const hidden = { ...DEFAULT_SETTINGS, ratingDisplay: 'hidden', hideTags: true } as const;
    fillProblemCard(card, '1A', data({ problem: undefined, listed }), hidden, true, false, 'resting');
    expect(card.head.textContent).toContain('Listed name');
    expect(card.head.outerHTML + card.body.outerHTML).not.toMatch(/1700|dp/);
  });

  it('says that the person solved it, and never that they did not try it', () => {
    const solved = parts();
    const mine = did({ solvedAt: JAN_18 });
    fillProblemCard(
      solved,
      '1A',
      data({ problem: undefined, summary: mine }),
      DEFAULT_SETTINGS,
      true,
      false,
      'resting',
    );
    expect(solved.body.textContent).toContain(`Solved ${formatDate(JAN_18)}`);
    const unknown = parts();
    fillProblemCard(
      unknown,
      '1A',
      data({ problem: undefined, summary: NEVER }),
      DEFAULT_SETTINGS,
      true,
      false,
      'resting',
    );
    expect(unknown.body.textContent).toBe('More details when Codeforces answers again.');
  });
});

describe('fillProblemCard', () => {
  it('shows the rating, the tags and the solve chance when nothing is hidden and the chance is on', () => {
    const card = parts();
    fillProblemCard(card, '1A', data(), { ...DEFAULT_SETTINGS, solveChance: true }, true);
    expect(card.head.textContent).toContain('1000');
    expect(card.body.textContent).toContain('math');
    expect(card.body.textContent).toContain('Your chance');
  });

  it('names the attempts of the person in words that need no explanation', () => {
    for (const [triesBeforeAc, words] of [
      [1, 'First tryYour attempts'],
      [3, '3 triesYour attempts'],
    ] as const) {
      const card = parts();
      fillProblemCard(card, '1A', data({ summary: did({ solvedAt: JAN_18, triesBeforeAc }) }), DEFAULT_SETTINGS, true);
      const facts = [...card.body.querySelectorAll('.oc-hovercard__fact')].map((part) => part.textContent);
      expect(facts).toContain(words);
    }
  });

  it('leaves the solve chance out while the setting is off', () => {
    const card = parts();
    fillProblemCard(card, '1A', data(), DEFAULT_SETTINGS, true);
    expect(card.head.textContent).toContain('1000');
    expect(card.body.textContent).not.toContain('Your chance');
  });

  it('hides the rating and the solve chance on an unsolved problem with ratings hidden', () => {
    const card = parts();
    fillProblemCard(card, '1A', data(), { ...DEFAULT_SETTINGS, ratingDisplay: 'hidden', hideTags: true }, true);
    const text = `${card.head.textContent} ${card.body.textContent}`;
    expect(text).not.toContain('1000');
    expect(text).not.toContain('Your chance');
    expect(text).not.toContain('math');
    expect(text).toContain('Hidden');
  });

  it('shows the level of the rating in the color mode, without the number or a solve chance', () => {
    const card = parts();
    fillProblemCard(card, '1A', data(), { ...DEFAULT_SETTINGS, ratingDisplay: 'color', solveChance: true }, true);
    expect(card.head.querySelector('.oc-rating-level')?.getAttribute('title')).toBe('Newbie level');
    expect(card.head.outerHTML + card.body.outerHTML).not.toContain('1000');
    expect(card.body.textContent).not.toContain('Your chance');
  });

  it('in a problem row shows only facts the row lacks, and nothing for an untried problem', () => {
    const untried = parts();
    expect(
      fillProblemCard(
        untried,
        '1A',
        data({ ability: null, summary: { problems: [], log: [] } as unknown as SubmissionSummary }),
        DEFAULT_SETTINGS,
        true,
        true,
      ),
    ).toBe(false);
    const solved = parts();
    expect(
      fillProblemCard(solved, '1A', data({ summary: summary(100), hasNote: true }), DEFAULT_SETTINGS, true, true),
    ).toBe(true);
    expect(solved.body.textContent).toContain('Solved');
    expect(solved.body.textContent).toContain('Note');
    expect(solved.body.textContent).not.toContain('math');
    expect(solved.body.textContent).not.toContain('Solved by');
  });
});

const contestData = (patch: Partial<ContestCardData> = {}): ContestCardData => ({
  contests: null,
  myRatingChanges: null,
  summary: null,
  person: null,
  ...patch,
});
const change = {
  contestId: 5,
  contestName: 'Round 5',
  handle: 'me',
  rank: 42,
  ratingUpdateTimeSeconds: 0,
  oldRating: 1500,
  newRating: 1530,
};

describe('fillContestCard', () => {
  it('in a contests row shows only the user result, and nothing without one', () => {
    const card: CardParts = { head: el('div'), body: el('div') };
    const contests = { 5: [7200, 1000, 'Round 5 (Div. 2)', 1] as const };
    expect(fillContestCard(card, 5, contestData({ contests }), true).shown).toBe(false);
    expect(fillContestCard(card, 5, contestData({ contests, myRatingChanges: [change] }), true).shown).toBe(true);
    expect(card.body.textContent).toContain('Your rank');
    expect(card.body.textContent).not.toContain('Length');
  });

  it('names whose result each line is on a page of another person', () => {
    const card = parts();
    const contests = { 5: [7200, 1000, 'Round 5 (Div. 2)', 1] as const };
    const theirs = { ...change, rank: 1204, newRating: 1488 };
    const both = { ...person(NEVER), ratingChanges: [theirs] };
    fillContestCard(card, 5, contestData({ contests, myRatingChanges: [change], person: both }));
    // The viewer's submissions are not stored here, so the card does not claim that they solved 0.
    expect(lines(card).map(([who, result, , rating]) => [who, result, rating])).toEqual([
      ['alice', `Rank ${(1204).toLocaleString()}, 0 solved`, '−12'],
      ['You', 'Rank 42', '+30'],
    ]);
    expect(card.body.textContent).not.toContain('Your rank');
  });

  it('asks for no card on a contest that nothing is known about', () => {
    const card = parts();
    expect(fillContestCard(card, 5, contestData({ contests: {} })).shown).toBe(false);
    expect(card.body.textContent).toBe('');
  });
});
