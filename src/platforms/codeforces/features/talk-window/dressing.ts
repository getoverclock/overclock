import { el } from '@/core/dom/create-element';

import { type Bubble, bubblesOf, clockOf, dayLine } from './bubbles';
import { readConversation } from './conversation';
import type { NativeTalk } from './native-talk';

const PART = 'data-oc-talk-part';
const SIDE = 'data-oc-talk-side';
/** `first` and `last` of the messages that one person wrote one after another; they change the corners. */
const PLACE = 'data-oc-talk-place';
const WINDOW = 'data-oc-talk-window';
/** The rules of Codeforces for messages, which a running talk folds. */
const RULE = 'data-oc-talk-rule';

/** The marks stay on Codeforces' elements only while the window is on; `undress` leaves the form as it was. */
export interface Dressing {
  readonly history: HTMLElement | null;
  readonly bubbles: readonly Bubble[];
  /** The part with the picture and the handle of the person who gets the message. */
  readonly person: HTMLElement | null;
  /** The handle and the picture of that person, for the other parts of the window. */
  readonly handle: string;
  readonly picture: string;
  readonly hasRules: boolean;
  /** Shows the text as a message that is on its way; the returned function takes it away again. */
  readonly showSending: (words: Node) => () => void;
  readonly undress: () => void;
}

const FIELDS = 'input:not([type=hidden]), select, textarea, button';
const SIZES = ['width', 'height', 'min-height', 'max-height', 'overflow', 'overflow-x', 'overflow-y'];

/**
 * Marks the native form for the stylesheet. The table of the form dissolves (`glue`), and its cells become the parts of
 * a message window. No element of the form is moved, because a frame that moves loads again and loses its text.
 */
