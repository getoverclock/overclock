import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { GRAPH_LAB_PROFILES } from './graph-profiles';
import { LAB_DIR, readFixtureIndex } from './paths';

const FIXTURES_DIR = join(LAB_DIR, 'fixtures');
const CACHE_DIR = join(LAB_DIR, 'cache');

/** A lab profile made from the low-rated profile's fixture, for cases no captured profile has. */
interface DerivedProfile {
  readonly id: string;
  readonly handle: string;
  readonly rated: boolean;
  readonly edit: (html: string) => string;
  /** Changes a saved API answer of the low-rated user, by API method (`rating` for `user.rating`). */
  readonly answers?: Readonly<Record<string, (result: readonly unknown[]) => unknown[]>>;
}

function replaceOnce(html: string, pattern: RegExp, what: string, replacement: string): string {
  if (!pattern.test(html)) throw new Error(`profile-low.html has no ${what}`);
  return html.replace(pattern, () => replacement);
}

const removeOnce = (html: string, pattern: RegExp, what: string): string => replaceOnce(html, pattern, what, '');

const PLACE_LINE =
  /\s*<div style="margin-top: 0\.5em;">\s*<div style="font-size: 0\.8em; color: #777;">[\s\S]*?<\/div>\s*<\/div>/;
const ORGANIZATION_LINE = /\s*<div[^>]*>\s*From <a href="\/ratings\/organization\/[\s\S]*?<\/div>/;

/** The newcomer's six rated contests: when each ended and the rating after it. The last one is the peak. */
const NEWCOMER_CONTESTS = [
  ['2026-08-23T17:05:00Z', 394],
  ['2026-09-13T17:05:00Z', 587],
  ['2026-10-11T17:05:00Z', 702],
  ['2026-11-01T17:05:00Z', 688],
  ['2026-11-22T17:05:00Z', 815],
  ['2026-12-13T17:05:00Z', 900],
] as const;

/** The newcomer's active days and the problems solved on each: 40 in total, at most three days in a row. */
const NEWCOMER_DAYS = [
  ['2026-08-23', 3],
  ['2026-09-05', 4],
  ['2026-09-12', 2],
  ['2026-09-13', 3],
  ['2026-10-10', 3],
  ['2026-10-11', 3],
  ['2026-10-12', 5],
  ['2026-11-01', 3],
  ['2026-11-08', 5],
  ['2026-11-22', 3],
  ['2026-12-06', 2],
  ['2026-12-13', 4],
] as const;

const seconds = (time: string): number => Date.parse(time) / 1000;

const newcomerChange = (index: number): number =>
  (NEWCOMER_CONTESTS[index]?.[1] ?? 0) - (NEWCOMER_CONTESTS[index - 1]?.[1] ?? 0);

