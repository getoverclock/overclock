import { el } from '@/core/dom/create-element';
import { formatShortDate, timeAgoShort } from '@/core/format/time';
import type { PostActivity } from '@/platforms/codeforces/recent-activity';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';

import type { SkinAdapter } from './adapter';
import { ICON_PATHS } from './bitmap-icons';

/** Attribute on an entry of the recent actions in the aside once its cells are in place. */
const ACTION_ATTRIBUTE = 'data-oc-aside-action';
/** Attribute on an entry with comments the user has not seen. */
const NEW_ATTRIBUTE = 'data-oc-new';
/** Attribute on the list while only its first rows show. */
const SHORT_ATTRIBUTE = 'data-oc-short-list';
/** Rows before "Show 15 more". `:--oc-sidebar-feed-item-later` in catalog/sidebar.css hides the others. */
const ROWS_SHOWN = 10;

/**
 * Codeforces' names for its marks, and what each says about the post, the most telling first: a row shows one icon.
 * The handle is the author, not who acted.
 */
const MARK_WORDS: ReadonlyMap<string, string> = new Map([
  ['Necropost', 'New comment on an old post'],
  ['New comment(s)', 'New comments'],
  ['Text created or updated', 'Post published or edited'],
]);

type Undo = () => void;
const drawn = new WeakMap<Element, Undo>();
/** Lists the user opened; they stay open when the look changes. */
const openLists = new WeakSet<Element>();

let activity: ReadonlyMap<number, PostActivity> = new Map();

const isUser = (node: Node): node is HTMLAnchorElement =>
  node instanceof HTMLAnchorElement && node.matches('.rated-user, [href^="/profile/"]');
/** Codeforces' image of a mark, also inside a link. A drawn icon stands beside its image and moves with it. */
const imageOf = (node: Node): HTMLImageElement | null =>
  node instanceof HTMLImageElement
    ? node
    : node instanceof HTMLAnchorElement && !node.textContent.trim()
      ? node.querySelector('img')
      : null;
const nativeWords = (image: HTMLImageElement): string => image.title || image.alt;
const rankOf = (image: HTMLImageElement): number => {
  const rank = [...MARK_WORDS.keys()].indexOf(nativeWords(image));
  return rank < 0 ? MARK_WORDS.size : rank;
};

function mark(node: Element, words: string): Element {
  // A link keeps its role, so its name has to come from the picture inside it.
  const holder = el('span', { class: 'oc-aside-action__mark', role: 'img', 'aria-label': words, title: words });
  const icon = node.nextElementSibling;
  if (node instanceof HTMLAnchorElement) {
    holder.append(...node.childNodes);
    node.append(holder);
    return node;
  }
  holder.append(node);
  if (icon?.matches('.oc-ico')) holder.append(icon);
  return holder;
}

/** Writes what Codeforces' API said about the post of `entry` into the columns that wait for it. */
function writeActivity(entry: Element): void {
  const id = /\/blog\/entry\/(\d+)/.exec(entry.querySelector(':scope > a')?.getAttribute('href') ?? '')?.[1];
  const known = activity.get(Number(id));
  const time = entry.querySelector<HTMLTimeElement>(':scope > .oc-aside-action__time');
  const count = entry.querySelector(':scope > .oc-aside-action__new');
  if (!known || !time || !count) return;
  const date = new Date(known.newestAt * 1000);
  time.textContent = timeAgoShort(date.getTime());
  time.dateTime = date.toISOString();
  time.title = formatShortDate(date, new Date());
  count.textContent = known.newComments ? `${String(known.newComments)} new` : '';
  entry.toggleAttribute(NEW_ATTRIBUTE, known.newComments > 0);
}

/** Fills the times and the counts of new comments, now and in the rows that "Show 15 more" draws later. */
export function showActivity(posts: ReadonlyMap<number, PostActivity>): void {
  activity = posts;
  for (const entry of document.querySelectorAll(`#sidebar .recent-actions [${ACTION_ATTRIBUTE}]`)) writeActivity(entry);
}

const OWN_PARTS = 'br, .oc-ico, oc-friend-mark';

/** True for a row that stays out of sight until the user asks for it. */
function isHeldBack(entry: Element): boolean {
  const item = entry.closest('.recent-actions li');
  const list = item?.closest('.recent-actions');
  if (!item?.parentElement || !list || openLists.has(list)) return false;
  return [...item.parentElement.children].indexOf(item) >= ROWS_SHOWN;
}

/**
 * Lays out one recent action as a row of a table: an icon for what happened, the title of the post over its author,
 * the count of new comments and the time. An Edu entry names the course and the lesson: the lesson is the title and
 * the course stands after the author. Codeforces' own links and images are moved, never copied, so the hover card and
 * the friend star stay with the handle.
 */