export function dressTalk({ form, content, textarea, editor, frame, send }: NativeTalk, own: string): Dressing {
  const marked = new Set<Element>();
  const added: Element[] = [];
  const sending = new Set<() => void>();
  const styles: { readonly node: HTMLElement; readonly style: string | null }[] = [];
  const mark = (node: Element, part: string): void => {
    node.setAttribute(PART, part);
    marked.add(node);
  };
  /** Sizes that the site writes on the element itself would win over the stylesheet. */
  const clearSizes = (node: HTMLElement): void => {
    styles.push({ node, style: node.getAttribute('style') });
    for (const name of SIZES) node.style.removeProperty(name);
  };
  let history: HTMLElement | null = null;
  let person: HTMLElement | null = null;

  const sort = (box: Element): void => {
    for (const child of box.children) {
      if (!(child instanceof HTMLElement) || child.matches('input[type=hidden], script, style')) continue;
      if (child === editor || child === textarea) mark(child, 'editor');
      else if (child === send) mark(child, 'send');
      else if (child.contains(editor) || child.contains(send) || child.matches('table, tbody, tr')) {
        mark(child, 'glue');
        sort(child);
      } else if (child.querySelector('.talk-content')) {
        history = child;
        mark(child, 'history');
        if (child.previousElementSibling) mark(child.previousElementSibling, 'gone');
      } else if (child.matches(`:has(${FIELDS})`)) mark(child, 'field');
      else if (!child.textContent.trim() && !child.querySelector('img')) mark(child, 'gone');
      else if (!person && child.querySelector('.avatar')) {
        person = child;
        mark(child, 'person');
      } else {
        mark(child, 'note');
        if (child.querySelector('.alert li')) child.setAttribute(RULE, '');
      }
    }
  };
  sort(form);

  // The two are written in a function, which hides their type from the compiler here.
  const cell = history as HTMLElement | null;
  const them = person as HTMLElement | null;
  const name = them?.querySelector<HTMLElement>('.rated-user, a[href^="/profile/"]:not(:has(img))') ?? null;
  const handle = name?.textContent.trim() ?? '';
  const picture = them?.querySelector('img')?.src ?? '';
  // The title of a handle is "Expert lab_friend".
  const rank = name?.title.endsWith(` ${handle}`) ? name.title.slice(0, -handle.length).replace(/,?\s*$/, '') : '';
  if (name?.parentElement) mark(name.parentElement, 'person-words');
  if (name && rank) {
    const line = el('span', { class: 'oc-talk-window__rank' }, rank);
    name.after(line);
    added.push(line);
  }
  const bubbles = cell ? bubblesOf(readConversation(cell), own) : [];
  const links: HTMLElement[] = [];
  const list = cell?.querySelector<HTMLElement>('.talk-content');
  if (cell && list) {
    cell.tabIndex = 0;
    cell.setAttribute('role', 'region');
    cell.setAttribute('aria-label', cell.previousElementSibling?.textContent.trim() ?? '');
    mark(list, 'list');
    clearSizes(list);
    for (const { message, side, box, isCopy, date, isFirstOfDay, isFirst, isLast } of bubbles) {
      const { head, short } = message;
      if (isFirstOfDay && date) {
        const line = dayLine(date);
        head.before(line);
        added.push(line);
      }
      if (isCopy) {
        mark(short, 'gone');
        short.after(box);
        added.push(box);
      }
      mark(head, 'head');
      mark(box, 'text');
      box.setAttribute(SIDE, side);
      box.setAttribute(PLACE, [isFirst && 'first', isLast && 'last'].filter(Boolean).join(' '));
      if (date) {
        const clock = clockOf(date);
        box.append(clock);
        added.push(clock);
      }
      if (isLast && side === 'other' && picture) {
        const face = el('img', { class: 'oc-talk-window__face', src: picture, alt: '' });
        box.append(face);
        added.push(face);
      }
      // The head is for screen readers alone; the one in the top row links to the same profile.
      for (const link of head.querySelectorAll<HTMLElement>('a[href]')) {
        link.tabIndex = -1;
        links.push(link);
      }
    }
  }

  for (let box = form.parentElement; box && box !== content; box = box.parentElement) {
    mark(box, 'shell');
    clearSizes(box);
    box.style.removeProperty('display');
  }
  for (const node of [form, editor, frame, textarea]) clearSizes(node);
  form.setAttribute(WINDOW, cell ? 'reply' : 'new');
  content.setAttribute('data-oc-has-talk', '');
  return {
    history: cell,
    bubbles,
    person: them,
    handle,
    picture,
    hasRules: form.querySelector(`[${RULE}]`) !== null,
    showSending: (words) => {
      if (!cell || !list) return () => undefined;
      const newest = bubbles.at(-1);
      const place = newest?.box.getAttribute(PLACE) ?? '';
      const follows = newest?.side === 'own';
      if (follows) newest.box.setAttribute(PLACE, place.replace('last', '').trim());
      const box = el('div', { class: 'oc-talk-window__sending' });
      box.append(words, el('span', { class: 'oc-talk-window__time' }, 'Sending'));
      box.setAttribute(PART, 'text');
      box.setAttribute(SIDE, 'own');
      box.setAttribute(PLACE, follows ? 'last' : 'first last');
      list.append(box);
      cell.scrollTop = cell.scrollHeight;
      const takeAway = (): void => {
        box.remove();
        if (follows) newest.box.setAttribute(PLACE, place);
      };
      sending.add(takeAway);
      return takeAway;
    },
    undress: () => {
      for (const takeAway of sending) takeAway();
      for (const node of added) node.remove();
      for (const node of marked) {
        node.removeAttribute(PART);
        node.removeAttribute(SIDE);
        node.removeAttribute(PLACE);
        node.removeAttribute(RULE);
      }
      for (const link of links) link.removeAttribute('tabindex');
      for (const one of ['aria-label', 'role', 'tabindex']) cell?.removeAttribute(one);
      form.removeAttribute(WINDOW);
      content.removeAttribute('data-oc-has-talk');
      // The site shows the frame or the source; its choice may be newer than the style that was kept.
      const shown = [frame, textarea].map((node) => ({ node, display: node.style.display }));
      for (const { node, style } of styles) {
        if (style === null) node.removeAttribute('style');
        else node.setAttribute('style', style);
      }
      for (const { node, display } of shown) node.style.display = display;
    },
  };
}
