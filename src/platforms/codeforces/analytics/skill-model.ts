/**
 * The skill model behind every solve chance in Overclock. It fits one ability number per user from contest
 * submissions with an online logistic (Elo-like) update and a variance that grows between contests.
 * Model choices and their backtests are in docs/research/analytics.md.
 */
import { browser } from 'wxt/browser';

import { mean, sigmoid, standardDeviation } from '@/core/math/statistics';

import type { ContestInfoById, ContestProblems, ProblemsetProblem } from '../api/queries';
import type { RatingChange } from '../api/types';
import { STORAGE_KEYS } from '../storage-keys';
import type { ParticipantTypeCode, SubmissionLogEntry, SubmissionSummary } from '../submission-summary';

/** Chance to fail a problem well within one's level anyway (lapse rate is 1 - LAPSE). */
const LAPSE = 0.97;
/** Elo scale: a 400 point gap is a factor of 10 in odds. */
const ELO_SCALE = Math.LN10 / 400;
const SLOPE = 1.2;
/** Ability variance added per day without contests. */
const VARIANCE_PER_DAY = 150;
/** Prior and maximum ability variance. */
const MAX_VARIANCE = 350 * 350;
/** Codeforces' hidden rating offsets for a new account's first six contests. */
const NEW_ACCOUNT_OFFSETS = [900, 550, 300, 150, 50, 0];
const SECONDS_PER_DAY = 86_400;
const DEFAULT_CONTEST_SECONDS = 7200;

/** A fitted ability: mean `m`, variance `v`, and `tl`, the Unix time of the last contest it saw. */
export interface Ability {
  readonly m: number;
  readonly v: number;
  readonly tl: number;
}

/** {@link SpeedFit} as stored: `tags` maps each tag to the log of its speed factor. */
export interface StoredSpeedFit {
  readonly a: number;
  readonly b: number;
  readonly sigma: number;
  readonly n: number;
  readonly tags: Readonly<Record<string, number>>;
}

/** One stored {@link AbilityPoint} as `[unixSeconds, theta, sd]`, rounded to whole rating points. */
export type StoredAbilityPoint = readonly [t: number, theta: number, sd: number];

/** What the profile panel saves under `STORAGE_KEYS.ability` for other pages to use. */
export interface StoredAbility extends Ability {
  readonly speed?: StoredSpeedFit | null;
  readonly traj?: readonly StoredAbilityPoint[];
  readonly stuck?: StuckCurves | null;
  readonly resubmitQuick?: number | null;
  /** Save time in milliseconds. */
  readonly at?: number;
}

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** True when `value` has the fields the readers of a stored ability use, with the types they expect. */
export function isStoredAbility(value: unknown): value is StoredAbility {
  if (typeof value !== 'object' || value === null) return false;
  const { m, v, tl, speed, traj, stuck, resubmitQuick } = value as Record<string, unknown>;
  const fit = speed as Partial<Record<keyof StoredSpeedFit, unknown>> | null | undefined;
  return (
    isFiniteNumber(m) &&
    isFiniteNumber(v) &&
    isFiniteNumber(tl) &&
    (traj === undefined || Array.isArray(traj)) &&
    (stuck === undefined || stuck === null || typeof stuck === 'object') &&
    (resubmitQuick === undefined || resubmitQuick === null || isFiniteNumber(resubmitQuick)) &&
    (fit === undefined ||
      fit === null ||
      (typeof fit === 'object' &&
        isFiniteNumber(fit.a) &&
        isFiniteNumber(fit.b) &&
        isFiniteNumber(fit.sigma) &&
        isFiniteNumber(fit.n) &&
        typeof fit.tags === 'object' &&
        fit.tags !== null))
  );
}

/** The ability the profile panel stored for `handle`, or null when none is stored or it has the wrong shape. */
export async function readStoredAbility(handle: string): Promise<StoredAbility | null> {
  const key = STORAGE_KEYS.ability(handle);
  const value = (await browser.storage.local.get<Record<string, unknown>>(key))[key];
  return isStoredAbility(value) ? value : null;
}

/** Codeforces round types, matched against the contest name in this order. */
const CONTEST_TYPES: readonly (readonly [string, RegExp])[] = [
  ['Div. 4', /Div\. 4/],
  ['Div. 3', /Div\. 3/],
  ['Educational', /Educational/],
  ['Div. 1 + 2', /Div\. 1 \+ Div\. 2|Global Round|Good Bye|Hello 20/],
  ['Div. 2', /Div\. 2/],
  ['Div. 1', /Div\. 1/],
];

