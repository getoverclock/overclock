/** On `html` while a layer of Overclock takes the room of the scrollbar. */
const TAKEN_CLASS = 'oc-scrollbar-room-taken';
const WIDTH = '--oc-scrollbar-room';

let holders = 0;
let giveBack = (): void => undefined;

/**
 * Takes the scrollbar of the page away, and the room that our looks keep for one, because no layer paints into that
 * room. A margin of the same width stands in for it, so the page is not laid out again. Layers can lie over each
 * other: the page has its scrollbar again when each has called the function that it got.
 */
export function takeScrollbarRoom(): () => void {
  if (holders === 0) giveBack = takeFromPage();
  holders++;
  let isHeld = true;
  return () => {
    if (!isHeld) return;
    isHeld = false;
    holders--;
    if (holders === 0) giveBack();
  };
}

function takeFromPage(): () => void {
  const root = document.documentElement;
  const { style } = root;
  const { overflow, marginRight } = style;
  // The width of the root leaves out both a scrollbar and kept room; `clientWidth` leaves out only a scrollbar.
  const room = innerWidth - root.getBoundingClientRect().width;
  if (room > 0) {
    style.marginRight = `${String(room)}px`;
    style.setProperty(WIDTH, `${String(room)}px`);
  }
  style.overflow = 'hidden';
  // The kit forces its declarations.
  style.setProperty('scrollbar-gutter', 'auto', 'important');
  root.classList.add(TAKEN_CLASS);
  return () => {
    style.overflow = overflow;
    style.marginRight = marginRight;
    style.removeProperty(WIDTH);
    style.removeProperty('scrollbar-gutter');
    root.classList.remove(TAKEN_CLASS);
  };
}
