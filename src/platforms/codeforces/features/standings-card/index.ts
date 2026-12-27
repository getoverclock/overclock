import { el } from '@/core/dom/create-element';
import { whenDocumentReady, whenElementParsed } from '@/core/dom/document-ready';
import { keepUntranslated } from '@/core/dom/untranslated';
import type { ContentFeature } from '@/core/features/content-feature';
import { getRatingHistory, peekContestInfo } from '@/platforms/codeforces/api/queries';
import { renderUserHandle } from '@/platforms/codeforces/components/user-handle/user-handle';
import { knownContestEnd, rememberMyRank, runningContestClock } from '@/platforms/codeforces/contest-clock';
import { readCodeforcesPage } from '@/platforms/codeforces/page-read';
import type { AskedBy } from '@/platforms/codeforces/request-pace';
import { currentHandle } from '@/platforms/codeforces/session';
import { getSettings } from '@/settings/settings';
import { count } from '@/telemetry/count';

import {
  friendsInContest,
  friendsPlaceText,
  parseStandingsRoute,
  parseStandingsRows,
  type StandingsRoute,
  type StandingsRow,
} from './standings-rows';

/** Friends shown before the "+N" button. */
const VISIBLE_FRIENDS = 6;

/** A card above contest standings: the user's place and rating change, and the friends who took part. */
export const standingsCard: ContentFeature = {
  name: 'standings-card',
  matches: (url) => parseStandingsRoute(url.pathname) !== null,
  async start(url) {
    const route = parseStandingsRoute(url.pathname);
    if (!route) return;
    const settings = getSettings();
    // Mounting the placeholder as soon as the table is parsed keeps the table where it first paints.
    await whenElementParsed('table.standings');
    const { standingsCard, showMyRankInContest } = await settings;
    if (!standingsCard) return;
    const handle = currentHandle();
    const table = document.querySelector('table.standings');
    if (!handle || !table) return;
    await showStandingsCard(route, handle, table, showMyRankInContest);
  },
};

/**
 * The card before its data: the lines of the loaded card in the same grid and fonts, two rows of friends included, so
 * the standings under it stay where they first paint in every look and width.
 */
function loadingCard(): HTMLElement {
  const line = (className: string): HTMLElement => el('div', { class: className }, '\u00a0');
  return el('section', { class: 'oc oc-stand oc-st', 'aria-busy': 'true' }, [
    el('div', { class: 'oc-st-me' }, [
      line('oc-st-label'),
      el('div', { class: 'oc-st-main' }, el('strong', {}, '\u00a0')),
      line('oc-st-note'),
    ]),
    el('div', { class: 'oc-st-friends' }, [
      line('oc-st-label'),
      el('div', { class: 'oc-st-friend-list oc-st-friend-list--loading' }, [
        line('oc-st-friend'),
        line('oc-st-friend'),
      ]),
    ]),
    el('div', { class: 'oc-st-actions oc-st-actions--loading' }, line('oc-button oc-button--sm')),
    el('div', { class: 'oc-skeleton oc-stand-skeleton' }),
  ]);
}

async function showStandingsCard(
  { basePath, contestId, gym }: StandingsRoute,
  handle: string,
  table: Element,
  showMyRankInContest: boolean,
): Promise<void> {
  const host = table.closest('.datatable') ?? table;
  const card = loadingCard();
  // The filter bar belongs to the table, so the card goes above both.
  const bar = host.previousElementSibling;
  (bar?.matches('[data-oc-filter-bar]') ? bar : host).before(card);
  await whenDocumentReady();
  const hideMyRank = !showMyRankInContest && (await runningContestClock({ contestId, gym })) !== null;

  const onFriendsView = location.pathname.includes('/friends/true');
  const show = (...content: readonly HTMLElement[]): void => {
    // The skin's own min-height is important too.
    card.style.setProperty('min-height', `${card.getBoundingClientRect().height}px`, 'important');
    card.removeAttribute('aria-busy');
    const hadFocus = card.contains(document.activeElement);
    card.replaceChildren(...content);
    if (hadFocus) card.querySelector<HTMLElement>('button, a')?.focus();
  };
  const fill = async (askedBy: AskedBy): Promise<void> => {
    let doc = document;
    if (!onFriendsView) {
      try {
        doc = await readFriendsStandings(basePath, handle, askedBy);
      } catch {
        // The page itself cannot stand in: it lists strangers, and only a part of the contest.
        show(
          ...failedCard(basePath, () => {
            card.setAttribute('aria-busy', 'true');
            void fill('press');
          }),
        );
        return;
      }
    }
    show(...(await cardContent({ basePath, contestId, gym }, handle, doc, hideMyRank)));
  };
  await fill('view');
}