/** The round type of a contest from its name, for example "Div. 2" or "Educational"; "Other" when unknown. */
export function contestType(name: string): string {
  return CONTEST_TYPES.find(([, pattern]) => pattern.test(name))?.[0] ?? 'Other';
}

/** One rated contest with the true (not displayed) ratings and the performance it implies. */
export interface RatingHistoryPoint {
  readonly t: number;
  readonly cid: number;
  readonly old: number;
  readonly new: number;
  /** The rating Codeforces displayed after the contest. */
  readonly shown: number;
  /** Performance rating implied by the change. */
  readonly perf: number;
  readonly name: string;
  readonly rank: number;
}

/** Undoes the display offsets Codeforces adds to new accounts' first six contests. */
export function trueRatingHistory(changes: readonly RatingChange[]): RatingHistoryPoint[] {
  const isNewAccount = changes.length > 0 && changes[0]?.oldRating === 0;
  return changes.map((change, i) => {
    let oldRating = change.oldRating;
    let newRating = change.newRating;
    if (isNewAccount) {
      oldRating = i === 0 ? 1400 : oldRating + (i - 1 < 6 ? (NEW_ACCOUNT_OFFSETS[i - 1] ?? 0) : 0);
      newRating += i < 6 ? (NEW_ACCOUNT_OFFSETS[i] ?? 0) : 0;
    }
    return {
      t: change.ratingUpdateTimeSeconds,
      cid: change.contestId,
      old: oldRating,
      new: newRating,
      shown: change.newRating,
      perf: oldRating + 4 * (newRating - oldRating),
      name: change.contestName,
      rank: change.rank,
    };
  });
}

/** Data the profile panel loads before any model can run. Fields are `null` until loaded. */
export interface ProfileData {
  sum: SubmissionSummary | null;
  /** Load time of `sum`, in milliseconds. */
  sumAt: number;
  me: SubmissionSummary | null;
  hist: readonly RatingChange[] | null;
  myHist?: readonly RatingChange[] | null;
  ps: readonly ProblemsetProblem[] | null;
  contests?: ContestInfoById | null;
  /** What earlier pages left in the cache about contests. It adds to the other sources and is never asked for. */
  stored?: {
    readonly contests: ContestInfoById | null;
    /** The problem lists of the newest rated contests. */
    readonly problems: ReadonlyMap<number, ContestProblems>;
  };
  errors: Record<string, string | null>;
}

/** What a model is computed for: the viewed user and whether it is the signed-in user. */
export interface ModelContext {
  readonly handle: string;
  readonly viewingSelf: boolean;
  readonly D: ProfileData;
}

/** One submission from the log, unpacked. */
export interface LogSubmission {
  readonly cid: number;
  readonly idx: string;
  readonly verdict: string;
  readonly t: number;
  readonly rel: number;
  readonly pt: ParticipantTypeCode;
  readonly passed: number;
  readonly rating: number;
  readonly team: 0 | 1;
  readonly key: string;
}

/** One problem of one contest participation: difficulty `d`, solved `y`, and solve time `tsec` in seconds. */
export interface ParticipationRow {
  readonly d: number;
  readonly y: 0 | 1;
  readonly idx: string;
  readonly tsec: number | null;
  readonly tags: readonly string[];
  readonly key: string;
  readonly tried: boolean;
  /** Ability mean just before this participation, set by {@link prepareModel}. */
  thetaBefore: number;
}

/** One contest the user took part in (rated, virtual or out of competition). */
export interface Participation {
  readonly cid: number;
  readonly pt: ParticipantTypeCode;
  readonly start: number;
  readonly dur: number;
  readonly rated: boolean;
  readonly rows: ParticipationRow[];
  readonly name: string;
}

/** Ability after each participation. */
export interface AbilityPoint {
  readonly t: number;
  readonly cid: number;
  readonly theta: number;
  readonly sd: number;
}

/** The fitted model for one user. Computed once per data version and shared by every model view. */
export interface PreparedModel {
  readonly hist: RatingHistoryPoint[];
  readonly parts: Participation[];
  readonly log: LogSubmission[];
  readonly ability: Ability;
  readonly traj: AbilityPoint[];
  readonly ratingAt: (unixSeconds: number) => number;
  readonly byContest: Map<number, ProblemsetProblem[]>;
  /** Memoized result of {@link speedFit}; `undefined` until computed. */
  speed?: SpeedFit | null;
}

let memo: { key: string; model: PreparedModel } | null = null;

