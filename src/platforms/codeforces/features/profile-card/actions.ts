import { type Children, el } from '@/core/dom/create-element';
import { keepUntranslated } from '@/core/dom/untranslated';
import { byUser } from '@/core/dom/user-gesture';
import { emitPageEvent, onPageEvent } from '@/platforms/codeforces/page-events';
import { CUSTOMIZE_POPOVER_ID } from '@/platforms/codeforces/profile-contract';
import {
  currentReplay,
  isReplayButtonDue,
  loadRankUpScript,
  readReplay,
} from '@/platforms/codeforces/promotion/replay';
import { currentHandle } from '@/platforms/codeforces/session';
import { moveFocusAmongMenuRows } from '@/platforms/codeforces/ui/bar-menu';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { takeScrollbarRoom } from '@/platforms/codeforces/ui/scrollbar-room';

import { contributionValue, FRIEND_OF_TITLE, lateText, myFriendsArrow, myFriendsLink } from './card-parts';
import { buttonLabel, followButton } from './follow-button';
import type { HeroValues } from './hero-values';
import type { UserboxFacts } from './read-userbox';

const MORE_ICON = ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'];
const MESSAGE_ICON = ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'];

type MenuAction = readonly [label: string, run: string | ((opener: HTMLElement) => void)];

function maskEmail(email: string): string {
  const [name = '', domain = ''] = email.split('@');
  return `${name.charAt(0)}${'•'.repeat(Math.max(3, name.length - 1))}@${domain}`;
}

const submitPhoto = (event: Event): void => {
  (event.target as HTMLInputElement).form?.requestSubmit();
};

/** Asks before the photo goes. Cancel has the focus first; every way out gives it back to `opener`. */
function askToRemovePhoto(opener: HTMLElement, remove: () => void): void {
  const cancel = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost',
      'data-oc-works-alone': 'keep-photo',
      onclick: () => {
        dialog.close();
      },
    },
    'Cancel',
  );
  const dialog: HTMLDialogElement = el(
    'dialog',
    {
      class: 'oc oc-dialog',
      role: 'alertdialog',
      'aria-label': 'Remove your profile photo?',
      onclick: (event) => {
        if (event.target === dialog) dialog.close();
      },
      onclose: () => {
        opener.focus();
        void Promise.allSettled(dialog.getAnimations({ subtree: true }).map(({ finished }) => finished)).then(() => {
          dialog.remove();
          giveScrollbarRoomBack();
        });
      },
    },
    [
      el('div', { class: 'oc-dialog__title' }, 'Remove your profile photo?'),
      el('div', { class: 'oc-dialog__foot' }, [
        cancel,
        el(
          'button',
          {
            type: 'button',
            class: 'oc-button oc-button--danger',
            onclick: byUser(() => {
              dialog.close();
              remove();
            }),
          },
          'Remove photo',
        ),
      ]),
    ],
  );
  document.body.append(dialog);
  const giveScrollbarRoomBack = takeScrollbarRoom();
  dialog.showModal();
  cancel.focus();
}

/** The photo actions of the person's own profile. Each looks up Codeforces' form when it runs. */
function photoActions(box: Element, photo: string | null): MenuAction[] {
  const upload = () => box.querySelector<HTMLInputElement>('.change-title-photo-form input[type="file"]');
  const unsetForm = () => box.querySelector<HTMLFormElement>('.unset-title-photo-form form');
  const actions: MenuAction[] = [];
  if (upload()) {
    actions.push([
      'Change photo…',
      () => {
        // One shared listener: opening the file window twice must not send the form twice.
        upload()?.addEventListener('change', submitPhoto, { once: true });
        upload()?.click();
      },
    ]);
  }
  if (photo && unsetForm()) {
    actions.push([
      'Remove photo',
      (opener) => {
        askToRemovePhoto(opener, () => unsetForm()?.requestSubmit());
      },
    ]);
  }
  return actions;
}