function drawAction(entry: HTMLElement): void {
  if (drawn.has(entry) || isHeldBack(entry)) return;
  const original = [...entry.childNodes];
  const user = original.find(isUser);
  const links = original.filter(
    (node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement && !isUser(node) && !imageOf(node),
  );
  const title = links.pop();
  if (!title) return;
  // An entry with words or parts of a kind we do not know stays as Codeforces draws it.
  const hasMore = original.some((node) =>
    node instanceof Element
      ? !(node instanceof HTMLAnchorElement || isUser(node) || imageOf(node) !== null || node.matches(OWN_PARTS))
      : /\p{L}{2}/u.test(node.textContent ?? ''),
  );
  if (hasMore) return;

  const by = el('div', { class: 'oc-aside-action__by' });
  if (user) {
    const who = el('span', { class: 'oc-aside-action__who' });
    const star = user.nextElementSibling;
    who.append(user);
    // The star is put right after the handle, now or when the friend list arrives.
    if (star?.localName === 'oc-friend-mark') who.append(star);
    by.append(who);
  }
  by.append(...links);

  const marks = original
    .flatMap((node) => {
      const image = imageOf(node);
      return image ? [{ node: node as Element, image }] : [];
    })
    .toSorted((a, b) => rankOf(a.image) - rankOf(b.image));
  const linkContents = marks
    .filter(({ node }) => node instanceof HTMLAnchorElement)
    .map(({ node }) => [node, [...node.childNodes]] as const);
  const [first] = marks;
  const words = marks.map(({ image }) => MARK_WORDS.get(nativeWords(image)) ?? nativeWords(image));
  const icon = el('span', { class: 'oc-aside-action__icon' });
  if (first) {
    const isOldPost = nativeWords(first.image) === 'Necropost';
    icon.append(mark(first.node, words.filter((word) => !isOldPost || word !== 'New comments').join(', ')));
    // The other images wait out of sight, each with the icon that was drawn for it.
    const others = marks.slice(1).flatMap(({ node }) => {
      const drawnIcon = node.nextElementSibling;
      return drawnIcon?.matches('.oc-ico') ? [node, drawnIcon] : [node];
    });
    if (others.length) icon.append(el('span', { hidden: true }, others));
  } else {
    icon.append(
      el('span', { class: 'oc-aside-action__mark', role: 'img', 'aria-label': 'New comment', title: 'New comment' }, [
        lineIcon(ICON_PATHS.comment),
      ]),
    );
  }

  const tip = title.getAttribute('title');
  if (tip === null) title.title = title.textContent.replace(/\s+/g, ' ').trim();
  entry.replaceChildren(
    icon,
    title,
    by,
    el('span', { class: 'oc-aside-action__new' }),
    el('time', { class: 'oc-aside-action__time' }),
  );
  entry.setAttribute(ACTION_ATTRIBUTE, '');
  writeActivity(entry);
  drawn.set(entry, () => {
    for (const [link, parts] of linkContents) link.replaceChildren(...parts);
    // A star that came or went since then stays with the handle.
    const star = by.querySelector('oc-friend-mark');
    entry.replaceChildren(...original.filter((node) => node.nodeName.toLowerCase() !== 'oc-friend-mark'));
    if (star) user?.after(star);
    if (tip === null) title.removeAttribute('title');
    entry.removeAttribute(ACTION_ATTRIBUTE);
    entry.removeAttribute(NEW_ATTRIBUTE);
  });
}

/** Draws the recent actions of the aside, on home, the blog pages and Edu, as a table without lines. */
export const asideActions: SkinAdapter = {
  name: 'aside-actions',
  selector:
    '#sidebar > .sidebox > .recent-actions li > div, #sidebar > .sidebox ._EduRecentActionCommentEntryFrame_comment',
  reason:
    'Codeforces writes an entry as one sentence, "handle → title", with loose arrows between the links, so the titles start at a different place in every row.',
  looks: 'skinned',
  when: 'parsed',
  adapt: drawAction,
  revert(entry) {
    const undo = drawn.get(entry);
    drawn.delete(entry);
    undo?.();
  },
};

const moreButtons = new WeakMap<Element, HTMLElement>();

/** Shows the first ten recent actions, and the others on a press. The other rows are drawn only then. */
export const asideActionsMore: SkinAdapter = {
  name: 'aside-actions-more',
  selector: '#sidebar > .sidebox > .recent-actions',
  reason: 'Rows that wait for a press need a button and its handler.',
  looks: 'skinned',
  when: 'parsed',
  adapt(list) {
    const later = [...list.querySelectorAll<HTMLElement>(':scope > ul > li')].slice(ROWS_SHOWN);
    if (!later.length || openLists.has(list)) return;
    const button = el(
      'button',
      {
        class: 'oc-aside-more',
        type: 'button',
        'data-oc-works-alone': 'more-recent-actions',
        onclick: () => {
          openLists.add(list);
          for (const item of later)
            for (const entry of item.querySelectorAll<HTMLElement>(':scope > div')) drawAction(entry);
          list.removeAttribute(SHORT_ATTRIBUTE);
          button.remove();
          moreButtons.delete(list);
          later[0]?.querySelector<HTMLElement>(`[${ACTION_ATTRIBUTE}] > a`)?.focus();
        },
      },
      [`Show ${String(later.length)} more`, lineIcon(['m6 9 6 6 6-6'], 14)],
    );
    list.setAttribute(SHORT_ATTRIBUTE, '');
    list.querySelector(':scope > ul')?.after(button);
    moreButtons.set(list, button);
  },
  revert(list) {
    moreButtons.get(list)?.remove();
    moreButtons.delete(list);
    list.removeAttribute(SHORT_ATTRIBUTE);
  },
};
