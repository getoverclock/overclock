import { dayKey, lastYearRange, levelsBetween } from '@/platforms/codeforces/activity-days';
import { ACTIVITY_LOOKS, type ActivityLookId } from '@/platforms/codeforces/profile-layout';

import { ACTIVITY_LOOK_TABLE, type ActivityRange } from './looks';

const TODAY = new Date(2026, 11, 23);
const [from, to] = lastYearRange(TODAY);

/** `runs` of days back from today: `[days ago of the last day, length]`. */
function rangeWith(runs: readonly (readonly [number, number])[]): ActivityRange {
  const days = new Map<string, number>();
  for (const [ago, length] of runs)
    for (let day = 0; day < length; day++) days.set(dayKey(new Date(2026, 11, 23 - ago - day)), 1 + ((ago + day) % 4));
  return { days, from, to, today: to };
}
const FEW = rangeWith([[2, 3]]);
const SOME = rangeWith([
  [0, 24],
  [40, 2],
  [50, 5],
  [200, 9],
]);
const EVERY_DAY = rangeWith([[0, 366]]);
const NONE = rangeWith([]);
const activeIn = ({ days }: ActivityRange): number => levelsBetween(days, from, to).filter(Boolean).length;

function hostOf(width: number): HTMLElement {
  const host = document.createElement('div');
  Object.defineProperty(host, 'clientWidth', { configurable: true, get: () => width });
  document.body.replaceChildren(host);
  return host;
}

const DRAWN = ACTIVITY_LOOKS.filter((id) => id !== 'boxes');
const pictureOf = (host: HTMLElement): SVGElement => {
  const picture = host.querySelector<SVGElement>('svg');
  if (!picture) throw new Error('nothing is drawn');
  return picture;
};
const heightOf = (host: HTMLElement): number => Number(pictureOf(host).getAttribute('height'));

/** Every day, run or stretch the pointer finds on a walk over the drawing. */
function walk(id: ActivityLookId, host: HTMLElement, width: number): Set<string> {
  const picture = pictureOf(host);
  picture.getBoundingClientRect = () => new DOMRect(0, 0, width, heightOf(host));
  const found = new Set<string>();
  for (let y = 0; y < heightOf(host); y += 2)
    for (let x = 0; x < width; x += 1) {
      const text = ACTIVITY_LOOK_TABLE[id].at(host, { clientX: x, clientY: y })?.getAttribute('data-tip');
      if (text) found.add(text);
    }
  return found;
}

describe.each(DRAWN)('the look %s', (id) => {
  const look = ACTIVITY_LOOK_TABLE[id];

  it.each([
    ['no day', NONE],
    ['a few days', FEW],
    ['some days', SOME],
    ['every day', EVERY_DAY],
  ])('draws every active day once for %s, at full width and on a phone', (_, range) => {
    for (const width of [1192, 312]) {
      const host = hostOf(width);
      look.draw(host, range);
      expect(pictureOf(host).getAttribute('data-active-drawn')).toBe(String(activeIn(range)));
      expect(host.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
      expect(heightOf(host)).toBeLessThanOrEqual(width > 560 ? 330 : 240);
    }
  });

  it('names the active days under the pointer', () => {
    const host = hostOf(1192);
    look.draw(host, SOME);
    const active = [...walk(id, host, 1192)].filter((text) => !/no activity| to /.test(text));
    expect(active).toHaveLength(activeIn(SOME));
  });

  it('draws again only for another width, and waits while the section has none', () => {
    let width = 0;
    const host = hostOf(0);
    Object.defineProperty(host, 'clientWidth', { get: () => width });
    look.draw(host, SOME);
    expect(host.firstElementChild).toBeNull();
    width = 1192;
    look.fit(host);
    const first = pictureOf(host);
    look.fit(host);
    expect(pictureOf(host)).toBe(first);
    width = 312;
    look.fit(host);
    expect(pictureOf(host).getAttribute('width')).toBe('312');
  });

  it('is the same at every visit', () => {
    const [first, second] = [hostOf(1192), hostOf(1192)];
    look.draw(first, SOME);
    look.draw(second, SOME);
    expect(first.innerHTML).toBe(second.innerHTML);
  });
});