/** The friends standings, which list the user and the friends. Rejects unless they are of `handle`. */
async function readFriendsStandings(basePath: string, handle: string, askedBy: AskedBy): Promise<Document> {
  const html = await readCodeforcesPage(`${basePath}/standings/friends/true`, 'class="standings"', { askedBy });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  if (currentHandle(doc).toLowerCase() !== handle.toLowerCase()) {
    throw new Error('the friends standings are not of the signed-in user');
  }
  return doc;
}

/** The card when the friends standings did not load: what is missing, and a button that asks again. */
function failedCard(basePath: string, retry: () => void): HTMLElement[] {
  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--sm',
      onclick: () => {
        if (button.getAttribute('aria-disabled')) return;
        button.setAttribute('aria-disabled', 'true');
        button.textContent = 'Loading…';
        retry();
      },
    },
    'Try again',
  );
  return [
    el('div', { class: 'oc-st-failed', role: 'status' }, [
      el('div', { class: 'oc-st-label' }, 'You and your friends'),
      el('div', { class: 'oc-st-main' }, el('span', {}, 'The friends standings did not load.')),
      el('div', { class: 'oc-st-note' }, 'Your place and your friends in this contest are not known yet.'),
    ]),
    el('div', { class: 'oc-st-actions' }, [
      button,
      el('a', { class: 'oc-button oc-button--sm', href: `${basePath}/standings/friends/true` }, 'Friends standings'),
    ]),
  ];
}

/** What the standings say about the contest, or `null` when their words are not English. */
function isOverOnPage(doc: Document): boolean | null {
  const status = doc.querySelector('.contest-status')?.textContent ?? '';
  return /[a-z]/i.test(status) ? /final standings/i.test(status) : null;
}

/**
 * True when a person without a row in the friends standings `doc` has no row in the standings at all: unofficial
 * results are shown and there is no second page.
 */
function listsEverybodyWithAResult(doc: Document): boolean {
  return (
    doc.querySelector<HTMLInputElement>('input#showUnofficial')?.checked !== false && !doc.querySelector('.page-index')
  );
}

