import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { HomeMarkDrawing, HomeMarkForms } from '@/platforms/codeforces/home-marks/drawing';
import { DEFAULT_TOP_BAR, type TopBarSettings } from '@/themes/bar-styles';
import { HOME_MARKS } from '@/themes/home-marks';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { type HomeMarkPicker, openHomeMarkPicker } from './home-mark-picker';

const DRAWINGS = join(__dirname, '../../home-marks/drawings');
const forms = Object.fromEntries(
  HOME_MARKS.map(({ id }) => [id, JSON.parse(readFileSync(join(DRAWINGS, `${id}.json`), 'utf8')) as HomeMarkForms]),
);
const ELEVEN = [
  'logo-sponsor',
  'logo-mono',
  'ringside',
  'tile',
  'stripes',
  'prompt',
  'pennant',
  'code-element',
  'fold',
  'neon',
  'plaque',
];
const save = vi.fn<(patch: Pick<TopBarSettings, 'homeMark' | 'homeMarkColor'>) => void>();
const tryMark = vi.fn<(drawing: HomeMarkDrawing | null) => void>();
const readForms = vi.fn((marks: readonly string[]) =>
  Promise.resolve(Object.fromEntries(marks.map((id) => [id, forms[id]!]))),
);
const describeTried = vi.fn<(text: string | null) => void>();

async function open(topBar: Partial<TopBarSettings> = {}): Promise<HomeMarkPicker> {
  const picker = openHomeMarkPicker({
    topBar: { ...DEFAULT_TOP_BAR, ...topBar },
    readForms,
    form: 'm',
    save,
    tryMark,
    describeTried,
  });
  document.body.replaceChildren(picker.element);
  await Promise.resolve();
  await Promise.resolve();
  return picker;
}
const shown = (): (string | undefined)[] =>
  [...document.querySelectorAll<HTMLElement>('.oc-home-mark-tile')].map(({ dataset }) => dataset.homeMark);
