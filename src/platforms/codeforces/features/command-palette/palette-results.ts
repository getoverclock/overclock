import { flagsOnPage } from '@/core/availability/page-start';
import { formatDate, timeAgo } from '@/core/format/time';
import { solveProbability } from '@/platforms/codeforces/analytics/skill-model';
import type { ContestInfoById, ProblemsetProblem } from '@/platforms/codeforces/api/queries';
import { isRatedFor } from '@/platforms/codeforces/contest-name';
import { emitPageEvent } from '@/platforms/codeforces/page-events';

import { choiceItems } from './choice-lists';
import { pickNextContest } from './next-contest';
import { nextContestRow } from './next-contest-row';
import { offeredRows } from './offered-rows';
import { pageRows } from './page-rows';
import { type PaletteData, problemItem, type ResultContext } from './palette-data';
import type { PaletteItem } from './palette-list';
import { expandContestAbbreviations } from './palette-query';
import { peopleListItems } from './people-rows';
import { todayItems, upsolveItems } from './practice-rows';
import { questionItems } from './reveal-question';
import { matchGroups, nearlyByName } from './row-match';
import { parseScope } from './search-kinds';
import { scopeItems, searchItems } from './search-results';
import { shortcutHelp } from './shortcut-help';
import { themeItems, themeQuery } from './theme-picker';

function problemsOf(data: PaletteData, contestId: number): ProblemsetProblem[] {
  if (!data.problemsByContest) {
    const byContest = new Map<number, ProblemsetProblem[]>();
    for (const p of data.problems ?? []) {
      if (!p.rating) continue;
      const list = byContest.get(p.contestId) ?? [];
      list.push(p);
      byContest.set(p.contestId, list);
    }
    data.problemsByContest = byContest;
  }
  return data.problemsByContest.get(contestId) ?? [];
}

function virtualContestItems(
  data: PaletteData,
  contests: ContestInfoById,
  filterText: string | undefined,
): PaletteItem[] {
  const raw = (filterText ?? '').trim().toLowerCase();
  const all = raw === 'all';
  const want = all ? '' : expandContestAbbreviations(raw);
  const fresh = Object.entries(contests).filter(
    ([id, c]) =>
      c[3] &&
      !data.touched.has(Number(id)) &&
      c[0] <= 3 * 3600 &&
      /Div\.|Educational|Global|Good Bye|Hello/.test(c[2]) &&
      (want ? c[2].toLowerCase().includes(want) : all || isRatedFor(c[2], data.rating)),
  );
  // How well a round fits follows from the ratings of its problems, so its order may tell them only while they show.
  const ability = all || data.settings.ratingDisplay !== 'shown' ? null : data.ability;
  const fit = !!ability && !!data.problems;
  const rows = fresh
    .map(([id, c]) => {
      const problems = ability && data.problems ? problemsOf(data, Number(id)) : [];
      const expected = ability ? problems.reduce((t, p) => t + solveProbability(ability, p.rating), 0) : 0;
      return { id, c, n: problems.length, expected };
    })
    .filter((r) => !fit || r.n >= 4);
  if (fit) {
    rows.sort(
      (a, b) =>
        Math.round(2 * Math.abs(a.expected - a.n / 2)) - Math.round(2 * Math.abs(b.expected - b.n / 2)) ||
        b.c[1] - a.c[1],
    );
  } else rows.sort((a, b) => b.c[1] - a.c[1]);
  return [
    {
      info: true,
      kind: 'Virtual',
      title: `${rows.length} rounds you have never opened${want ? ` matching "${filterText ?? ''}"` : all ? '' : ', rated for your level'}`,
    },
    {
      info: true,
      kind: 'Virtual',
      title: '',
      note: fit ? 'Best fit first. "v all" lists every round.' : 'Newest first. Type "v div. 2" or "v edu" to filter.',
    },
    ...rows.slice(0, 10).map(({ id, c, n, expected }) => ({
      kind: 'Virtual',
      title: c[2],
      sub: `${formatDate(c[1])} · ${Math.round(c[0] / 60)} min`,
      tags: fit && n ? [`expect ${expected.toFixed(1)} of ${n} solved`] : null,
      href: `/contest/${id}/virtual`,
    })),
  ];
}

