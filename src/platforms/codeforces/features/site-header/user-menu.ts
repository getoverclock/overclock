import { browser } from 'wxt/browser';

import { flagsOnPage } from '@/core/availability/page-start';
import { featureFlag } from '@/core/availability/remote-flags';
import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { getUserInfo } from '@/platforms/codeforces/api/queries';
import { newerRating, type NewPersonData, newPersonDataIn } from '@/platforms/codeforces/api/stored-person';
import { renderUserHandle } from '@/platforms/codeforces/components/user-handle/user-handle';
import { isContestRunningOnPage } from '@/platforms/codeforces/contest-clock';
import { FAVOURITE_ICON_PATHS, favouriteIcon } from '@/platforms/codeforces/favourite-icon';
import { newEntryHref, rememberNewEntryLink } from '@/platforms/codeforces/new-entry-link';
import { rememberOwnRating, savedOwnRating } from '@/platforms/codeforces/own-rating';
import { emitPageEvent, onPageEvent } from '@/platforms/codeforces/page-events';
import { currentReplay, readReplay } from '@/platforms/codeforces/promotion/replay';
import { rankOf } from '@/platforms/codeforces/ranks';
import { lastNamedHandle, rememberHandle } from '@/platforms/codeforces/signed-in-account';
import { attachBarMenu } from '@/platforms/codeforces/ui/bar-menu';
import { BAR_ICONS, PRACTICE_ICON, PRACTICE_TAB } from '@/platforms/codeforces/ui/bar-parts';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { onSettingsChanged, type Settings } from '@/settings/settings';

import { NOTES_ICON, OVERCLOCK_ICON, type SiteBar } from './site-bar';

type MenuEntry = readonly [label: string, href: string, icon: readonly string[]];

const REPLAY_ICON = ['M7 4.5v15l12-7.5z'];