/** The rows of the rating graph script, cut to six contests with the newcomer's dates and ratings. */
function newcomerGraph(html: string): string {
  const rows = /data\.push\((\[[\s\S]*?\])\s*\);/.exec(html)?.[1];
  if (!rows) throw new Error('profile-low.html has no rating graph rows');
  const contests = (JSON.parse(rows) as unknown[][]).slice(0, NEWCOMER_CONTESTS.length).map((row, index) => {
    const [time, rating] = NEWCOMER_CONTESTS[index] ?? ['', 0];
    return Object.assign([...row], { 0: Date.parse(time), 1: rating, 5: newcomerChange(index) });
  });
  const peak = NEWCOMER_CONTESTS.at(-1);
  return html
    .replace(rows, () => JSON.stringify(contests).replaceAll('</', '<\\/'))
    .replace(
      /(data\.push\(\[\s*\[\s*)\d+,\s*908/,
      (_, start: string) => `${start}${Date.parse(peak?.[0] ?? '')}, ${peak?.[1] ?? 0}`,
    );
}

/** The low-rated user's first 40 solved problems and the tries before each, moved to the newcomer's active days. */
function newcomerSubmissions(result: readonly unknown[]): unknown[] {
  const days = NEWCOMER_DAYS.flatMap(([day, solved]) => Array.from({ length: solved }, () => day));
  const solved = new Set<string>();
  const moved: unknown[] = [];
  for (const [index, submission] of [...(result as LabSubmission[])].reverse().entries()) {
    const day = days[solved.size];
    if (!day) break;
    moved.unshift({ ...submission, creationTimeSeconds: seconds(`${day}T15:00:00Z`) + index });
    if (submission.verdict === 'OK') solved.add(submission.problem.name);
  }
  return moved;
}

interface LabSubmission {
  readonly verdict: string;
  readonly problem: { readonly name: string };
}

const NEWCOMER_COUNTS = ['40 problems', '40 problems', '6 problems', '3 days', '3 days', '1 days'];

/** The low-rated user's rating now and at its highest, as the fixture shows them. */
const LOW_RATING = 865;
const LOW_PEAK = 908;

/**
 * The low-rated profile with every rating `points` higher, so the current and the highest one fall in another rank.
 * The changes of each contest stay as they are.
 */
function raisedProfile(id: string, handle: string, points: number, title: string, color: string): DerivedProfile {
  const lower = title.toLowerCase();
  return {
    id,
    handle,
    rated: true,
    edit: (html) => {
      let out = replaceOnce(
        html,
        /<span class="user-gray">Newbie <\/span>/,
        'rank title',
        `<span class="user-${color}">${title} </span>`,
      );
      out = replaceOnce(
        out,
        new RegExp(`title="Newbie ${handle}" class="rated-user user-gray"`),
        'handle link',
        `title="${title} ${handle}" class="rated-user user-${color}"`,
      );
      out = out.replace(/<img[^>]*rating-24x24\.png[\s\S]*?<\/li>/, (line) =>
        line
          .replaceAll('user-gray', `user-${color}`)
          .replace('newbie, ', `${lower}, `)
          .replace(`>${String(LOW_RATING)}<`, `>${String(LOW_RATING + points)}<`)
          .replace(`>${String(LOW_PEAK)}<`, `>${String(LOW_PEAK + points)}<`),
      );
      const rows = /data\.push\((\[[\s\S]*?\])\s*\);/.exec(out)?.[1];
      if (!rows) throw new Error('profile-low.html has no rating graph rows');
      const contests = (JSON.parse(rows) as unknown[][]).map((row) =>
        Object.assign([...row], { 1: Number(row[1]) + points }),
      );
      return out
        .replace(rows, () => JSON.stringify(contests).replaceAll('</', '<\\/'))
        .replace(/(data\.push\(\[\s*\[\s*\d+,\s*)908/, (_, start: string) => `${start}${String(LOW_PEAK + points)}`);
    },
    answers: {
      rating: (result) =>
        (result as { oldRating: number; newRating: number }[]).map((change, index) => ({
          ...change,
          oldRating: index === 0 ? change.oldRating : change.oldRating + points,
          newRating: change.newRating + points,
        })),
    },
  };
}

/**
 * The derived profiles: an unrated user, a rated user who gives no organization, city or country, a newcomer at the
 * peak after six contests with no picture and no place either, a pupil and a master.
 */
const DERIVED_PROFILES: readonly DerivedProfile[] = [
  {
    id: 'profile-unrated',
    handle: 'oc_lab_unrated',
    rated: false,
    edit: (html) => {
      let out = html.replace(
        /<div class="user-rank">\s*<span class="user-\w+">[^<]*<\/span>/,
        '<div class="user-rank">\n                    <span class="user-black">Unrated </span>',
      );
      out = out.replace(
        /title="\w[\w ]* (oc_lab_unrated)" class="rated-user user-\w+"/,
        'title="Unrated $1" class="rated-user user-black"',
      );
      out = removeOnce(out, /\s*<li>\s*<img[^>]*rating-24x24\.png[\s\S]*?<\/li>/, 'Contest rating line');
      out = out.replace(ORGANIZATION_LINE, '');
      out = removeOnce(
        out,
        /\s*<div class="roundbox {2}borderTopRound borderBottomRound" style="padding:2em 1em 0 1em;margin-top:1em;">[\s\S]*?<div id="usersRatingGraphPlaceholder"[^>]*><\/div>\s*<\/div>/,
        'rating graph box',
      );
      return removeOnce(
        out,
        /\s*<script data-nocturne="true"> \$\(function \(\) \{\s*\$\("#typeSelectForm select"\)[\s\S]*?\}\); <\/script>/,
        'rating graph script',
      );
    },
  },
  {
    id: 'profile-bare',
    handle: 'oc_lab_bare',
    rated: true,
    edit: (html) => removeOnce(html, PLACE_LINE, 'city and country line').replace(ORGANIZATION_LINE, ''),
  },
  {
    id: 'profile-newcomer',
    handle: 'oc_lab_newcomer',
    rated: true,
    edit: (html) => {
      let out = removeOnce(html, PLACE_LINE, 'city and country line').replace(ORGANIZATION_LINE, '');
      out = replaceOnce(
        out,
        /https:\/\/codeforces\.com\/userpic\.codeforces\.org\/\d+\/title\/\w+\.jpg/,
        'title photo',
        '//codeforces.com/userpic.codeforces.org/no-title.jpg',
      );
      out = replaceOnce(out, />865<\/span>/, 'rating', '>900</span>');
      out = replaceOnce(out, />908<\/span>/, 'highest rating', '>900</span>');
      out = replaceOnce(
        out,
        /title="Sep\/23\/2023 21:52">3 years ago/,
        'registration time',
        'title="Aug/20/2026 21:52">4 months ago',
      );
      out = newcomerGraph(out);
      const counts = NEWCOMER_COUNTS.values();
      out = out.replace(
        /(_UserActivityFrame_counterValue">)\d+ (?:problems|days)/g,
        (_, start: string) => `${start}${counts.next().value ?? ''}`,
      );
      const activity = Object.fromEntries(NEWCOMER_DAYS.map(([day, solved]) => [day, { items: [solved] }]));
      return replaceOnce(
        out,
        /(?<=calendar_yearview_blocks\(\{\s*data: )\{(?:\s*"\d{4}-\d\d-\d\d": \{\s*items: \[\s*\d+\s*\]\s*\},?)*\s*\}/,
        'activity data',
        JSON.stringify(activity, null, 1),
      );
    },
    answers: {
      rating: (result) =>
        result.slice(0, NEWCOMER_CONTESTS.length).map((change, index) => ({
          ...(change as object),
          ratingUpdateTimeSeconds: seconds(NEWCOMER_CONTESTS[index]?.[0] ?? ''),
          oldRating: NEWCOMER_CONTESTS[index - 1]?.[1] ?? 0,
          newRating: NEWCOMER_CONTESTS[index]?.[1] ?? 0,
        })),
      status: newcomerSubmissions,
    },
  },
  raisedProfile('profile-pupil', 'oc_lab_pupil', 435, 'Pupil', 'green'),
  raisedProfile('profile-master', 'oc_lab_master', 1285, 'Master', 'orange'),
];

function cacheKey(path: string): string {
  return createHash('sha1').update(path).digest('hex');
}

/**
 * Writes the derived profile pages next to the captured fixtures, registers them in the fixture index (not in
 * `LAB_PAGES`, so sweeps keep their page lists) and copies the low-rated user's saved API answers to their handles.
 */
export function writeDerivedProfiles(
  profiles: readonly DerivedProfile[] = [...DERIVED_PROFILES, ...GRAPH_LAB_PROFILES],
): string[] {
  const index = readFixtureIndex();
  const lowHandle = index.vars['low-handle'];
  if (!lowHandle) throw new Error('the fixture index has no low-handle');
  const source = readFileSync(join(FIXTURES_DIR, 'profile-low.html'), 'utf8');
  const saved = readdirSync(CACHE_DIR)
    .filter((file) => file.endsWith('.json'))
    .map((file) => ({ file, meta: JSON.parse(readFileSync(join(CACHE_DIR, file), 'utf8')) as { path: string } }))
    .filter(({ meta }) => meta.path.startsWith('/api/') && meta.path.includes(`handle=${lowHandle}`));
  const written: string[] = [];
  for (const profile of profiles) {
    const html = profile.edit(source.replaceAll(lowHandle, profile.handle));
    const file = `${profile.id}.html`;
    writeFileSync(join(FIXTURES_DIR, file), html);
    index.pages[profile.id] = { path: `/profile/${profile.handle}`, file, status: 200 };
    for (const { file: metaFile, meta } of saved) {
      const path = meta.path.replace(`handle=${lowHandle}`, `handle=${profile.handle}`);
      const key = cacheKey(path);
      const answer = readFileSync(join(CACHE_DIR, metaFile.replace(/\.json$/, '.body')), 'utf8');
      const change = profile.answers?.[/^\/api\/user\.(\w+)/.exec(path)?.[1] ?? ''];
      const body =
        !profile.rated && path.startsWith('/api/user.rating?')
          ? '{"status":"OK","result":[]}'
          : change
            ? JSON.stringify({ status: 'OK', result: change((JSON.parse(answer) as { result: unknown[] }).result) })
            : answer;
      writeFileSync(join(CACHE_DIR, `${key}.body`), body);
      writeFileSync(join(CACHE_DIR, `${key}.json`), JSON.stringify({ ...meta, path }));
    }
    written.push(`/profile/${profile.handle}`);
  }
  writeFileSync(join(FIXTURES_DIR, 'index.json'), JSON.stringify(index, null, 2) + '\n');
  return written;
}
