import { shortcutKeys } from '@/core/dom/keyboard';
import { isContestRunningOnPage } from '@/platforms/codeforces/contest-clock';
import type { LiveSubmission } from '@/platforms/codeforces/live-submissions';
import { emitPageEvent } from '@/platforms/codeforces/page-events';

import { type FeatureRow, offeredRows } from './offered-rows';
import type { PaletteItem } from './palette-list';
import type { PageContext } from './palette-query';
import { OTHER_NAMES } from './typed-words';

export interface PageActionContext {
  readonly page: PageContext;
  readonly lastFail: LiveSubmission | null;
  readonly editorialHref: string | null;
  readonly stepProblem: (direction: number) => void;
  /** What the remote flags switch off now. */
  readonly switchedOff?: ReadonlySet<string>;
}

const withOtherNames = <Row extends PaletteItem>(row: Row): Row => ({
  ...row,
  aliases: [...(row.aliases ?? []), ...(OTHER_NAMES[row.name ?? row.title] ?? [])],
});

/** One action per sample that presses Codeforces' own Copy button of its input. */
function copySampleActions(kind: string): PaletteItem[] {
  const buttons = [...document.querySelectorAll<HTMLElement>('.sample-test .input .input-output-copier')];
  return buttons.map((button, i) => ({
    kind,
    title: buttons.length > 1 ? `Copy sample ${String(i + 1)} input` : 'Copy sample input',
    aliases: i === 0 ? ['copy sample', 'copy', 'copy input'] : [],
    keywords: 'clipboard example test',
    typedOnly: true,
    run: () => {
      button.click();
    },
  }));
}

/** Actions for the current problem or contest page. */
export function pageActions({
  page,
  lastFail,
  editorialHref,
  stepProblem,
  switchedOff,
}: PageActionContext): PaletteItem[] {
  if (page.kind === 'problem') {
    const kind = 'This problem';
    // The Save button knows the state, and is missing when the user is signed out.
    const favourite = document.querySelector('.oc-favourite');
    const items: (FeatureRow | null)[] = [
      {
        kind,
        feature: 'problem-page',
        title: 'Write and submit',
        keys: ['s'],
        aliases: ['submit', 'submit code'],
        keywords: 'editor code paste solution send',
        run: () => {
          emitPageEvent('oc-focus-editor');
        },
      },
      {
        kind,
        title: document.documentElement.hasAttribute('data-oc-zen') ? 'Zen mode: turn off' : 'Zen mode',
        name: 'Zen mode',
        keys: ['z'],
        aliases: ['zen'],
        keywords: 'focus distraction free',
        setting: 'zenMode',
        run: () => {
          emitPageEvent('oc-zen-request');
        },
      },
      favourite && {
        kind,
        title: favourite.hasAttribute('data-oc-saved') ? 'Remove from favourites' : 'Save this problem',
        sub: 'Your Codeforces favourites',
        aliases: ['save', 'favourite', 'favorite', 'favourites', 'favorites'],
        keywords: 'saved star bookmark later remove unsave',
        run: () => {
          emitPageEvent('oc-toggle-favourite');
        },
      },
      lastFail
        ? {
            kind,
            feature: 'live-verdict',
            title: `Last failed test: ${lastFail.key} test ${(lastFail.passed || 0) + 1}`,
            name: 'Last failed test',
            sub: '',
            aliases: ['failed test'],
            keywords: 'wrong answer verdict',
            run: () => {
              emitPageEvent('oc-open-test', { id: lastFail.id });
            },
          }
        : null,
      {
        kind,
        feature: 'problem-page',
        title: 'Run samples',
        keys: shortcutKeys("Mod-'"),
        aliases: ['samples', 'run', 'run tests'],
        keywords: 'examples tests check',
        run: () => {
          emitPageEvent('oc-run-samples');
        },
      },
      ...copySampleActions(kind),
      {
        kind,
        title: 'Next problem',
        keys: [']'],
        aliases: ['next'],
        run: () => {
          stepProblem(1);
        },
      },
      {
        kind,
        title: 'Previous problem',
        keys: ['['],
        aliases: ['previous', 'prev', 'prev problem'],
        run: () => {
          stepProblem(-1);
        },
      },
      editorialHref
        ? {
            kind,
            title: 'Editorial',
            keys: ['g', 'e'],
            href: editorialHref,
            aliases: ['tutorial'],
            keywords: 'solution',
          }
        : null,
      {
        kind,
        title: 'Friends standings',
        keys: ['g', 'f'],
        href: `${page.base}/standings/friends/true`,
        keywords: 'ranking results',
      },
      isContestRunningOnPage()
        ? null
        : {
            kind,
            title: 'All accepted solutions',
            keys: ['g', 'a'],
            href: `${page.base}/status/${page.idx}?order=BY_ARRIVED_ASC`,
            aliases: ['solutions', 'accepted solutions'],
            keywords: 'status submissions',
          },
    ];
    return offeredRows(items.filter((item) => item !== null).map(withOtherNames), switchedOff);
  }
  if (page.kind === 'contest') {
    const kind = 'This contest';
    return [
      { kind, title: 'Standings', keys: ['g', 's'], href: `${page.base}/standings`, keywords: 'ranking results' },
      {
        kind,
        title: 'Friends standings',
        keys: ['g', 'f'],
        href: `${page.base}/standings/friends/true`,
        keywords: 'ranking results',
      },
      { kind, title: 'My submissions', keys: ['g', 'm'], href: `${page.base}/my`, aliases: ['submissions'] },
      ...(isContestRunningOnPage()
        ? []
        : [
            {
              kind,
              title: 'Start a virtual contest',
              sub: '',
              href: `${page.base}/virtual`,
              aliases: ['virtual contest', 'virtual participation', 'виртуальное участие'],
            },
          ]),
    ].map(withOtherNames);
  }
  return [];
}