const ICONS = {
  profile: ['M20 21a8 8 0 0 0-16 0', 'M12 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10z'],
  submissions: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
  practice: PRACTICE_ICON,
  friends: [
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
    'M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    'M22 21v-2a4 4 0 0 0-3-3.9',
    'M16 3.1a4 4 0 0 1 0 7.8',
  ],
  favourites: ['m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z'],
  talks: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  blog: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'],
  settings: [
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  ],
  contests: [
    'M8 2v4',
    'M16 2v4',
    'M3 10h18',
    'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  ],
  write: ['M12 5v14', 'M5 12h14'],
  comments: ['M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z', 'M9 10h6', 'M9 13.5h4'],
  teams: ['M12 3 3 8l9 5 9-5z', 'm3 13 9 5 9-5'],
  groups: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M14 14h7v7h-7z', 'M3 14h7v7H3z'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'm16 17 5-5-5-5', 'M21 12H9'],
} as const;

/** The `--rank-*` role of a rating, so the ring and the number follow the theme's rank scale. */
function rankRole(rating: number): string {
  if (!rating) return 'var(--site-text-3)';
  if (rating < 1200) return 'var(--rank-gray)';
  if (rating < 1400) return 'var(--rank-green)';
  if (rating < 1600) return 'var(--rank-cyan)';
  if (rating < 1900) return 'var(--rank-blue)';
  if (rating < 2100) return 'var(--rank-violet)';
  if (rating < 2400) return 'var(--rank-orange)';
  return 'var(--rank-red)';
}

function languageRow(): HTMLElement {
  const locale = document.documentElement.lang === 'ru' ? 'ru' : 'en';
  return el('div', { class: 'oc-barmenu__row' }, [
    el('span', { class: 'oc-barmenu__row-label' }, 'Language'),
    el('span', { class: 'oc-barmenu__choice', role: 'group', 'aria-label': 'Language' }, [
      el(
        'a',
        { href: '?locale=en', role: 'menuitem', lang: 'en', 'aria-current': locale === 'en' ? 'true' : null },
        'English',
      ),
      el(
        'a',
        { href: '?locale=ru', role: 'menuitem', lang: 'ru', 'aria-current': locale === 'ru' ? 'true' : null },
        'Русский',
      ),
    ]),
  ]);
}

const separator = (): HTMLElement => el('div', { class: 'oc-barmenu__sep', role: 'separator' });

/** A guest gets Codeforces' Enter and Register links. There is no bell, and the language choice is in More. */
function mountSignedOutTools(bar: SiteBar, chooser: HTMLElement | null): void {
  const links = [...(chooser?.querySelectorAll<HTMLAnchorElement>(':scope > div:last-child a') ?? [])];
  bar.bellSlot.remove();
  bar.tools.append(
    ...links.map((link) => el('a', { class: 'oc-bar__link', href: link.href }, link.textContent.trim())),
  );
  bar.setGuestRows(() => [separator(), languageRow()]);
}

/** Puts the picture in place of the initial once it has loaded, so a picture that fails leaves the initial. */
function showPicture(holder: HTMLElement, src: string): void {
  const picture = el('img', {
    src,
    alt: '',
    onload: () => {
      holder.replaceChildren(picture);
    },
  });
}

/** The settings the account button follows. */
export type AccountSettings = Pick<Settings, 'ratingDisplay' | 'topBar' | 'practicePage'>;

/**
 * Puts the account button into the bar: the avatar with a ring in the rank color, the rating and a menu with the
 * profile links, the tab editor, the language choice that the header flags used to offer, and Log out. A signed
 * out visitor gets Codeforces' Enter and Register links instead. The rating follows the user's rating display: its
 * number, only the color of the ring, or neither. The top bar's own option can keep the number out of the bar.
 */
export function mountAccountMenu(bar: SiteBar, saved: AccountSettings): void {
  const chooser = document.querySelector<HTMLElement>('#header .lang-chooser');
  const profileLink = chooser?.querySelector<HTMLAnchorElement>('a[href^="/profile/"]');
  const logoutLink = chooser?.querySelector<HTMLAnchorElement>('a[href$="/logout"]');
  // Pages without Codeforces' header (the 404 page, all problems on one page) show the account from the last page.
  const handle = profileLink ? profileLink.textContent.trim() : chooser ? '' : (lastNamedHandle() ?? '');
  if (chooser) rememberHandle(handle);
  if (!handle) {
    mountSignedOutTools(bar, chooser);
    return;
  }
  const initial = handle.charAt(0).toUpperCase();

  const buttonAvatar = el('span', { class: 'oc-account__avatar' }, initial);
  // The number changes inside its node: when a node leaves the page, Chrome cuts the Undo step of a person who types.
  const ratingText = document.createTextNode('');
  const buttonRating = el('span', { class: 'oc-account__rating' }, [ratingText]);
  const button = el(
    'button',
    { type: 'button', class: 'oc-account', title: handle, 'data-oc-works-alone': 'account-menu' },
    [buttonAvatar, buttonRating, lineIcon(BAR_ICONS.chevron, 14)],
  );
  const headAvatar = el('span', { class: 'oc-account__avatar oc-account__avatar--menu' }, initial);
  const headRank = el('span', { class: 'oc-barmenu__head-sub' });
  const accountHead = (rating?: number): HTMLAnchorElement => {
    const link = renderUserHandle(
      { handle, rating },
      { className: 'oc-barmenu__head', hoverCard: false, friendMark: false },
    );
    const name = el('span', { class: 'oc-barmenu__head-name' }, [...link.childNodes]);
    link.setAttribute('role', 'menuitem');
    link.replaceChildren(headAvatar, el('span', { class: 'oc-barmenu__head-text' }, [name, headRank]));
    return link;
  };
  let head = accountHead();

  let settings = saved;
  let rating = savedOwnRating(handle);
  const paintRating = (): void => {
    const display = settings.ratingDisplay;
    const known = display === 'hidden' ? null : rating;
    const title = known ? rankOf(known).title : 'Unrated';
    const nextHead = known === null ? accountHead() : accountHead(known);
    if (known === null) button.style.removeProperty('--rank');
    else button.style.setProperty('--rank', rankRole(known));
    // A handle without a rating is drawn as unrated, which has a rank colour too: `initial` takes it off the ring.
    nextHead.style.setProperty('--rank', known === null ? 'initial' : rankRole(known));
    head.replaceWith(nextHead);
    head = nextHead;
    const number = display === 'shown' && known ? String(known) : '';
    const inBar = settings.topBar.rating ? number : '';
    ratingText.data = inBar;
    if (known === null) headRank.textContent = 'Codeforces account';
    else headRank.textContent = number ? `${title} · ${number}` : title;
    button.setAttribute(
      'aria-label',
      [handle, known === null ? '' : `, ${title.toLowerCase()}`, inBar && `, rating ${inBar}`]
        .join('')
        .concat('. Open the account menu'),
    );
  };
  // Until the first answer an empty number keeps its place, so nothing in the bar moves when a rating arrives.
  const makeRoom = (): void => {
    buttonRating.hidden = settings.ratingDisplay !== 'shown' || !settings.topBar.rating || rating === 0;
  };
  makeRoom();
  paintRating();
  onSettingsChanged((next) => {
    const same = next.ratingDisplay === settings.ratingDisplay && next.topBar.rating === settings.topBar.rating;
    settings = next;
    if (same) return;
    makeRoom();
    paintRating();
  });

  const flags = flagsOnPage();
  void rememberNewEntryLink(handle);
  const entries = (): readonly (readonly MenuEntry[])[] => [
    [
      ['Profile', `/profile/${handle}`, ICONS.profile],
      ['Submissions', `/submissions/${handle}`, ICONS.submissions],
      ...(settings.practicePage && chooser && !flags.has(featureFlag('practice-view'))
        ? [['My practice', PRACTICE_TAB.href, ICONS.practice] satisfies MenuEntry]
        : []),
      ['My contests', `/contests/with/${handle}`, ICONS.contests],
      ['Friends', '/friends', ICONS.friends],
      [
        'Favourites',
        '/favourite/problems',
        favouriteIcon() === 'bookmark' ? FAVOURITE_ICON_PATHS.bookmark : ICONS.favourites,
      ],
    ],
    [
      ['Blog', `/blog/${handle}`, ICONS.blog],
      ['Write a blog entry', newEntryHref(handle), ICONS.write],
      ['Comments', `/comments/with/${handle}`, ICONS.comments],
      ['Talks', '/usertalk', ICONS.talks],
    ],
    [
      ['Teams', '/teams', ICONS.teams],
      ['Groups', `/groups/with/${handle}`, ICONS.groups],
      ['Settings', '/settings/general', ICONS.settings],
    ],
  ];

  bar.tools.append(button);
  attachBarMenu(
    button,
    (close) => {
      const replay = currentReplay();
      return [
        ...(replay?.place === 'button'
          ? [
              el(
                'button',
                {
                  type: 'button',
                  class: 'oc-barmenu__item oc-barmenu__item--relive',
                  role: 'menuitem',
                  onclick: byUser(() => {
                    close();
                    emitPageEvent('oc-relive-promotion');
                  }),
                },
                [lineIcon(REPLAY_ICON, 16), 'Relive your promotion'],
              ),
              separator(),
            ]
          : []),
        head,
        ...entries().flatMap((group) => [
          separator(),
          ...group.map(([label, href, icon]) =>
            el('a', { class: 'oc-barmenu__item', href, role: 'menuitem' }, [lineIcon(icon, 16), label]),
          ),
        ]),
        separator(),
        ...(flags.has(featureFlag('notes-view'))
          ? []
          : [
              el(
                'button',
                {
                  type: 'button',
                  class: 'oc-barmenu__item',
                  role: 'menuitem',
                  onclick: byUser(() => {
                    close();
                    emitPageEvent('oc-open-notes');
                  }),
                },
                [lineIcon(NOTES_ICON, 16), 'Notes'],
              ),
            ]),
        ...[bar.tabEditorRow(close, button)].filter((row) => row !== null),
        ...(flags.has(featureFlag('settings-panel'))
          ? []
          : [
              el(
                'button',
                {
                  type: 'button',
                  class: 'oc-barmenu__item',
                  role: 'menuitem',
                  onclick: byUser(() => {
                    close();
                    emitPageEvent('oc-open-settings');
                  }),
                },
                [lineIcon(OVERCLOCK_ICON, 16), 'Customize Overclock'],
              ),
            ]),
        languageRow(),
        ...(logoutLink
          ? [
              separator(),
              el('a', { class: 'oc-barmenu__item', href: logoutLink.href, role: 'menuitem' }, [
                lineIcon(ICONS.logout, 16),
                'Log out',
              ]),
            ]
          : []),
      ];
    },
    'end',
  );
  document.documentElement.classList.add('oc-account-menu');
  // A quiet dot until the person watched the moment again once; nothing while a contest runs on the page.
  const markReplay = (): void => {
    const replay = currentReplay();
    const isNew = replay?.place === 'button' && !replay.promotion.relived && !isContestRunningOnPage();
    button.toggleAttribute('data-oc-relive', isNew);
  };
  void readReplay(handle).then(markReplay);
  onPageEvent('oc-promotion-changed', markReplay);

  let picture = '';
  const show = (person: NewPersonData): void => {
    if (person.rating !== rating) {
      rating = person.rating;
      makeRoom();
      paintRating();
    }
    rememberOwnRating(handle, person.rating);
    if (!person.avatar || person.avatar === picture || person.avatar.includes('no-avatar')) return;
    picture = person.avatar;
    for (const holder of [buttonAvatar, headAvatar]) showPicture(holder, picture);
  };
  // An answer that comes later, such as after "Try again" on a profile, is as good as the one asked for here.
  browser.storage.onChanged.addListener((changes, area) => {
    const person = newPersonDataIn(changes, area, handle);
    if (person) show(person);
  });
  void getUserInfo(handle)
    .then(async ({ value: user, at }) => {
      if (user) show({ rating: await newerRating(handle, { value: user, at }), avatar: user.avatar });
    })
    .catch(() => undefined);
}