/** The rows for "b" and "slot c": problems of one letter from rounds the user never opened. */
function letterPracticeItems(data: PaletteData, typedLetter: string | undefined): PaletteItem[] {
  const letter = (typedLetter ?? 'B').toUpperCase();
  const kind = `Div. 2 ${letter} problems`;
  const { contests, problems, ability } = data;
  if (!contests || !problems) return [{ info: true, kind, title: 'Loading the problem list…', loading: true }];
  const startOf = (contestId: number): number => contests[contestId]?.[1] ?? 0;
  const div2 = new Set(
    Object.entries(contests)
      .filter(([id, c]) => c[3] && c[2].includes('Div. 2') && !c[2].includes('Div. 1') && !data.touched.has(Number(id)))
      .map(([id]) => Number(id)),
  );
  const list = problems
    .filter((p) => p.index === letter && div2.has(p.contestId) && !data.solved.has(p.key) && !data.tried.has(p.key))
    .sort((a, b) => startOf(b.contestId) - startOf(a.contestId));
  const speed = ability?.speed;
  return [
    { info: true, kind, title: `${list.length} from rounds you never opened`, sub: 'Newest first' },
    ...list.slice(0, 12).map((p) => {
      const min = speed && p.rating ? Math.round(Math.exp(speed.a + (speed.b * (p.rating - ability.m)) / 100)) : 0;
      const chance = ability && p.rating ? solveProbability(ability, p.rating) : null;
      const date = formatDate(startOf(p.contestId));
      return {
        ...problemItem(data, p, kind),
        sub: p.key,
        tags:
          data.settings.ratingDisplay !== 'shown'
            ? [date]
            : [
                date,
                chance !== null && data.settings.solveChance ? `${Math.round(100 * chance)}% chance` : '',
                min ? `target ${min} min` : '',
              ].filter(Boolean),
      };
    }),
    { info: true, kind, title: '', note: 'For another letter type "slot c", from A to F.' },
  ];
}

function homeItems(context: ResultContext): PaletteItem[] {
  const { data, handle } = context;
  const items: PaletteItem[] = [];
  const next = pickNextContest(data.upcoming, data.ownRating);
  const nextRow = nextContestRow(data);
  // A contest that is found late stays where its row stood, so nothing moves under the cursor.
  const soon = next && !data.upcomingIsLate && next[2] - Date.now() / 1000 < 3600;
  if (soon) items.push(nextRow);
  items.push(...context.pageActions());
  if (!soon) items.push(nextRow);
  items.push(
    ...data.recent.slice(0, 6).map((r) => {
      const key = r.key ?? '';
      return {
        kind: 'Recent',
        title: r.title,
        sub: `${key} · ${timeAgo(r.t)}`,
        rating: r.rating,
        href: r.href,
        solved: data.solved.has(key),
        tried: !data.solved.has(key) && data.tried.has(key),
      };
    }),
  );
  items.push(...pageRows(handle));
  return items.filter((item) => !item.typedOnly);
}

/** The rows after ">": every action and setting, or with a text the actions, pages and settings that match, best first. */
function commandItems(context: ResultContext, text: string): PaletteItem[] {
  const actions = context.pageActions();
  const onThisPage = new Set(actions.flatMap((row) => row.setting ?? []));
  const others = context.commands().filter((row) => !row.searchOnly && (!row.setting || !onThisPage.has(row.setting)));
  const groups = [...Map.groupBy([...actions, ...others], (row) => row.kind).values()];
  if (!text) return groups.flat().filter((row) => !row.typedOnly);
  const found = matchGroups([...groups, pageRows(context.handle)], text);
  if (found.length) return found;
  const close = nearlyByName([...groups.flat(), ...pageRows(context.handle)], text);
  if (close.length) return close.map((row) => ({ ...row, group: 'Close matches' }));
  return [
    { info: true, kind: 'Command', title: `No command matches \u201c${text}\u201d` },
    ...offeredRows(
      [
        {
          kind: 'Command',
          feature: 'settings-panel',
          title: 'Open Customize Overclock',
          sub: 'Every setting',
          run: () => {
            emitPageEvent('oc-open-settings');
          },
        },
      ],
      flagsOnPage(),
    ),
  ];
}

/** The palette rows for a trimmed query. */
export function buildItems(query: string, context: ResultContext): PaletteItem[] {
  const { data } = context;
  if (context.question) return questionItems(context.question);
  if (query === '?') return shortcutHelp();
  const themeFilter = themeQuery(query);
  if (themeFilter !== null) {
    const themes = themeItems(themeFilter, data.settings, context.chooseTheme);
    if (themes.length) return themes;
  }
  const choices = query.includes(':') && !query.startsWith('>') ? choiceItems(context.commands(), query) : null;
  if (choices) return choices;
  const peopleList = peopleListItems(context, query);
  if (peopleList) return peopleList;
  const scope = parseScope(query);
  if (scope) return scopeItems(context, scope.kind, scope.text);
  let match: RegExpExecArray | null;
  if (
    (match = /^(?:v|virtual)(?:\s+(all|\d.*|(?:div|edu|glob|good|hello|codeforces|round).*))?$/i.exec(query)) &&
    data.contests
  ) {
    return virtualContestItems(data, data.contests, match[1]);
  }
  if ((match = /^(?:b|slot(?:\s+([a-f]))?)$/i.exec(query))) return letterPracticeItems(data, match[1]);
  if (/^(t|today)$/i.test(query)) return todayItems(context);
  if (/^(u|upsolve)$/i.test(query)) return upsolveItems(context);
  if (query.startsWith('>')) return commandItems(context, query.slice(1).trim());
  if (!query) return homeItems(context);
  return searchItems(context, query);
}
