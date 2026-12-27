/** One message of the history. Codeforces gives a line with the handle and the date, and a box with the words. */
export interface TalkMessage {
  /** The number of the talk, as in `?talk=`. */
  readonly id: string;
  readonly handle: string;
  readonly head: HTMLElement;
  /** The words as Codeforces shows them: without lines and links, and cut after 500 characters. */
  readonly short: HTMLElement;
  /** The whole message as Codeforces sent it, which stands hidden in the page. */
  readonly full: HTMLElement | null;
}

const NEXT = 'history-text-content-';
/** What the site's script for formulas puts into a text. */
const FORMULA = '[class^="MathJax"], .tex-span, script[type^="math/"]';

/** The messages of the history in the order of the page, oldest first. */
export function readConversation(history: HTMLElement): TalkMessage[] {
  return [...history.querySelectorAll<HTMLElement>('.talk-content > div[data-talkid]')].flatMap((head) => {
    const short = head.nextElementSibling;
    const handle = head.querySelector('a[href^="/profile/"]')?.textContent.trim();
    if (!(short instanceof HTMLElement) || !short.id.startsWith(NEXT) || !handle) return [];
    const full = history.querySelector<HTMLElement>(
      `.history-full-content#${CSS.escape(`history-full-content-${short.id.slice(NEXT.length)}`)}`,
    );
    return [{ id: head.dataset.talkid ?? '', handle, head, short, full }];
  });
}

const isBlank = (node: Node): boolean =>
  !node.textContent?.trim() && !(node instanceof Element && (node.matches('img, hr') || node.querySelector('img, hr')));

/** Takes the empty lines off the end: the site's editor leaves a few in most messages. */
function trimEnd(box: Node): void {
  for (let last = box.lastChild; last; last = box.lastChild) {
    if (!isBlank(last)) {
      trimEnd(last);
      return;
    }
    last.remove();
  }
}

/**
 * The whole message as a copy of the site's own nodes, with its lines and links. Null when the site shows more than the
 * message in its box, as for a letter to many people, whose text it loads later.
 */
export function wholeMessage({ short, full }: TalkMessage): HTMLElement | null {
  if (!full || [...short.children].some((child) => !child.matches(FORMULA))) return null;
  const copy = document.createElement('div');
  copy.append(...[...full.childNodes].map((node) => node.cloneNode(true)));
  trimEnd(copy);
  // The box keeps its ground while the words of a long line fade at its edge.
  for (const wide of copy.querySelectorAll('pre, table')) {
    if (wide.parentElement?.closest('pre, table')) continue;
    const box = document.createElement('div');
    box.className = 'oc-talk-window__code';
    wide.replaceWith(box);
    box.append(wide);
  }
  return copy.hasChildNodes() ? copy : null;
}
