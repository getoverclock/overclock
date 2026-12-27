import { el } from '@/core/dom/create-element';
import { OutsideTextError } from '@/core/features/error-log';
import { formatDate } from '@/core/format/time';
import { ageCached, cached } from '@/core/storage/cache';
import { callApi } from '@/platforms/codeforces/api/client';
import type { Submission } from '@/platforms/codeforces/api/types';
import { renderUserHandleText } from '@/platforms/codeforces/components/user-handle/user-handle';
import { isContestRunningOnPage } from '@/platforms/codeforces/contest-clock';
import { languageIcon } from '@/platforms/codeforces/languages';
import { readCodeforcesPage } from '@/platforms/codeforces/page-read';
import { currentHandle } from '@/platforms/codeforces/session';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { isOnPretests, VERDICT_LABELS } from '@/platforms/codeforces/verdicts';

import { openSolutionViewer } from './code-viewer';
import type { ProblemPageContext } from './context';
import { formatStatusDate, rankTier, shortLanguageName, shortRankTitle, type SolutionItem } from './solution-format';

interface TopSolution extends SolutionItem {
  readonly tier: number;
  readonly place: number;
}

type SolutionList = 'top' | 'friends' | 'mine';

interface SidebarState {
  open: SolutionList | null;
  items: Record<SolutionList, SolutionItem[] | null>;
  errors: Partial<Record<SolutionList, string>>;
  friendsPage: number;
  friendsDone: boolean;
  okOnly: boolean;
  gated: boolean;
}

interface SolutionLink {
  readonly label: string;
  readonly href: string;
  readonly shortcut: string;
  readonly icon: readonly string[];
}

const BOOK_ICON = ['M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z', 'M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z'];
const CODE_ICON = ['m16 18 6-6-6-6', 'm8 6-6 6 6 6'];
const CHART_ICON = ['M3 3v18h18', 'M18 17V9', 'M13 17V5', 'M8 17v-3'];
const USERS_ICON = [
  'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
  'M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  'M22 21v-2a4 4 0 0 0-3-3.87',
  'M16 3.13a4 4 0 0 1 0 7.75',
];
const TROPHY_ICON = [
  'M6 9H4.5a2.5 2.5 0 0 1 0-5H6',
  'M18 9h1.5a2.5 2.5 0 0 0 0-5H18',
  'M4 22h16',
  'M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22',
  'M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22',
  'M18 2H6v7a6 6 0 0 0 12 0z',
];
const USER_ICON = ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0'];
const LOCK_ICON = ['M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z', 'M8 11V7a4 4 0 0 1 8 0v4'];
const CHEVRON_ICON = ['m9 18 6-6-6-6'];

const SOLUTION_LISTS: readonly {
  readonly list: SolutionList;
  readonly label: string;
  readonly icon: readonly string[];
  readonly showsAcceptedCode: boolean;
  readonly needsLogin: boolean;
}[] = [
  { list: 'friends', label: 'Friends’ submissions', icon: USERS_ICON, showsAcceptedCode: true, needsLogin: true },
  { list: 'top', label: 'Top rated', icon: TROPHY_ICON, showsAcceptedCode: true, needsLogin: false },
  { list: 'mine', label: 'Mine', icon: USER_ICON, showsAcceptedCode: false, needsLogin: true },
];
const TOP_SOLUTIONS_TTL_MS = 2 * 86_400_000;
const TOP_SOLUTIONS_SHOWN = 12;

/**
 * The Solutions section in the sidebar: links to the editorial, all solutions and standings, then the top rated,
 * friends' and the user's own solutions, each opening in place and each row opening the code viewer. Signed out, only
 * the lists that need no account show. While the contest runs, the box leads to nobody else's code.
 */
