import { describe, expect, it } from 'vitest';

import type { RatingChange } from '@/platforms/codeforces/api/types';
import type { ProblemProgress, SubmissionLogEntry } from '@/platforms/codeforces/submission-summary';

import { contestCardModel, contestResult, formatSpan, problemStatus, timerSpentMs, visibleParts } from './card-model';

const hide = { ratingDisplay: 'hidden', hideTags: true, revealAfterSolve: true } as const;

describe('visibleParts', () => {
  it('shows everything when nothing is hidden', () => {
    expect(visibleParts({ ...hide, ratingDisplay: 'shown', hideTags: false }, false)).toEqual({
      rating: 'shown',
      tags: true,
    });
  });

  it('hides rating and tags of unsolved problems', () => {
    expect(visibleParts(hide, false)).toEqual({ rating: 'hidden', tags: false });
  });

  it('reveals them after a solve only when reveal after solve is on', () => {
    expect(visibleParts(hide, true)).toEqual({ rating: 'shown', tags: true });
    expect(visibleParts({ ...hide, revealAfterSolve: false }, true)).toEqual({ rating: 'hidden', tags: false });
  });
});

const progress = (patch: Partial<ProblemProgress>): ProblemProgress => ({
  key: '1A',
  contestId: 1,
  index: 'A',
  name: 'Theatre Square',
  rating: 1000,
  tags: [],
  problemsetName: undefined,
  solvedAt: 0,
  tries: 0,
  triesBeforeAc: 0,
  lastAt: 0,
  contestSolve: false,
  lastVerdict: '',
  ...patch,
});

describe('problemStatus', () => {
  it('reads solved, tried and new problems', () => {
    expect(problemStatus(undefined)).toEqual({ kind: 'new' });
    expect(problemStatus(progress({ solvedAt: 100, tries: 4, triesBeforeAc: 2 }))).toEqual({
      kind: 'solved',
      at: 100,
      tries: 2,
    });
    expect(problemStatus(progress({ tries: 3, lastVerdict: 'WRONG_ANSWER' }))).toEqual({
      kind: 'tried',
      tries: 3,
      lastVerdict: 'WRONG_ANSWER',
    });
  });
});

describe('contestCardModel', () => {
  const info = [7200, 1000, 'Codeforces Round 900 (Div. 2)', 0] as const;

  it('counts down to the start before the contest', () => {
    expect(contestCardModel(info, 400)).toMatchObject({ phase: 'upcoming', countdownSeconds: 600, division: 'Div. 2' });
  });

  it('counts down to the end while running', () => {
    expect(contestCardModel(info, 2000)).toMatchObject({ phase: 'running', countdownSeconds: 6200 });
  });

  it('has no countdown during system test or after', () => {
    expect(contestCardModel(info, 9000)).toMatchObject({ phase: 'testing', countdownSeconds: null });
    expect(contestCardModel([7200, 1000, 'Some Cup', 1], 9000)).toMatchObject({ phase: 'finished', division: null });
  });
});

describe('contestResult', () => {
  const change: RatingChange = {
    contestId: 5,
    contestName: 'Round 5',
    handle: 'me',
    rank: 321,
    ratingUpdateTimeSeconds: 0,
    oldRating: 1500,
    newRating: 1480,
  };
  const entry = (index: string, verdict: string, type: 'C' | 'P' = 'C'): SubmissionLogEntry => [
    5,
    index,
    verdict,
    0,
    0,
    type,
    0,
    0,
    0,
  ];

  it('joins the rating change with distinct contest solves', () => {
    const log = [
      entry('A', 'OK'),
      entry('A', 'OK'),
      entry('B', 'WRONG_ANSWER'),
      entry('C', 'OK'),
      entry('D', 'OK', 'P'),
    ];
    expect(contestResult(5, [change], log)).toEqual({ rank: 321, ratingChange: -20, solved: 2 });
  });

  it('is null when the user did not take part', () => {
    expect(contestResult(6, [change], [entry('A', 'OK')])).toBeNull();
    expect(contestResult(5, null, [entry('A', 'OK', 'P')])).toBeNull();
  });
});

describe('formatSpan', () => {
  it.each([
    [45, '45 s'],
    [125, '2 min 05 s'],
    [7200, '2 h'],
    [8100, '2 h 15 min'],
    [90_000, '1 day 1 h'],
    [-5, '0 s'],
  ])('formats %i', (seconds, text) => {
    expect(formatSpan(seconds)).toBe(text);
  });
});

describe('timerSpentMs', () => {
  it('uses the time to Accepted once solved', () => {
    expect(timerSpentMs({ spent: 900, done: true, solvedIn: 600 })).toBe(600);
    expect(timerSpentMs({ spent: 900, done: false, solvedIn: 0 })).toBe(900);
    expect(timerSpentMs(undefined)).toBe(0);
  });
});