function unpackLog(entry: SubmissionLogEntry): LogSubmission {
  const [cid, idx, verdict, t, rel, pt, passed, rating, team] = entry;
  return { cid, idx, verdict, t, rel, pt, passed, rating, team, key: `${cid.toString()}${idx}` };
}

/** Fits the model for the user in `context`, or returns `null` while data is still loading. Memoized. */
export function prepareModel(context: ModelContext): PreparedModel | null {
  const { D } = context;
  if (!D.sum || !D.hist || !D.ps || !D.contests) return null;
  const key = `${context.handle}:${D.sumAt.toString()}:${D.hist.length.toString()}:${D.ps.length.toString()}`;
  if (memo?.key === key) return memo.model;

  const hist = trueRatingHistory(D.hist);
  const ratedContestIds = new Set(hist.map((point) => point.cid));
  const byContest = new Map<number, ProblemsetProblem[]>();
  for (const problem of D.ps) {
    if (!problem.rating) continue;
    const list = byContest.get(problem.contestId);
    if (list) list.push(problem);
    else byContest.set(problem.contestId, [problem]);
  }
  const log = D.sum.log.map(unpackLog);

  const groups = new Map<string, { cid: number; pt: ParticipantTypeCode; start: number; subs: LogSubmission[] }>();
  for (const submission of log) {
    if (submission.pt === 'P' || submission.pt === 'M' || submission.team || submission.rel > 1e9) continue;
    const start = submission.t - submission.rel;
    const groupKey = `${submission.cid.toString()}:${submission.pt}:${Math.round(start / 600).toString()}`;
    const group = groups.get(groupKey);
    if (group) group.subs.push(submission);
    else groups.set(groupKey, { cid: submission.cid, pt: submission.pt, start, subs: [submission] });
  }

  const parts: Participation[] = [];
  for (const group of groups.values()) {
    const info = D.contests[group.cid];
    const duration = (info?.[0] ?? 0) || DEFAULT_CONTEST_SECONDS;
    const problems = byContest.get(group.cid) ?? [];
    if (problems.length === 0) continue;
    const rated = group.pt === 'C' && ratedContestIds.has(group.cid);
    const tried = new Set(group.subs.map((submission) => submission.idx));
    const rows = problems
      .filter((problem) => rated || tried.has(problem.index))
      .map((problem): ParticipationRow => {
        const accepted = group.subs
          .filter((s) => s.idx === problem.index && s.verdict === 'OK' && s.rel <= duration)
          .sort((a, b) => a.rel - b.rel)[0];
        return {
          d: problem.rating,
          y: accepted ? 1 : 0,
          idx: problem.index,
          tsec: accepted ? accepted.rel : null,
          tags: problem.tags,
          key: problem.key,
          tried: tried.has(problem.index),
          thetaBefore: 0,
        };
      });
    parts.push({ cid: group.cid, pt: group.pt, start: group.start, dur: duration, rated, rows, name: info?.[2] ?? '' });
  }
  parts.sort((a, b) => a.start - b.start);

  let abilityMean = hist.length ? Math.min(hist[0]?.old ?? 1400, 1400) : 1200;
  let variance = MAX_VARIANCE;
  let lastContestAt: number | null = null;
  const k = SLOPE * ELO_SCALE;
  const traj: AbilityPoint[] = [];
  for (const part of parts) {
    if (lastContestAt !== null) {
      variance = Math.min(MAX_VARIANCE, variance + (VARIANCE_PER_DAY * (part.start - lastContestAt)) / SECONDS_PER_DAY);
    }
    lastContestAt = part.start;
    const before = abilityMean;
    for (const row of part.rows) {
      const p = sigmoid(k * (abilityMean - row.d));
      const expected = LAPSE * p;
      const gradient = LAPSE * k * p * (1 - p);
      const weight = expected * (1 - expected);
      variance = 1 / (1 / variance + (gradient * gradient) / weight);
      abilityMean += (variance * gradient * (row.y - expected)) / weight;
      row.thetaBefore = before;
    }
    traj.push({ t: part.start, cid: part.cid, theta: abilityMean, sd: Math.sqrt(variance) });
  }

  const ability: Ability = { m: abilityMean, v: variance, tl: lastContestAt ?? Date.now() / 1000 };
  const ratingAt = (unixSeconds: number): number => {
    let rating = hist.length ? (hist[0]?.old ?? 1200) : 1200;
    for (const point of hist) {
      if (point.t <= unixSeconds) rating = point.new;
      else break;
    }
    return rating;
  };
  const model: PreparedModel = { hist, parts, log, ability, traj, ratingAt, byContest };
  memo = { key, model };
  return model;
}