/** The facts that a card leaves out or shows in small, at the foot of the More menu. */
function menuFacts(values: HeroValues, { lastVisit, otherLines }: UserboxFacts): HTMLElement {
  const { friends, isOwn, contribution, memberSince } = values;
  const row = (label: Children, value: Children, title?: string, name = ''): HTMLElement =>
    el('div', { class: `oc-pc-menu-fact ${name}`.trim(), title }, [
      el('dt', null, label),
      el('dd', { class: 'oc-pc-menu-fact-value' }, value),
    ]);
  return el('dl', { class: 'oc-pc-menu-facts' }, [
    friends === null ? null : row('Friend of', friends.toLocaleString('en-US'), FRIEND_OF_TITLE),
    isOwn
      ? row(
          [myFriendsLink(), myFriendsArrow()],
          lateText('my-friends', 'oc-pc-menu-fact-text'),
          undefined,
          'oc-my-friends',
        )
      : null,
    contribution ? row('Contribution', contributionValue(contribution)) : null,
    lastVisit ? row('Last visit', lastVisit.online ? 'Online' : lastVisit.text, lastVisit.exact) : null,
    memberSince ? row('Registered', memberSince.text, memberSince.exact, 'oc-pc-menu-registered') : null,
    ...otherLines.flatMap(({ text, href }) => {
      const [label = '', ...value] = text.split(':');
      return href ? [] : row(value.length ? label : text, value.join(':').trim());
    }),
  ]);
}

function moreMenu(
  facts: UserboxFacts,
  values: HeroValues,
  box: Element,
  replayPlace: HTMLElement | null,
  restoreOriginal: () => void,
): HTMLElement {
  const { links } = facts;
  const blogLabel = facts.blogEntries === null ? 'Blog' : `Blog (${String(facts.blogEntries)})`;
  const actions: (MenuAction | null)[] = [
    ...(facts.isOwn ? photoActions(box, facts.photo) : []),
    links.friends ? ['Friends', links.friends] : null,
    links.blog ? [blogLabel, links.blog] : null,
    links.comments ? ['Comments', links.comments] : null,
    links.writeEntry ? ['Write a blog entry', links.writeEntry] : null,
    links.talks ? [facts.isOwn ? 'Talks' : 'Talks with this user', links.talks] : null,
    links.settings ? ['Settings', links.settings] : null,
    ...facts.otherLines.flatMap(({ text, href }): MenuAction[] => (href ? [[text, href]] : [])),
  ];
  const menu = el('div', { role: 'menu', 'aria-label': 'More' });
  const popup = el('div', { class: 'oc-pc-menu', hidden: true }, menu);
  const known = menuFacts(values, facts);
  if (known.childElementCount) popup.append(el('div', { class: 'oc-pc-menu-sep' }), known);
  const button = el(
    'button',
    {
      type: 'button',
      class: 'oc-pc-icon-btn',
      title: 'More',
      'aria-label': 'More',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      'data-oc-works-alone': 'profile-more-menu',
      onclick: () => {
        setOpen(popup.hidden !== false);
      },
    },
    lineIcon(MORE_ICON, 16),
  );
  const wrap = el('div', { class: 'oc-pc-more' }, [button, popup]);
  const customize = el(
    'button',
    {
      type: 'button',
      class: 'oc-pc-menu-item',
      role: 'menuitem',
      onclick: () => {
        setOpen(false);
        document.querySelector<HTMLElement>(`#${CUSTOMIZE_POPOVER_ID}`)?.showPopover();
      },
    },
    'Customize profile',
  );
  menu.addEventListener('keydown', (event) => {
    moveFocusAmongMenuRows(menu, event);
  });
  const onOutside = (event: PointerEvent): void => {
    if (!wrap.contains(event.target as Node)) setOpen(false);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    setOpen(false);
    button.focus();
  };
  function setOpen(open: boolean): void {
    popup.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      // The profile panel makes Customize profile after the card is built.
      if (document.querySelector(`#${CUSTOMIZE_POPOVER_ID}`)) lastSeparator.after(customize);
      else customize.remove();
      document.addEventListener('pointerdown', onOutside, true);
      document.addEventListener('keydown', onKey, true);
      menu.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    } else {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onKey, true);
    }
  }
  for (const action of actions) {
    if (!action) continue;
    const [label, run] = action;
    menu.append(
      typeof run === 'string'
        ? el('a', { class: 'oc-pc-menu-item', href: run, role: 'menuitem' }, label)
        : el(
            'button',
            {
              type: 'button',
              class: 'oc-pc-menu-item',
              role: 'menuitem',
              onclick: byUser(() => {
                setOpen(false);
                run(button);
              }),
            },
            label,
          ),
    );
  }
  if (facts.isOwn) {
    const relive = el(
      'button',
      {
        type: 'button',
        class: 'oc-pc-menu-item',
        role: 'menuitem',
        onclick: byUser(() => {
          setOpen(false);
          emitPageEvent('oc-relive-promotion');
        }),
      },
      'Relive your promotion',
    );
    const followPromotion = (): void => {
      const replay = currentReplay();
      if (!replay || (replayPlace && replay.place === 'button')) relive.remove();
      else if (relive.parentElement !== menu) menu.prepend(relive);
    };
    followPromotion();
    // The card does not wait for the stored promotion, so it can become known after the menu is built.
    onPageEvent('oc-promotion-changed', followPromotion);
  }
  if (facts.email) {
    const { email } = facts;
    const value = keepUntranslated(el('span', { class: 'oc-pc-email' }, maskEmail(email)));
    menu.append(
      el('div', { class: 'oc-pc-menu-sep' }),
      el(
        'button',
        {
          type: 'button',
          class: 'oc-pc-menu-item',
          role: 'menuitem',
          title: 'Show and copy your email',
          'data-oc-works-alone': 'copy-email',
          onclick: () => {
            value.textContent = email;
            void navigator.clipboard.writeText(email).then(
              () => {
                value.dataset.copied = 'Copied';
              },
              () => {
                value.dataset.copied = 'Failed';
              },
            );
          },
        },
        ['Email', value],
      ),
    );
  }
  const lastSeparator = el('div', { class: 'oc-pc-menu-sep' });
  menu.append(
    lastSeparator,
    el(
      'button',
      { type: 'button', class: 'oc-pc-menu-item', role: 'menuitem', onclick: byUser(restoreOriginal) },
      'View the original Codeforces box',
    ),
  );
  return wrap;
}

