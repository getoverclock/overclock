import { el } from '@/core/dom/create-element';
import { applyFriendState } from '@/platforms/codeforces/components/user-handle/friend-marks';
import type { PersonCard } from '@/platforms/codeforces/people/people-store';
import { makeBarLayer } from '@/platforms/codeforces/ui/bar-menu';

const MAX_FACES = 3;

const slotsOf = (root: ParentNode): NodeListOf<HTMLElement> => root.querySelectorAll('.oc-contest-face[data-writer]');

/** A photo slot at its final size; the handle's first letter stands in until the photo arrives, so nothing moves. */
function face(handle: string): HTMLElement {
  return el(
    'span',
    { class: 'oc-contest-face', 'data-writer': handle.toLowerCase(), 'aria-hidden': 'true' },
    /[a-z\d]/i.exec(handle)?.[0].toUpperCase() ?? '?',
  );
}

/** The handle links of a line, also those that have no room. */
const HANDLE_LINKS = '[data-oc-contest-sub] > a, .oc-contest-handles > a';

let panel: HTMLElement | undefined;
let trigger: HTMLElement | undefined;

/** Fills the panel for the line whose button is pressed, before the browser opens it for that button. */
function followPress({ target }: MouseEvent): void {
  const button = target instanceof Element ? target.closest<HTMLElement>('button[data-oc-all-writers]') : null;
  const line = button?.closest('.oc-contest-writers');
  if (!panel || !button || !line) return;
  // The browser takes the button of another line for a second press of the first one, and would only close the panel.
  if (button !== trigger && panel.matches(':popover-open')) panel.hidePopover();
  trigger = button;
  panel.replaceChildren(writerChips([...line.querySelectorAll<HTMLAnchorElement>(HANDLE_LINKS)]));
  const photos = new Map(
    [...line.querySelectorAll<HTMLElement>('.oc-contest-face')].map((slot) => [
      slot.dataset.writer,
      slot.querySelector('img')?.src,
    ]),
  );
  for (const slot of slotsOf(panel)) {
    const photo = photos.get(slot.dataset.writer);
    if (photo) addPhoto(slot, photo);
  }
}

/** The one panel of the page: a list has a hundred rows. */
function writersPanel(): HTMLElement {
  if (panel?.isConnected) return panel;
  const made = el('div', { class: 'oc oc-contest-writerpop', role: 'dialog', 'aria-label': 'Writers of the contest' });
  makeBarLayer(made, { trigger: () => trigger ?? made, align: 'start', focus: () => made.querySelector('a') });
  if (!panel) document.addEventListener('click', followPress, true);
  document.body.append(made);
  panel = made;
  return made;
}

function allWritersButton(className: string, content: readonly HTMLElement[] | string, total: number): HTMLElement {
  const button = el(
    'button',
    {
      type: 'button',
      class: className,
      'data-oc-all-writers': '',
      'data-oc-works-alone': 'all-writers',
      'aria-haspopup': 'dialog',
      'aria-label': total > 1 ? `Show all ${String(total)} writers` : 'Show the writer',
    },
    content,
  );
  // The count opens the same list as the photos: the keyboard stops once.
  if (className === 'oc-contest-more') button.tabIndex = -1;
  button.popoverTargetElement = writersPanel();
  return button;
}

/**
 * The writers line of a row: photos and the count of the writers it does not name, which both open the list of all.
 * The caller puts the page's own handle links between them; the stylesheet shows at most three handles, and none on a
 * phone. A contest without writers has no line.
 */
export function writersLine(handles: readonly string[]): HTMLElement | null {
  if (!handles.length) return null;
  return el('div', { class: 'oc-contest-writers', 'data-writers': handles.join(' '), title: handles.join(', ') }, [
    allWritersButton('oc-contest-faces', handles.slice(0, MAX_FACES).map(face), handles.length),
    handles.length > 1
      ? allWritersButton('oc-contest-more', moreThan(MAX_FACES, handles.length), handles.length)
      : null,
  ]);
}

function moreThan(named: number, total: number): string {
  if (!named) return `${String(total)} writers`;
  return total > named ? `+${String(total - named)}` : '';
}

const GAP = 8;
const COUNT_WIDTH = 24;
const handleWidths = new WeakMap<Element, readonly number[]>();