/** Per-tag speed factor from {@link speedFit}: `f` above 1 means slower than expected. */
export interface TagSpeed {
  readonly t: string;
  readonly n: number;
  readonly f: number;
  readonly z: number;
}

/** Log solve time as a line in the difficulty gap: `log(minutes) = a + b * gap / 100`, with residual `sigma`. */
export interface SpeedFit {
  readonly a: number;
  readonly b: number;
  readonly sigma: number;
  readonly n: number;
  readonly tags: TagSpeed[];
}

/** Fits solve time against difficulty gap; `null` with fewer than 30 timed solves. Memoized on the model. */
export function speedFit(model: PreparedModel): SpeedFit | null {
  if (model.speed !== undefined) return model.speed;
  const points: { g: number; ly: number; tags: readonly string[] }[] = [];
  for (const part of model.parts) {
    let previous = 0;
    const solved = part.rows
      .filter((row) => row.y && row.tsec !== null && row.tsec <= part.dur)
      .sort((a, b) => (a.tsec ?? 0) - (b.tsec ?? 0));
    for (const row of solved) {
      const tsec = row.tsec ?? 0;
      const minutes = Math.max(1, (tsec - previous) / 60);
      previous = tsec;
      points.push({ g: (row.d - row.thetaBefore) / 100, ly: Math.log(minutes), tags: row.tags });
    }
  }
  if (points.length < 30) return (model.speed = null);
  const meanGap = mean(points.map((point) => point.g));
  const meanLog = mean(points.map((point) => point.ly));
  let covariance = 0;
  let gapVariance = 0;
  for (const point of points) {
    covariance += (point.g - meanGap) * (point.ly - meanLog);
    gapVariance += (point.g - meanGap) ** 2;
  }
  const b = covariance / Math.max(1e-9, gapVariance);
  const a = meanLog - b * meanGap;
  const sigma = standardDeviation(points.map((point) => point.ly - (a + b * point.g)));
  const residualsByTag = new Map<string, number[]>();
  for (const point of points) {
    for (const tag of point.tags) {
      if (tag.startsWith('*')) continue;
      const residuals = residualsByTag.get(tag) ?? [];
      residuals.push(point.ly - (a + b * point.g));
      residualsByTag.set(tag, residuals);
    }
  }
  const PRIOR = 0.35;
  const tags = [...residualsByTag]
    .filter(([, residuals]) => residuals.length >= 6)
    .map(([tag, residuals]): TagSpeed => {
      const n = residuals.length;
      const shrink = n / (n + (sigma * sigma) / (PRIOR * PRIOR));
      const estimate = shrink * mean(residuals);
      const sd = 1 / Math.sqrt(n / (sigma * sigma) + 1 / (PRIOR * PRIOR));
      return { t: tag, n, f: Math.exp(estimate), z: estimate / sd };
    })
    .sort((x, y) => y.f - x.f);
  return (model.speed = { a, b, sigma, n: points.length, tags });
}

/** Time to the next solve in a contest: `event` 1 for a solve, 0 when the contest ended first. */
export interface StuckRow {
  readonly min: number;
  readonly event: 0 | 1;
  readonly gap: number;
}

/** Kaplan-Meier survival curve as `[minutes, share still unsolved]` points, ending at `end` minutes. */
export interface SurvivalCurve {
  readonly points: (readonly [number, number])[];
  readonly end: number;
}

/** Every contest drought: minutes from the previous accept (or the start) to the next accept or the contest end. */
export function stuckRows(model: PreparedModel): StuckRow[] {
  const rows: StuckRow[] = [];
  for (const part of model.parts) {
    const done = new Set<string>();
    let previous = 0;
    const solved = part.rows
      .filter((row) => row.y && row.tsec !== null && row.tsec <= part.dur)
      .sort((a, b) => (a.tsec ?? 0) - (b.tsec ?? 0));
    for (const row of solved) {
      const tsec = row.tsec ?? 0;
      rows.push({ min: (tsec - previous) / 60, event: 1, gap: row.d - row.thetaBefore });
      previous = tsec;
      done.add(row.idx);
    }
    const rest = part.rows.filter((row) => !done.has(row.idx)).sort((a, b) => a.d - b.d);
    const easiest = rest[0];
    if (easiest && part.dur - previous > 60) {
      rows.push({ min: (part.dur - previous) / 60, event: 0, gap: easiest.d - easiest.thetaBefore });
    }
  }
  return rows;
}