async function cardContent(
  { basePath, contestId }: StandingsRoute,
  handle: string,
  doc: Document,
  hideMyRank: boolean,
): Promise<HTMLElement[]> {
  const onFriendsView = doc === document;
  const absenceProven = listsEverybodyWithAResult(doc);
  const { mine, friends } = friendsInContest(parseStandingsRows(doc), handle);
  const isRunning = knownContestEnd({ contestId, gym: basePath.startsWith('/gym/') }) !== null;
  // The catalog calls a contest finished also while the person is in a virtual run of it.
  const isOver = !isRunning && (isOverOnPage(doc) ?? (await peekContestInfo())?.value[contestId]?.[3] === 1);
  if (mine?.rank && !hideMyRank && isRunning) rememberMyRank(contestId, mine.overallRank);
  let delta: { change: number; newRating: number } | null = null;
  try {
    const change = (await getRatingHistory(handle)).value.find((entry) => entry.contestId === contestId);
    if (change) delta = { change: change.newRating - change.oldRating, newRating: change.newRating };
  } catch {
    // Unrated or offline.
  }

  const myRowOnThisPage = [...document.querySelectorAll('table.standings a.rated-user')]
    .find((candidate) => candidate.textContent.trim().toLowerCase() === handle.toLowerCase())
    ?.closest('tr');
  const jumpToMyRow = (row: Element): void => {
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    row.classList.remove('oc-flash');
    // Reading the layout forces a reflow, so the flash animation restarts.
    row.getBoundingClientRect();
    row.classList.add('oc-flash');
  };

  const scoreText = (row: StandingsRow): string =>
    `${row.solved} solved${row.points === null ? '' : `, ${row.points} points`}`;
  const meBlock = el(
    'div',
    { class: 'oc-st-me' },
    mine
      ? [
          el(
            'div',
            { class: 'oc-st-label' },
            mine.rank ? (mine.unofficial ? 'You, unofficial' : 'You') : 'You, after the contest',
          ),
          el('div', { class: 'oc-st-main' }, [
            hideMyRank
              ? null
              : mine.rank
                ? [el('strong', {}, `#${mine.overallRank}`), el('span', {}, 'overall')]
                : el('strong', {}, 'Practice'),
            el('span', {}, `${mine.solved} solved`),
            mine.problems.length
              ? keepUntranslated(el('span', { class: 'oc-st-probs' }, mine.problems.join(' ')))
              : null,
            mine.points === null ? null : el('span', {}, `${mine.points} points`),
            delta
              ? el(
                  'span',
                  { class: 'oc-badge ' + (delta.change >= 0 ? 'oc-badge--ok' : 'oc-badge--bad') },
                  `${delta.change >= 0 ? '+' : ''}${delta.change} → ${delta.newRating}`,
                )
              : null,
          ]),
          el(
            'div',
            { class: 'oc-st-note' },
            hideMyRank
              ? 'Your rank stays hidden until the contest ends.'
              : mine.rank
                ? friendsPlaceText(friends, mine)
                : 'Not ranked',
          ),
        ]
      : [
          el('div', { class: 'oc-st-label' }, 'You'),
          el('div', { class: 'oc-st-main' }, [
            el(
              'span',
              {},
              !absenceProven
                ? 'You are not in the friends standings.'
                : isOver
                  ? 'You did not take part.'
                  : 'You are not in the standings.',
            ),
          ]),
          isOver
            ? el(
                'div',
                { class: 'oc-st-note' },
                el('a', { class: 'oc-st-link', href: `${basePath}/virtual` }, 'Start a virtual contest'),
              )
            : null,
        ],
  );

  const resultText = (row: StandingsRow): string =>
    `${scoreText(row)}, #${row.rank} among friends${row.unofficial ? ', unofficial' : ''}`;
  const friendLink = (row: StandingsRow): HTMLElement =>
    el('span', { class: 'oc-st-friend' }, [
      row.team
        ? el('span', { class: 'oc-st-friend-name', title: `${row.members.join(', ')}: ${resultText(row)}` }, row.team)
        : renderUserHandle(
            { handle: row.handle, rankClass: row.cls },
            { className: 'oc-st-friend-name', friendMark: false, title: `${row.handle}: ${resultText(row)}` },
          ),
      el('span', { class: 'oc-st-friend-rank' }, `#${row.rank}`),
    ]);
  const friendList = el('div', { class: 'oc-st-friend-list' });
  const drawFriends = (showAll: boolean): void => {
    const shown = showAll ? friends : friends.slice(0, VISIBLE_FRIENDS);
    friendList.replaceChildren(
      ...shown.map(friendLink),
      ...(friends.length > VISIBLE_FRIENDS
        ? [
            el(
              'button',
              {
                class: 'oc-button oc-button--ghost oc-button--sm oc-st-more',
                'aria-expanded': showAll ? 'true' : 'false',
                'data-oc-works-alone': 'more-friends',
                onclick: () => {
                  drawFriends(!showAll);
                  friendList.querySelector<HTMLButtonElement>('.oc-st-more')?.focus();
                },
              },
              showAll ? 'Show fewer' : `+${friends.length - VISIBLE_FRIENDS}`,
            ),
          ]
        : []),
    );
  };
  drawFriends(false);
  const friendsBlock = el('div', { class: 'oc-st-friends' }, [
    el('div', { class: 'oc-st-label' }, `Friends in this contest · ${friends.length}`),
    friends.length
      ? friendList
      : el(
          'div',
          { class: 'oc-st-note' },
          absenceProven && isOver
            ? 'None of your friends took part.'
            : 'The friends standings list none of your friends.',
        ),
  ]);
  const myRowOnlyInFriendsView = !!mine && !myRowOnThisPage && !onFriendsView;
  const countUse = (): void => {
    count('standings_card.open');
  };
  friendsBlock.addEventListener('click', countUse);
  const actions = el('div', { class: 'oc-st-actions', onclick: countUse }, [
    onFriendsView
      ? el('a', { class: 'oc-button oc-button--sm', href: `${basePath}/standings` }, 'All standings')
      : null,
    onFriendsView || myRowOnlyInFriendsView
      ? null
      : el('a', { class: 'oc-button oc-button--sm', href: `${basePath}/standings/friends/true` }, 'Friends standings'),
    mine && myRowOnThisPage
      ? el(
          'button',
          {
            class: 'oc-button oc-button--sm',
            'data-oc-works-alone': 'jump-to-my-row',
            onclick: () => {
              jumpToMyRow(myRowOnThisPage);
            },
          },
          'Jump to my row',
        )
      : null,
    myRowOnlyInFriendsView
      ? el(
          'a',
          {
            class: 'oc-button oc-button--sm',
            href: `${basePath}/standings/friends/true`,
            title: 'Your row is not on this page. Friends standings show it next to your friends.',
          },
          'Find me in friends standings',
        )
      : null,
  ]);
  return [meBlock, friendsBlock, actions];
}