/** How many whole handles fit into `width` beside the count of the rest. */
export function handlesThatFit(widths: readonly number[], total: number, width: number): number {
  let used = 0;
  let named = 0;
  for (const [at, handle] of widths.entries()) {
    used += handle;
    if (used + (at + 1 < total ? GAP + COUNT_WIDTH : 0) <= width) named = at + 1;
  }
  return named;
}

// The observer calls after layout and before paint, so reading sizes here costs no layout and nothing flickers.
const onLineWidth = (entries: readonly ResizeObserverEntry[]): void => {
  const fits = entries.flatMap(({ target, contentRect }) => {
    if (!contentRect.width) return [];
    const links = [...target.querySelectorAll(HANDLE_LINKS)];
    const known = handleWidths.get(target);
    if (!known) for (const link of links) link.removeAttribute('data-oc-contest-cut');
    const widths = known ?? links.slice(0, MAX_FACES).map((link) => link.getBoundingClientRect().width);
    if (!widths[0]) return [];
    if (!known) handleWidths.set(target, widths);
    const faces = target.querySelector('.oc-contest-faces')?.getBoundingClientRect().width ?? 0;
    const named = handlesThatFit(widths, links.length, contentRect.width - faces - GAP);
    return [{ target, links, named }];
  });
  for (const { target, links, named } of fits) {
    links.forEach((link, at) => link.toggleAttribute('data-oc-contest-cut', at >= named));
    const more = target.querySelector('.oc-contest-more');
    if (more) more.textContent = moreThan(named, links.length);
  }
};
let lineWidths: ResizeObserver | undefined;

/** Keeps the handles of `line` whole: one that does not fit joins the count. */
export function fitWriters(line: HTMLElement): void {
  if (!line.querySelector('.oc-contest-more')) return;
  lineWidths ??= new ResizeObserver(onLineWidth);
  lineWidths.observe(line);
}

/** Every writer as a photo and a handle, for the next contest. `links` are copied, so the row keeps its own. */
export function writerChips(links: readonly HTMLAnchorElement[]): HTMLElement {
  return el(
    'div',
    { class: 'oc-contest-people' },
    links.map((link) => {
      const own = link.cloneNode(true) as HTMLAnchorElement;
      const name = el('span', null, own);
      // The scheduler does not see what an adapter adds, so the star of a friend is put here.
      applyFriendState(own);
      return el('span', { class: 'oc-contest-person' }, [face(link.textContent.trim()), name]);
    }),
  );
}

/** The writers of every contest under `root`, drawn yet or not, each once, spelled as the page spells them. */
export function writersOnPage(root: ParentNode = document): string[] {
  const handles = new Map<string, string>();
  for (const link of root.querySelectorAll('tr[data-contestid] [data-oc-contest-sub] > a.rated-user')) {
    const handle = link.textContent.trim();
    if (handle) handles.set(handle.toLowerCase(), handle);
  }
  return [...handles.values()];
}

function addPhoto(slot: HTMLElement, url: string): void {
  if (slot.querySelector('img')) return;
  const image = el('img', {
    alt: '',
    width: slot.closest('.oc-contest-person') ? 24 : 20,
    height: slot.closest('.oc-contest-person') ? 24 : 20,
    loading: 'lazy',
    decoding: 'async',
    referrerpolicy: 'no-referrer',
    onload: () => {
      image.dataset.loaded = '';
    },
    onerror: () => {
      image.remove();
    },
  });
  // The address goes in last: a lazy image reads its loading attribute when the address is set.
  image.src = url;
  slot.append(image);
}

/** Leaves the letters alone, for a user who turned the photos off. */
export function removeWriterPhotos(root: ParentNode = document): void {
  for (const image of root.querySelectorAll('.oc-contest-face > img')) image.remove();
}

/** Puts photos into the slots of the writers in `cards`, and their real names into the hover text. */
export function showWriterCards(cards: ReadonlyMap<string, PersonCard>, root: ParentNode = document): void {
  for (const slot of slotsOf(root)) {
    const avatar = cards.get(slot.dataset.writer ?? '')?.avatar;
    if (avatar) addPhoto(slot, avatar);
  }
  for (const line of root.querySelectorAll<HTMLElement>('.oc-contest-writers[data-writers]')) {
    line.title = (line.dataset.writers ?? '')
      .split(' ')
      .map((handle) => {
        const name = cards.get(handle.toLowerCase())?.name;
        return name ? `${handle} (${name})` : handle;
      })
      .join(', ');
  }
}