export function solutionsSidebar(
  context: ProblemPageContext,
  handle: string,
  solvedHere: boolean,
  onMineFailed: () => void = () => undefined,
): ((solved: boolean) => void) | null {
  const sidebar = document.querySelector('#sidebar');
  const { problem, settings } = context;
  if (!sidebar || !settings.solutionsBox) return null;
  const isRunning = isContestRunningOnPage();
  const state: SidebarState = {
    open: null,
    items: { top: null, friends: null, mine: null },
    errors: {},
    friendsPage: 0,
    friendsDone: false,
    okOnly: true,
    gated: !isRunning && (settings.ratingDisplay !== 'shown' || settings.hideTags) && !solvedHere,
  };
  const editorial = [...sidebar.querySelectorAll<HTMLAnchorElement>('.roundbox a')].find(
    (a) => /tutorial|editorial|разбор|解説/i.test(a.textContent) || /tutorial|editorial/i.test(a.title),
  );
  const links: SolutionLink[] = [];
  if (editorial) links.push({ label: 'Editorial', href: editorial.href, shortcut: 'g e', icon: BOOK_ICON });
  if (!isRunning)
    links.push({
      label: 'All solutions',
      href: `${problem.basePath}/status/${problem.index}`,
      shortcut: 'g a',
      icon: CODE_ICON,
    });
  links.push({
    label: 'Friends standings',
    href: `${problem.basePath}/standings/friends/true`,
    shortcut: 'g f',
    icon: CHART_ICON,
  });
  if (problem.kind === 'problemset')
    links.push({ label: 'Standings', href: `${problem.basePath}/standings`, shortcut: 'g s', icon: CHART_ICON });

  const box = el('section', { class: 'oc oc-solutions', 'aria-labelledby': 'oc-solutions-title' });
  // After a box that the aside leaves out, this one would lead the aside with a line over it.
  const first = sidebar.querySelector('.roundbox.sidebox:not([data-oc-aside-off])');
  if (first) first.after(box);
  else sidebar.prepend(box);

  const panel = el('div', { class: 'oc-solutions__panel', id: 'oc-solutions-panel', role: 'region' });
  const list = el('div', { class: 'oc-solutions__items' });
  list.addEventListener('scroll', () => {
    if (state.open === 'friends' && list.scrollTop + list.clientHeight > list.scrollHeight - 60) void loadFriends();
  });

  function toggle(target: SolutionList): void {
    state.open = state.open === target ? null : target;
    draw();
    box.querySelector<HTMLElement>(`[data-list="${target}"]`)?.focus();
    void load();
  }

  function draw(): void {
    const linkRows = links.map((link) =>
      el(
        'a',
        {
          class: 'oc-solutions__row',
          href: link.href,
          title: `${link.label} (${link.shortcut})`,
          'data-oc-shortcut': link.shortcut,
        },
        [lineIcon(link.icon, 16), el('span', { class: 'oc-solutions__name' }, link.label)],
      ),
    );
    const listRows = SOLUTION_LISTS.filter(
      ({ needsLogin, showsAcceptedCode }) => (handle || !needsLogin) && !(isRunning && showsAcceptedCode),
    ).map(({ list: target, label, icon, showsAcceptedCode }) => {
      const locked = showsAcceptedCode && state.gated;
      return el(
        'button',
        {
          type: 'button',
          class: 'oc-solutions__row',
          'data-list': target,
          'aria-expanded': locked ? null : String(state.open === target),
          'aria-controls': locked ? null : panel.id,
          'aria-disabled': locked ? 'true' : null,
          title: locked ? 'Locked until you solve this problem' : null,
          onclick: () => {
            if (!locked) toggle(target);
          },
        },
        [
          lineIcon(icon, 16),
          el('span', { class: 'oc-solutions__name' }, isRunning ? 'My submissions' : label),
          el('span', { class: 'oc-solutions__meta' }, lineIcon(locked ? LOCK_ICON : CHEVRON_ICON, 16)),
        ],
      );
    });
    const gateNote = state.gated
      ? el('p', { class: 'oc-solutions__note' }, [
          'Accepted code stays locked until you solve this problem.',
          el(
            'button',
            {
              type: 'button',
              class: 'oc-button oc-button--ghost oc-button--xs',
              onclick: () => {
                state.gated = false;
                draw();
                box.querySelector<HTMLElement>('[data-list]')?.focus();
              },
            },
            'Show anyway',
          ),
        ])
      : null;
    box.replaceChildren(
      el('h2', { class: 'oc-solutions__title', id: 'oc-solutions-title' }, isRunning ? 'In this contest' : 'Solutions'),
      el('div', { class: 'oc-solutions__list' }, [...linkRows, ...listRows]),
      ...(gateNote ? [gateNote] : []),
    );
    if (!state.open) {
      panel.remove();
      return;
    }
    box.querySelector(`[data-list="${state.open}"]`)?.after(panel);
    let okOnlySwitch: HTMLElement | null = null;
    if (state.open === 'friends') {
      const checkbox = el('input', { type: 'checkbox', role: 'switch', checked: state.okOnly ? true : null });
      checkbox.addEventListener('change', () => {
        state.okOnly = checkbox.checked;
        drawList();
      });
      okOnlySwitch = el('label', { class: 'oc-switch oc-solutions__switch' }, [checkbox, 'Accepted only']);
    }
    panel.replaceChildren(...[okOnlySwitch, list].filter((node) => node !== null));
    drawList();
  }

  function drawList(): void {
    const open = state.open;
    if (!open) return;
    const items = state.items[open];
    const error = state.errors[open];
    if (error) {
      list.replaceChildren(
        el('div', { class: 'oc-empty' }, [
          error,
          el(
            'button',
            {
              type: 'button',
              class: 'oc-button oc-button--sm',
              onclick: () => {
                state.errors[open] = undefined;
                drawList();
                // The page that failed can be a later one, with the first pages already here.
                void (open === 'friends' ? loadFriends() : load());
              },
            },
            'Retry',
          ),
        ]),
      );
      return;
    }
    if (!items) {
      list.replaceChildren(
        ...Array.from({ length: 4 }, () => el('div', { class: 'oc-skeleton oc-solutions__skeleton' })),
      );
      return;
    }
    const shown = open === 'friends' && state.okOnly ? items.filter((item) => item.verdict === 'OK') : items;
    if (!shown.length) {
      const emptyText: Record<SolutionList, string> = {
        top: 'The top of the standings has no solution to show for this problem.',
        friends: state.friendsDone ? 'None of your friends has an accepted solution here yet.' : 'Loading more…',
        mine: 'You have not submitted this problem yet.',
      };
      list.replaceChildren(el('div', { class: 'oc-empty' }, emptyText[open]));
      return;
    }
    list.replaceChildren(
      ...shown.map((item, i) =>
        solutionRow(item, () => {
          void openSolutionViewer(problem.basePath, shown, i);
        }),
      ),
    );
    if (open === 'friends' && !state.friendsDone)
      list.append(el('div', { class: 'oc-solutions__more' }, el('i', { class: 'oc-spinner' })));
  }

  async function load(): Promise<void> {
    const tab = state.open;
    if (!tab || state.items[tab] || state.errors[tab]) return;
    try {
      if (tab === 'top') await loadTop();
      if (tab === 'friends') await loadFriends();
      if (tab === 'mine') await loadMine();
    } catch (error) {
      state.errors[tab] = error instanceof Error ? error.message : String(error);
      if (tab === 'mine') {
        box.setAttribute('data-oc-mine-failed', '');
        onMineFailed();
      }
    }
    if (state.open === tab) drawList();
  }

  async function loadMine(): Promise<void> {
    if (problem.kind !== 'group') {
      try {
        const params = { contestId: problem.contestId, handle, from: 1, count: 1000 };
        const submissions = await callApi('contest.status', params, { askedBy: 'press' });
        state.items.mine = submissions
          .filter((submission) => submission.problem.index === problem.index)
          .map(solutionFromApi);
        return;
      } catch (error) {
        // The API refuses private contests. Codeforces still lists the person's own submissions on a page.
        if (!(error instanceof OutsideTextError)) throw error;
      }
    }
    const list = `${problem.kind === 'problemset' ? `/contest/${problem.contestId}` : problem.basePath}/my`;
    let html: string;
    try {
      html = await readCodeforcesPage(list, 'class="status-frame-datatable"', { askedBy: 'press' });
    } catch {
      throw new Error('Could not load your submissions. "My submissions" of Codeforces may still work.');
    }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const ofProblem = new RegExp(`/problem/${problem.index}$`);
    state.items.mine = [...doc.querySelectorAll('tr[data-submission-id]')]
      .filter((row) => [...row.querySelectorAll('a')].some((link) => ofProblem.test(link.pathname)))
      .map(solutionFromStatusRow)
      .filter((item) => item !== null);
  }

  async function loadTop(): Promise<void> {
    const cacheKey = `top5:${problem.key}`;
    const top = await cached<TopSolution[]>(cacheKey, TOP_SOLUTIONS_TTL_MS, async () => {
      const doc = new DOMParser().parseFromString(
        await readCodeforcesPage(`${problem.basePath}/standings`, 'class="standings"', { askedBy: 'press' }),
        'text/html',
      );
      const column = [...(doc.querySelector('table.standings tr')?.children ?? [])].findIndex(
        (th) => th.querySelector(`a[href$="/problem/${problem.index}"]`) !== null,
      );
      if (column < 0) throw new Error('the standings have no column for this problem');
      const out: TopSolution[] = [];
      for (const row of doc.querySelectorAll('table.standings tr[participantid]')) {
        const users = row.querySelectorAll('.contestant-cell a.rated-user');
        if (users.length !== 1) continue;
        const cell = row.children[column];
        const id = cell?.getAttribute('acceptedsubmissionid');
        if (!cell || !id) continue;
        const user = users.item(0);
        const userTitle = user.getAttribute('title') ?? '';
        out.push({
          id,
          handle: user.textContent.trim(),
          userClass: user.className,
          tier: rankTier(userTitle),
          title: shortRankTitle(userTitle),
          lang: cell.getAttribute('title') ?? '',
          verdict: 'OK',
          place: out.length,
          inContest: cell.querySelector('.cell-time')?.textContent.trim() ?? '',
        });
      }
      return out.sort((x, y) => y.tier - x.tier || x.place - y.place).slice(0, TOP_SOLUTIONS_SHOWN);
    }).catch(() => null);
    if (!top || (top.stale && !top.value.length)) {
      throw new Error(
        handle
          ? 'Could not load top solutions. Friends’ submissions may still work.'
          : 'Could not load top solutions. Try again in a minute.',
      );
    }
    // Somebody may solve it a minute later, so an empty list is asked for again the next time.
    if (!top.value.length) await ageCached(cacheKey, TOP_SOLUTIONS_TTL_MS);
    state.items.top = top.value;
  }

  let friendsLoading = false;
  async function loadFriends(): Promise<void> {
    if (friendsLoading || state.friendsDone || state.errors.friends) return;
    friendsLoading = true;
    try {
      const page = state.friendsPage + 1;
      const url = `${problem.basePath}/status/${problem.index}${page > 1 ? `/page/${page}` : ''}?friends=on`;
      const doc = new DOMParser().parseFromString(
        await readCodeforcesPage(url, 'class="status-frame-datatable"', { askedBy: 'press' }),
        'text/html',
      );
      // Signed out, Codeforces has no friends to filter by, so the list would be of everybody or of nobody.
      if (!currentHandle(doc)) throw new Error('the status page is not of a signed-in user');
      const rows = [...doc.querySelectorAll('tr[data-submission-id]')]
        .map(solutionFromStatusRow)
        .filter((item) => item !== null);
      const known = new Set((state.items.friends ?? []).map((item) => item.id));
      const fresh = rows.filter((row) => !known.has(row.id));
      state.items.friends = [...(state.items.friends ?? []), ...fresh];
      state.friendsPage = page;
      const pages = [...doc.querySelectorAll('.pagination .page-index')]
        .map((index) => Number(index.getAttribute('pageindex')))
        .filter(Boolean);
      if (!fresh.length || page >= Math.max(1, ...pages)) state.friendsDone = true;
    } catch {
      state.errors.friends = 'Could not load friends’ submissions.';
    } finally {
      friendsLoading = false;
    }
    if (state.open === 'friends') drawList();
    if (state.open === 'friends' && !state.friendsDone && state.okOnly && list.scrollHeight <= list.clientHeight + 20)
      void loadFriends();
  }

  draw();
  return (solved) => {
    const gated = !isRunning && (settings.ratingDisplay !== 'shown' || settings.hideTags) && !solved;
    if (gated === state.gated) return;
    state.gated = gated;
    draw();
  };
}