function tile(id: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-home-mark="${id}"]`);
  if (!found) throw new Error(`no tile ${id}`);
  return found;
}
const choices = (label: string): (string | undefined)[] => {
  const row = document.querySelector<HTMLElement>(`[role="radiogroup"][aria-label^="${label} of"]`);
  return row?.parentElement?.hidden !== false ? [] : [...row.children].map((one) => (one as HTMLElement).dataset.value);
};
function choice(value: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`.oc-home-mark-choice[data-value="${value}"]`);
  if (!found) throw new Error(`no choice ${value}`);
  return found;
}
const press = (key: string): boolean =>
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) ?? true;
const onBar = (): string | undefined => tryMark.mock.lastCall?.[0]?.mark;
const focused = (): string | undefined => (document.activeElement as HTMLElement | null)?.dataset.homeMark;

describe('the picker of the home mark', () => {
  beforeEach(() => {
    save.mockClear();
    tryMark.mockClear();
    readForms.mockClear();
    describeTried.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.removeAttribute('style');
    document.body.replaceChildren();
  });

  it('shows every mark of the grid once and reads only their drawings', async () => {
    await open({ homeMark: 'pennant' });
    expect(shown()).toEqual(ELEVEN);
    expect(readForms.mock.calls).toEqual([[ELEVEN]]);
    for (const id of ELEVEN) expect(tile(id).querySelector('.oc-home-mark'), id).not.toBeNull();
  });

  it('shows a saved Wide or Serif in one more tile, which stays until the picker closes', async () => {
    const picker = await open({ homeMark: 'wide' });
    expect(shown()).toEqual([...ELEVEN, 'wide']);
    expect(tile('wide').getAttribute('aria-checked')).toBe('true');
    picker.update({ ...DEFAULT_TOP_BAR, homeMark: 'tile' });
    expect(shown()).toEqual([...ELEVEN, 'wide']);
    tile('wide').click();
    expect(save).toHaveBeenCalledExactlyOnceWith({ homeMark: 'wide', homeMarkColor: 'plain' });
  });

  it('offers the forms of Code, saves one at once and shows it in the tile of Code', async () => {
    const picker = await open({ homeMark: 'code-element', homeMarkColor: 'signal' });
    expect(choices('Form')).toEqual(['code-element', 'code-braces', 'code-comment', 'code-include']);
    choice('code-include').click();
    expect(save).toHaveBeenCalledExactlyOnceWith({ homeMark: 'code-include', homeMarkColor: 'signal' });
    picker.update({ ...DEFAULT_TOP_BAR, homeMark: 'code-include', homeMarkColor: 'signal' });
    await Promise.resolve();
    await Promise.resolve();
    expect(shown()).toEqual(ELEVEN.with(ELEVEN.indexOf('code-element'), 'code-include'));
    expect(tile('code-include').querySelector('.oc-home-mark')).not.toBeNull();
    picker.update({ ...DEFAULT_TOP_BAR, homeMark: 'tile' });
    expect(choices('Form')).toEqual([]);
  });

  it('says under the title which mark is tried', async () => {
    await open({ homeMark: 'tile' });
    tile('tile').focus();
    press('ArrowRight');
    expect(describeTried).toHaveBeenLastCalledWith('Trying Stripes. Enter keeps, Esc cancels.');
    press('Escape');
    expect(describeTried).toHaveBeenLastCalledWith(null);
  });

  it('is one group of radios with one tab stop, on the saved mark', async () => {
    await open({ homeMark: 'pennant' });
    const grid = document.querySelector('[role="radiogroup"]');
    expect(grid?.getAttribute('aria-label')).toBe('Home logo');
    const tiles = [...document.querySelectorAll<HTMLElement>('.oc-home-mark-tile')];
    expect(tiles).toHaveLength(11);
    expect(tiles.filter(({ tabIndex }) => tabIndex === 0)).toEqual([tile('pennant')]);
    expect(tiles.filter((one) => one.getAttribute('aria-checked') === 'true')).toEqual([tile('pennant')]);
    expect(tile('ringside').getAttribute('aria-label')).toBe('Ringside');
  });

  it('tries a mark on the bar with the arrow keys and saves nothing', async () => {
    await open({ homeMark: 'tile' });
    tile('tile').focus();
    press('ArrowRight');
    expect(focused()).toBe('stripes');
    expect(onBar()).toBe('stripes');
    press('End');
    expect(onBar()).toBe('plaque');
    press('Home');
    expect(onBar()).toBe('logo-sponsor');
    expect(save).not.toHaveBeenCalled();
  });

  it('moves up and down in one column, and past a short row to its last mark', async () => {
    await open();
    const places = new Map(
      [...document.querySelectorAll<HTMLElement>('.oc-home-mark-tile')].map((one, index) => [one, index] as const),
    );
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return Math.floor((places.get(this) ?? 0) / 4) * 70;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return ((places.get(this) ?? 0) % 4) * 200;
    });
    tile('prompt').focus();
    press('ArrowDown');
    expect(focused()).toBe('neon');
    tile('code-element').focus();
    press('ArrowDown');
    expect(focused()).toBe('plaque');
    press('ArrowUp');
    expect(focused()).toBe('pennant');
    vi.restoreAllMocks();
  });

  it('keeps the tried mark on Enter, which the browser turns into a click', async () => {
    await open({ homeMark: 'tile', homeMarkColor: 'rank' });
    tile('neon').focus();
    tile('neon').click();
    expect(save).toHaveBeenCalledExactlyOnceWith({ homeMark: 'neon', homeMarkColor: 'rank' });
  });

  it('stores the default of the build as "default", so a new default reaches the person', async () => {
    await open({ homeMark: 'tile' });
    tile('logo-sponsor').click();
    expect(save).toHaveBeenCalledExactlyOnceWith({ homeMark: 'default', homeMarkColor: 'plain' });
  });

  it('does not let a page script pick a mark or a colour', async () => {
    await open({ homeMark: 'tile' });
    clickFromPageScript(tile('neon'));
    clickFromPageScript(choice('rank'));
    expect(save).not.toHaveBeenCalled();
  });

  it('goes back to the saved mark on Escape, keeps the focus in the grid and only then lets Escape close the panel', async () => {
    await open({ homeMark: 'tile' });
    const outside = vi.fn();
    document.body.addEventListener('keydown', outside);
    tile('neon').focus();
    expect(tile('neon').closest('[data-oc-own-escape]')).not.toBeNull();
    press('Escape');
    expect(focused()).toBe('tile');
    expect(onBar()).toBe('tile');
    expect(outside).not.toHaveBeenCalled();
    expect(tile('tile').closest('[data-oc-own-escape]')).toBeNull();
    press('Escape');
    expect(outside).toHaveBeenCalledTimes(1);
    document.body.removeEventListener('keydown', outside);
  });

  it('ends the preview when the focus leaves the grid', async () => {
    await open({ homeMark: 'tile' });
    tile('neon').focus();
    document.querySelector<HTMLElement>('.oc-home-mark-choice')?.focus();
    expect(tryMark).toHaveBeenLastCalledWith(null);
    expect(tile('tile').tabIndex).toBe(0);
  });

  it('tells a screen reader once how the grid works', async () => {
    await open({ homeMark: 'tile' });
    const told = document.querySelector('[role="status"]');
    tile('tile').focus();
    expect(told?.textContent).toBe('');
    press('ArrowRight');
    const first = told?.firstChild;
    expect(told?.textContent).toContain('Enter keeps it');
    press('ArrowRight');
    expect(told?.firstChild).toBe(first);
  });

  it('tries a mark under the mouse after 120 ms and ends when the pointer leaves', async () => {
    vi.useFakeTimers();
    await open({ homeMark: 'tile' });
    tryMark.mockClear();
    const point = (type: string, target: Element | null): void => {
      target?.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse' }));
    };
    point('pointerover', tile('ringside'));
    vi.advanceTimersByTime(110);
    expect(tryMark).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20);
    expect(onBar()).toBe('ringside');
    point('pointerleave', document.querySelector('.oc-home-mark-grid'));
    vi.advanceTimersByTime(1);
    expect(tryMark).toHaveBeenLastCalledWith(null);
  });

  it('offers the colours a mark takes, saves one at once, and shows every tile in it', async () => {
    const picker = await open({ homeMark: 'ringside' });
    expect(choices('Colour')).toEqual(['plain', 'accent', 'rank', 'warm']);
    choice('rank').click();
    expect(save).toHaveBeenCalledExactlyOnceWith({ homeMark: 'ringside', homeMarkColor: 'rank' });
    picker.update({ ...DEFAULT_TOP_BAR, homeMark: 'default' });
    expect(choices('Colour')).toEqual(['plain', 'warm']);
    expect(choices('Form')).toEqual(['logo-sponsor', 'logo']);
    picker.update({ ...DEFAULT_TOP_BAR, homeMark: 'neon', homeMarkColor: 'rank' });
    expect(choices('Colour')).toEqual(['accent', 'plain', 'rank', 'warm']);
    expect(tile('ringside').innerHTML).toContain('--oc-rank-red');
  });

  it('shows and saves a mark of a material in the accent to a person without a colour', async () => {
    await open();
    expect(tile('fold').innerHTML).toContain('--c:var(--site-accent-text)');
    tile('fold').click();
    expect(save).toHaveBeenCalledExactlyOnceWith({ homeMark: 'fold', homeMarkColor: 'accent' });
  });

  it('does not offer a colour that the theme leaves out', async () => {
    document.documentElement.style.setProperty('--oc-mark-deepen-warm', '100%');
    await open({ homeMark: 'ringside', homeMarkColor: 'warm' });
    expect(choices('Colour')).toEqual(['plain', 'accent', 'rank']);
    expect(document.querySelector('.oc-home-mark-choice[aria-checked="true"]')?.textContent).toBe('Plain');
  });
});