/** Kaplan-Meier estimate over `input`; the curve stops once fewer than 20 rows remain at risk. */
export function kaplanMeier(input: readonly StuckRow[]): SurvivalCurve {
  const rows = input.toSorted((a, b) => a.min - b.min);
  let atRisk = rows.length;
  let survival = 1;
  let i = 0;
  const points: (readonly [number, number])[] = [[0, 1]];
  while (i < rows.length && atRisk >= 20) {
    const time = rows[i]?.min ?? 0;
    let j = i;
    let events = 0;
    while (j < rows.length && rows[j]?.min === time) {
      events += rows[j]?.event ?? 0;
      j++;
    }
    if (events) {
      survival *= 1 - events / atRisk;
      points.push([time, survival]);
    }
    atRisk -= j - i;
    i = j;
  }
  const end = i < rows.length ? (rows[i]?.min ?? 0) : (rows[rows.length - 1]?.min ?? 0);
  return { points, end };
}

function survivalAt(curve: SurvivalCurve, minutes: number): number {
  let survival = 1;
  for (const [time, value] of curve.points) {
    if (time <= minutes) survival = value;
    else break;
  }
  return survival;
}

/** Chance to solve within the next 30 minutes after `minutes` stuck; `null` past the curve's data. */
export function solveInNext30(curve: SurvivalCurve, minutes: number): number | null {
  if (minutes + 30 > curve.end) return null;
  return 1 - survivalAt(curve, minutes + 30) / Math.max(survivalAt(curve, minutes), 1e-9);
}

/** For each group, the chance to solve in the next 30 minutes at 0, 5, ..., 120 minutes stuck. */
export type StuckCurves = Partial<Record<'all' | 'easy' | 'near' | 'hard', (number | null)[]>>;

/** Survival curves of being stuck, by difficulty gap; `null` with fewer than 40 observations. */
export function stuckCurves(model: PreparedModel): StuckCurves | null {
  const rows = stuckRows(model);
  if (rows.length < 40) return null;
  const groups: readonly (readonly ['all' | 'easy' | 'near' | 'hard', (gap: number) => boolean])[] = [
    ['all', () => true],
    ['easy', (gap) => gap < -200],
    ['near', (gap) => gap >= -200 && gap < 200],
    ['hard', (gap) => gap >= 200],
  ];
  const out: StuckCurves = {};
  for (const [name, inGroup] of groups) {
    const groupRows = rows.filter((row) => inGroup(row.gap));
    if (groupRows.length < 30) continue;
    const curve = kaplanMeier(groupRows);
    out[name] = Array.from({ length: 25 }, (_, i) => {
      const value = solveInNext30(curve, i * 5);
      return value === null ? null : Math.round(value * 1000) / 1000;
    });
  }
  return out;
}

/** Share of resubmissions within 2 minutes of a rejection that were accepted; `null` with fewer than 30. */
export function quickResubmitRate(model: PreparedModel): number | null {
  const ignored = new Set(['COMPILATION_ERROR', 'SKIPPED', 'TESTING', 'CHALLENGED', 'PARTIAL']);
  const last = new Map<string, LogSubmission>();
  let quick = 0;
  let accepted = 0;
  for (const submission of model.log) {
    if (ignored.has(submission.verdict)) continue;
    const previous = last.get(submission.key);
    if (previous?.verdict === 'OK') continue;
    if (previous && submission.t - previous.t < 120) {
      quick++;
      if (submission.verdict === 'OK') accepted++;
    }
    last.set(submission.key, submission);
  }
  return quick >= 30 ? accepted / quick : null;
}

/** The ability today: the variance grows with the days since the last contest. */
export function abilityNow(ability: Ability, now = Date.now() / 1000): { m: number; v: number; sd: number } {
  const variance = Math.min(MAX_VARIANCE, ability.v + (VARIANCE_PER_DAY * (now - ability.tl)) / SECONDS_PER_DAY);
  return { m: ability.m, v: variance, sd: Math.sqrt(variance) };
}

/** Chance to solve a problem of `rating`, integrating over the uncertainty in ability (probit approximation). */
export function solveProbability(ability: Ability, rating: number, now?: number): number {
  const { m, v } = abilityNow(ability, now);
  const k = SLOPE * ELO_SCALE;
  return LAPSE * sigmoid((k / Math.sqrt(1 + (Math.PI * k * k * v) / 8)) * (m - rating));
}