function solutionFromApi(submission: Submission): SolutionItem {
  return {
    id: submission.id,
    handle: submission.author.members[0]?.handle ?? submission.author.teamName ?? '',
    verdict: submission.verdict ?? '',
    ...(submission.verdict === 'OK' && isOnPretests(submission.testset) && { onPretests: true }),
    lang: submission.programmingLanguage,
    ms: submission.timeConsumedMillis,
    kb: Math.round(submission.memoryConsumedBytes / 1024),
    at: submission.creationTimeSeconds,
    passed: submission.passedTestCount,
    type: submission.author.participantType,
  };
}

function solutionFromStatusRow(row: Element): SolutionItem | null {
  const id = row.getAttribute('data-submission-id') ?? '';
  const author = row.querySelector('.status-party-cell a.rated-user, .status-party-cell a[href^="/profile/"]');
  const verdict = row.querySelector('.submissionVerdictWrapper')?.getAttribute('submissionverdict') ?? '';
  const cells = row.children;
  if (!author) return null;
  return {
    id,
    handle: author.textContent.trim(),
    userClass: author.className,
    verdict,
    lang: cells[4]?.textContent.trim(),
    ms: parseInt(cells[6]?.textContent ?? '', 10) || 0,
    kb: parseInt(cells[7]?.textContent ?? '', 10) || 0,
    when: formatStatusDate(cells[1]?.textContent.trim().replace(/UTC.*$/, '')),
  };
}