/**
 * The loud button of the first three days. It keeps its place while the stored promotion and the script that draws it
 * load: a card that waits for them comes after the first paint, and then the page under it moves.
 */
function replayButton(): HTMLElement | null {
  const handle = currentHandle();
  if (!isReplayButtonDue(handle)) return null;
  const host = el('div', { class: 'oc-pc-relive', 'data-oc-holds-control': '' });
  // The person can clear the stored promotion while the page is open.
  onPageEvent('oc-promotion-changed', () => {
    if (currentReplay()?.place !== 'button') host.remove();
  });
  const draw = async (): Promise<void> => {
    await readReplay(handle);
    const replay = currentReplay();
    if (replay?.place !== 'button') {
      host.remove();
      return;
    }
    const script = await loadRankUpScript();
    script.drawReplayButton(host, replay.promotion, () => {
      emitPageEvent('oc-relive-promotion');
    });
  };
  draw().catch(() => {
    host.remove();
  });
  return host;
}

/** The buttons of the card: message and follow on another person's profile, the card picker and the More menu. */
export function heroActions(
  facts: UserboxFacts,
  values: HeroValues,
  box: Element,
  picker: HTMLButtonElement,
  restoreOriginal: () => void,
): HTMLElement {
  const replay = facts.isOwn ? replayButton() : null;
  return el('div', { class: 'oc-profile-hero-actions' }, [
    replay,
    facts.links.sendMessage
      ? el('a', { class: 'oc-pc-btn', href: facts.links.sendMessage, title: 'Message', 'aria-label': 'Message' }, [
          lineIcon(MESSAGE_ICON, 16),
          buttonLabel('Message'),
        ])
      : null,
    followButton(box),
    picker,
    moreMenu(facts, values, box, replay, restoreOriginal),
  ]);
}
