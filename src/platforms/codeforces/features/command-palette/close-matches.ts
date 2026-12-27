import { formatDate } from '@/core/format/time';
import { NearlyIndex } from '@/core/format/typing-errors';
import type { ContestInfo, ContestInfoById, ProblemsetProblem } from '@/platforms/codeforces/api/queries';

import { noteItem } from './note-rows';
import { pageRows } from './page-rows';
import { type PaletteData, type PaletteNote, problemItem, type ResultContext } from './palette-data';
import type { PaletteItem } from './palette-list';
import { expandContestAbbreviations, prepareNames } from './palette-query';
import { nearlyOrganizationItems, nearlyPeopleItems, placeRows } from './people-rows';
import { nearlyByName } from './row-match';
import { MAIN_ROWS } from './typed-words';

const PROBLEM_ROWS = 5;
const CONTEST_ROWS = 3;
const NOTE_ROWS = 2;
const COMMAND_ROWS = 3;
const PLACE_ROWS = 2;

/** Where a row stands among the main ones, which people mean most often; any other row goes after them. */
function mainPlace({ title }: PaletteItem): number {
  const place = MAIN_ROWS.indexOf(title);
  return place < 0 ? MAIN_ROWS.length : place;
}

type FinishedContest = readonly [id: string, contest: ContestInfo];

function indexOnce<K extends object, T>(build: (source: K) => NearlyIndex<T>): (source: K) => NearlyIndex<T> {
  const built = new WeakMap<K, NearlyIndex<T>>();
  return (source) => {
    const index = built.get(source) ?? build(source);
    built.set(source, index);
    return index;
  };
}

const problemIndex = indexOnce(
  (problems: readonly ProblemsetProblem[]) => new NearlyIndex(problems, ({ name }) => name),
);
const contestIndex = indexOnce(
  (contests: ContestInfoById) =>
    new NearlyIndex<FinishedContest>(
      Object.entries(contests)
        .filter(([, contest]) => contest[3])
        .sort((a, b) => b[1][1] - a[1][1]),
      ([, contest]) => contest[2],
    ),
);
const noteIndex = indexOnce((notes: readonly PaletteNote[]) => new NearlyIndex(notes, ({ text }) => text));

/** The steps that cut the names into words before the first key needs them, so no key waits for that. */
export function searchPreparations({ problems, contests, notes, people }: PaletteData): (() => void)[] {
  return [
    () => {
      prepareNames(problems, contests);
    },
    () => problems && problemIndex(problems),
    () => contests && contestIndex(contests),
    () => noteIndex(notes),
    () => people?.people.prepareNearly(),
    () => people?.organizations.prepareNearly(),
  ];
}

/**
 * The rows that match `query` only when a typing error is allowed. They have a group of their own under every better
 * match. People show there unless the text starts the handle or the name of somebody known, and only friends when it
 * starts any other name; everything else shows only when nothing better was found at all.
 */
export function closeMatchItems(
  context: ResultContext,
  query: string,
  { foundNothing, foundByStart }: { readonly foundNothing: boolean; readonly foundByStart: boolean },
): PaletteItem[] {
  const { data } = context;
  const lower = query.toLowerCase();
  const items = nearlyPeopleItems(data.people, query, foundByStart);
  if (foundNothing) {
    items.push(
      ...nearlyByName(
        [...context.pageActions(), ...pageRows(context.handle), ...context.commands().filter((row) => !row.isOption)],
        lower,
      )
        .sort((a, b) => mainPlace(a) - mainPlace(b))
        .slice(0, COMMAND_ROWS),
      ...nearlyByName(placeRows(context), lower).slice(0, PLACE_ROWS),
    );
    items.push(...nearlyOrganizationItems(data.people, query));
    if (data.problems) {
      const { problems } = data;
      items.push(
        ...problemIndex(problems)
          .search(lower)
          .sort((a, b) => a.name.length - b.name.length)
          .slice(0, PROBLEM_ROWS)
          .map((problem) => problemItem(data, problem)),
      );
    }
    if (data.contests) {
      items.push(
        ...contestIndex(data.contests)
          .search(expandContestAbbreviations(lower))
          .slice(0, CONTEST_ROWS)
          .map(([id, contest]) => ({
            kind: 'Contest',
            title: contest[2],
            sub: `#${id} · ${formatDate(contest[1])}`,
            href: `/contest/${id}`,
          })),
      );
    }
    items.push(
      ...noteIndex(data.notes)
        .search(lower)
        .slice(0, NOTE_ROWS)
        .map((note) => noteItem(data, note, 0)),
    );
  }
  return items.map((item) => ({ ...item, group: 'Close matches' }));
}