function solutionRow(item: SolutionItem, onOpen: () => void): HTMLElement {
  const handle = renderUserHandleText(
    { handle: item.handle, rankClass: item.userClass ?? '' },
    { className: 'oc-solutions__handle' },
  );
  const verdictDot = el('i', {
    class: 'oc-sol-dot ' + (item.verdict === 'OK' ? 'is-ok' : item.verdict ? 'is-bad' : 'is-wait'),
    title: item.onPretests ? 'Pretests passed' : (VERDICT_LABELS[item.verdict] ?? item.verdict),
  });
  const at = item.at ? formatDate(item.at) : item.when;
  const details = [
    languageIcon(item.lang ?? ''),
    item.lang ? shortLanguageName(item.lang) : '',
    item.ms ? ` · ${item.ms} ms` : '',
    item.inContest ? ` · solved at ${item.inContest.replace(/^0(\d:)/, '$1')}` : '',
    at ? ` · ${at}` : '',
  ].filter(Boolean);
  return el(
    'button',
    {
      type: 'button',
      class: 'oc-solutions__item',
      disabled: item.id ? null : true,
      onclick: onOpen,
      title: item.id ? `Open ${item.handle}'s code` : '',
    },
    [
      verdictDot,
      el('span', { class: 'oc-solutions__who' }, [
        handle,
        item.title ? el('span', { class: 'oc-badge' }, item.title) : null,
      ]),
      el('span', { class: 'oc-solutions__details' }, details),
    ],
  );
}
