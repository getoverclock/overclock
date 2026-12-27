import { onPageEvent } from '@/platforms/codeforces/page-events';
import {
  CARD_THUMB_ATTRIBUTE,
  OPEN_ACTIVITY_STYLE_EVENT,
  OPEN_CARD_STYLE_EVENT,
} from '@/platforms/codeforces/profile-contract';
import { CARD_VARIANT_LABELS, CARD_VARIANTS } from '@/platforms/codeforces/profile-layout';
import type { ProfileView } from '@/platforms/codeforces/profile-sections';
import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';
import { pageScriptEvent } from '@@/tools/test-setup/page-script-event';

import { type CustomizeSheet, customizeSheet } from './customize-sheet';
import type { ProfilePanel } from './panel-state';

const OWN: ProfileView = { viewingSelf: true, signedIn: true, skinned: true };
const LIFT_DISTANCE = 4;
const ROW_HEIGHT = 40;

let panel: ProfilePanel;
let saved: Partial<Settings>[];
let sheet: CustomizeSheet;

function open(view: ProfileView = OWN, settings: Partial<Settings> = {}): void {
  saved = [];
  panel = {
    handle: 'someone',
    signedInHandle: 'someone',
    viewingSelf: view.viewingSelf,
    data: { sum: null, sumAt: 0, me: null, hist: null, ps: null, contests: null, errors: {} },
    ui: { selectedBucket: null, seed: 1, expanded: {} },
    root: document.body,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    render: () => undefined,
    save: (patch) => {
      saved.push(patch);
      panel.settings = { ...panel.settings, ...patch };
      return Promise.resolve();
    },
    reload: () => undefined,
    loadAgain: () => undefined,
  };
  sheet = customizeSheet(panel, () => view);
  document.body.replaceChildren(sheet.element);
  toggleSheet('open');
}

/** happy-dom has no popovers, so the test sends what the browser sends. */
function toggleSheet(newState: 'open' | 'closed'): void {
  for (const type of ['beforetoggle', 'toggle']) {
    sheet.element.dispatchEvent(Object.assign(new Event(type), { newState }));
  }
}

const row = (id: string): HTMLElement => {
  const found = sheet.element.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (!found) throw new Error(`no row ${id}`);
  return found;
};
const handle = (id: string): HTMLButtonElement => {
  const found = row(id).querySelector<HTMLButtonElement>('.oc-arrange-handle');
  if (!found) throw new Error(`no handle in ${id}`);
  return found;
};
const pressSwitch = (id: string): void => {
  row(id).querySelector('input')?.click();
};
const listed = (): string[] =>
  [...sheet.element.querySelectorAll<HTMLElement>('.oc-arrange-list > li')].map(
    (node) => node.dataset.id ?? node.textContent,
  );
const onPage = (): string[] => {
  const all = listed();
  const end = all.findIndex((name) => name === 'Off');
  return all.slice(1, end < 0 ? undefined : end);
};
const buttonNamed = (name: string): HTMLButtonElement | undefined =>
  [...sheet.element.querySelectorAll('button')].find((button) => button.textContent === name);
const live = (): string => sheet.element.querySelector('[role="status"]')?.textContent ?? '';
const press = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  document.activeElement?.dispatchEvent(event);
  return event;
};
/** Space or Enter on a focused button. */
const activate = (id: string): void => {
  handle(id).focus();
  handle(id).click();
};

describe('Customize profile', () => {
  it('lists the page in order under the pinned card, then the ones that are off', () => {
    open();
    expect(listed()).toEqual([
      'On every profile, in this order',
      'poster',
      'rating',
      'activity',
      'contests',
      'upsolve',
      'solved',
      'strengths',
      'Off',
      'practice',
      'topics',
    ]);
    expect(row('poster').querySelector('.oc-arrange-handle')).toBeNull();
    expect(row('poster').textContent).toContain('always first');
    expect(handle('upsolve').hidden).toBe(true);
    expect(handle('topics').hidden).toBe(true);
    expect(handle('solved').getAttribute('aria-label')).toBe('Reorder Solved by rating, position 5 of 6');
  });

  it('builds nothing before the first open', () => {
    open();
    expect(customizeSheet(panel, () => OWN).element.childElementCount).toBe(0);
  });

  it('lifts with Space, moves with the arrow keys and drops with Space, saving once per move', () => {
    open();
    activate('solved');
    expect(handle('solved').getAttribute('aria-pressed')).toBe('true');
    expect(live()).toBe('Solved by rating lifted. Use the arrow keys to move, Space to drop, Escape to cancel.');
    expect(press('ArrowUp').defaultPrevented).toBe(true);
    expect(live()).toBe('Solved by rating, position 4 of 6.');
    expect(onPage()).toEqual(['poster', 'rating', 'activity', 'solved', 'contests', 'upsolve', 'strengths']);
    expect(document.activeElement).toBe(handle('solved'));
    press('ArrowUp');
    expect(saved).toEqual([
      { profileSectionOrder: ['rating', 'activity', 'solved', 'contests', 'strengths'] },
      { profileSectionOrder: ['rating', 'solved', 'activity', 'contests', 'strengths'] },
    ]);
    handle('solved').click();
    expect(live()).toBe('Solved by rating dropped.');
    expect(handle('solved').getAttribute('aria-pressed')).toBe('false');
    press('ArrowUp');
    expect(saved).toHaveLength(2);
  });

  it('puts the row back on Escape and leaves the next Escape to the sheet', () => {
    open(OWN, { profileSectionOrder: ['solved', 'rating'] });
    activate('solved');
    press('ArrowDown');
    press('ArrowDown');
    expect(press('Escape').defaultPrevented).toBe(true);
    expect(panel.settings.profileSectionOrder).toEqual(['solved', 'rating']);
    expect(live()).toBe('Move cancelled.');
    expect(press('Escape').defaultPrevented).toBe(false);
  });

  it('moves a row with Alt and an arrow key without a lift', () => {
    open();
    handle('activity').focus();
    press('ArrowDown', { altKey: true });
    expect(onPage()).toEqual(['poster', 'rating', 'contests', 'upsolve', 'activity', 'solved', 'strengths']);
    expect(live()).toBe('Activity, position 4 of 6.');
    expect(handle('activity').getAttribute('aria-pressed')).toBe('false');
  });

  it('moves no row past the pinned card or the end', () => {
    open();
    handle('rating').focus();
    press('ArrowUp', { altKey: true });
    expect(live()).toBe('Rating graph, position 2 of 6.');
    handle('strengths').focus();
    press('ArrowDown', { altKey: true });
    expect(saved).toEqual([]);
  });

  it('moves the queue with the tracker, and alone in the same place while the tracker is off', () => {
    open();
    handle('contests').focus();
    press('ArrowUp', { altKey: true });
    expect(onPage().slice(1, 5)).toEqual(['rating', 'contests', 'upsolve', 'activity']);
    pressSwitch('contests');
    expect(onPage().slice(1, 4)).toEqual(['rating', 'upsolve', 'activity']);
    expect(row('upsolve').textContent).toContain('only on your profile');
    expect(row('upsolve').textContent).not.toContain('beside');
    expect(handle('upsolve').hidden).toBe(false);
    handle('upsolve').focus();
    press('ArrowUp', { altKey: true });
    expect(onPage().slice(1, 4)).toEqual(['upsolve', 'rating', 'activity']);
    expect(live()).toBe('Upsolve queue, position 2 of 6.');
    pressSwitch('contests');
    expect(onPage().slice(1, 4)).toEqual(['contests', 'upsolve', 'rating']);
    expect(live()).toBe('Contest upsolve tracker shown.');
  });

  it('puts a section that is switched on last, and one that is switched off under Off', () => {
    open();
    pressSwitch('topics');
    expect(onPage().at(-1)).toBe('topics');
    expect(live()).toBe('Topics near your level shown, last on the page.');
    pressSwitch('topics');
    expect(live()).toBe('Topics near your level off.');
    expect(saved.at(-1)).toEqual({ profileSections: { topics: false }, profileSectionOrder: [] });
  });

  it('has one group for every section that is off, blocks of Codeforces included', () => {
    open();
    pressSwitch('rating');
    expect(live()).toBe('Rating graph off.');
    expect(listed().slice(-4)).toEqual(['Off', 'rating', 'practice', 'topics']);
    expect(listed().filter((name) => name === 'Off')).toHaveLength(1);
  });

  it('says how a row is moved, with the pointer and with the keyboard', () => {
    open();
    expect(document.querySelector('.oc-arrange-hint')?.textContent).toMatch(
      /^Drag a row by its dots.*Space.*arrow keys/,
    );
  });

  it('says so when nothing is on the page', () => {
    const off = Object.fromEntries(
      ['poster', 'rating', 'activity', 'contests', 'upsolve', 'solved', 'strengths'].map((id) => [id, false]),
    );
    open(OWN, { profileSections: off });
    expect(onPage()).toEqual(['poster', 'Nothing on the page. Turn a section on below.']);
  });

  it('resets the order and the switches, and Undo brings both back exactly', () => {
    const before = { profileSectionOrder: ['solved', 'gone'], profileSections: { topics: true, rating: false } };
    open(OWN, before);
    expect(buttonNamed('Undo')?.hidden).toBe(true);
    buttonNamed('Reset order and sections')?.click();
    expect(saved).toEqual([{ profileSectionOrder: [], profileSections: {} }]);
    expect(onPage()).toEqual(['poster', 'rating', 'activity', 'contests', 'upsolve', 'solved', 'strengths']);
    // A second reset changes nothing, so it does not replace what Undo brings back.
    buttonNamed('Reset order and sections')?.click();
    buttonNamed('Undo')?.focus();
    buttonNamed('Undo')?.click();
    expect(saved.at(-1)).toEqual(before);
    expect(live()).toBe('Order and sections are back.');
    expect(buttonNamed('Undo')?.hidden).toBe(true);
    expect(document.activeElement).toBe(buttonNamed('Reset order and sections'));
  });

  it('offers Undo until the sheet closes, and none when nothing was reset', () => {
    open(OWN, { profileSectionOrder: ['solved'] });
    buttonNamed('Reset order and sections')?.click();
    pressSwitch('topics');
    expect(buttonNamed('Undo')?.hidden).toBe(false);
    toggleSheet('closed');
    toggleSheet('open');
    expect(buttonNamed('Undo')?.hidden).toBe(true);
    pressSwitch('topics');
    buttonNamed('Reset order and sections')?.click();
    expect(buttonNamed('Undo')?.hidden).toBe(true);
  });

  it('asks for a picker with its row as the anchor and keeps that row when the sheet opens again', () => {
    open(OWN, { profileCardVariant: 'quiet' });
    const [card, activity] = sheet.element.querySelectorAll<HTMLButtonElement>('.oc-arrange-look');
    expect(activity?.textContent).toContain('Boxes');
    expect(card?.textContent).toContain('Quiet');
    const asked: HTMLElement[] = [];
    const stops = [OPEN_CARD_STYLE_EVENT, OPEN_ACTIVITY_STYLE_EVENT].map((name) =>
      onPageEvent(name as typeof OPEN_CARD_STYLE_EVENT, ({ anchor }) => asked.push(anchor)),
    );
    card?.click();
    activity?.click();
    for (const stop of stops) stop();
    expect(asked).toEqual([card, activity]);
    toggleSheet('closed');
    toggleSheet('open');
    activity?.focus();
    expect(document.activeElement).toBe(activity);
    expect(activity?.isConnected).toBe(true);
  });

  /** The style whose preview shows in the look row of `thumb`, and the name beside it. */
  const look = (thumb: string): (string | null | undefined)[] => {
    const holders = [...sheet.element.querySelectorAll<HTMLElement>(`[${thumb}]`)].filter(({ hidden }) => !hidden);
    expect(holders).toHaveLength(1);
    const name = holders[0]?.closest('.oc-arrange-look')?.querySelector('.oc-arrange-look__value');
    return [holders[0]?.getAttribute(thumb), name?.textContent];
  };

  it.each(CARD_VARIANTS)('shows the preview and the name of the chosen card %s, also while it is open', (id) => {
    open(OWN, { profileCardVariant: id });
    expect(look(CARD_THUMB_ATTRIBUTE)).toEqual([id, CARD_VARIANT_LABELS[id]]);
    open();
    panel.settings = { ...panel.settings, profileCardVariant: id };
    sheet.refresh();
    expect(look(CARD_THUMB_ATTRIBUTE)).toEqual([id, CARD_VARIANT_LABELS[id]]);
  });

  it('follows a choice saved elsewhere', () => {
    open();
    panel.settings = { ...panel.settings, profileCardVariant: 'player', profileSectionOrder: ['strengths'] };
    sheet.refresh();
    expect(sheet.element.querySelector('.oc-arrange-look')?.textContent).toMatch(/Player$/);
    expect(onPage()[1]).toBe('strengths');
  });

  it("has no looks in Classic and lists only Overclock's own sections", () => {
    open({ ...OWN, skinned: false });
    expect(sheet.element.querySelector<HTMLElement>('.oc-arrange-looks')?.hidden).toBe(true);
    expect(onPage()).toEqual([
      "Codeforces' own blocks stay above these.",
      'contests',
      'upsolve',
      'solved',
      'strengths',
    ]);
    expect(handle('contests').getAttribute('aria-label')).toBe('Reorder Contest upsolve tracker, position 1 of 3');
  });

  it('ignores a page script', () => {
    open();
    handle('solved').dispatchEvent(pageScriptEvent(new MouseEvent('click', { bubbles: true })));
    expect(handle('solved').getAttribute('aria-pressed')).toBe('false');
    handle('solved').dispatchEvent(
      pageScriptEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true })),
    );
    expect(saved).toEqual([]);
  });
});

describe('the focus when Customize profile closes', () => {
  let bar: HTMLButtonElement;
  let more: HTMLButtonElement;
  let menuRow: HTMLButtonElement;
  let picker: HTMLElement;

  beforeEach(() => {
    open();
    toggleSheet('closed');
    const page = document.createElement('div');
    page.innerHTML = `
      <div><button aria-haspopup="menu">More</button><div role="menu"><button role="menuitem">Customize</button></div></div>
      <button class="bar">Customize profile</button>
      <div class="oc-popover oc-profile-sheet" popover="auto" role="dialog"><button>Done</button></div>`;
    document.body.prepend(page);
    [more, menuRow, bar] = page.querySelectorAll('button') as unknown as [
      HTMLButtonElement,
      HTMLButtonElement,
      HTMLButtonElement,
    ];
    picker = page.querySelector<HTMLElement>('.oc-popover') ?? page;
  });

  /** The browser closes the sheet and drops the focus of what was in it. */
  const close = (): void => {
    (document.activeElement as HTMLElement | null)?.blur();
    toggleSheet('closed');
  };
  const openFrom = (control: HTMLElement): void => {
    control.focus();
    toggleSheet('open');
    sheet.element.focus();
  };
  /** A look row opens its picker, which closes the sheet, and the picker brings the sheet back. */
  const visitPicker = (look: number): void => {
    sheet.element.querySelectorAll<HTMLElement>('.oc-arrange-look')[look]?.click();
    toggleSheet('closed');
    picker.querySelector('button')?.focus();
    expect(document.activeElement).toBe(picker.querySelector('button'));
    toggleSheet('open');
    sheet.element.querySelectorAll<HTMLElement>('.oc-arrange-look')[look]?.focus();
  };

  it('goes back to the button under the sections', () => {
    openFrom(bar);
    close();
    expect(document.activeElement).toBe(bar);
  });

  it("goes back to the card's menu button when the sheet was opened from a row of its menu", () => {
    openFrom(menuRow);
    close();
    expect(document.activeElement).toBe(more);
  });

  it.each([
    ['card', 0],
    ['graph', 1],
  ])('goes back to the opener after a visit to the %s picker', (_, look) => {
    openFrom(menuRow);
    visitPicker(look);
    close();
    expect(document.activeElement).toBe(more);
    openFrom(bar);
    visitPicker(look);
    close();
    expect(document.activeElement).toBe(bar);
  });

  it('goes back to the opener when a press outside closes the picker that the sheet opened', () => {
    openFrom(bar);
    sheet.element.querySelector<HTMLElement>('.oc-arrange-look')?.click();
    toggleSheet('closed');
    (document.activeElement as HTMLElement | null)?.blur();
    picker.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' }));
    expect(document.activeElement).toBe(document.body);
    picker.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'closed' }));
    expect(document.activeElement).toBe(bar);
  });

  it('stays on a control that a press outside the sheet focused', () => {
    openFrom(bar);
    toggleSheet('closed');
    more.focus();
    toggleSheet('closed');
    expect(document.activeElement).toBe(more);
  });
});

describe('dragging a row of Customize profile', () => {
  /** happy-dom lays nothing out: every row of the list is 40 px high here, one under the other. */
  beforeEach(() => {
    const top = function (this: HTMLElement): number {
      return this.parentElement ? [...this.parentElement.children].indexOf(this) * ROW_HEIGHT : 0;
    };
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(top);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(ROW_HEIGHT);
    for (const name of ['setPointerCapture', 'releasePointerCapture'] as const) {
      Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: () => undefined });
    }
    Object.defineProperty(HTMLElement.prototype, 'hasPointerCapture', { configurable: true, value: () => false });
    open();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const name of ['setPointerCapture', 'releasePointerCapture', 'hasPointerCapture']) {
      Reflect.deleteProperty(HTMLElement.prototype, name);
    }
  });

  const point = (type: string, clientY: number, target: Element = handle('solved')): void => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        clientY,
        isPrimary: true,
        pointerId: 1,
        buttons: type === 'pointerup' ? 0 : 1,
      }),
    );
  };

  it('lifts after 4 px, makes room and saves once on release', () => {
    point('pointerdown', 100);
    point('pointermove', 100 + LIFT_DISTANCE - 1);
    expect(row('solved').hasAttribute('data-lifted')).toBe(false);
    point('pointermove', 100 - 2 * ROW_HEIGHT);
    expect(row('solved').hasAttribute('data-lifted')).toBe(true);
    expect(row('solved').style.transform).toBe(`translateY(-${2 * ROW_HEIGHT}px)`);
    // The tracker and its queue make room together.
    expect(row('contests').style.transform).toBe(`translateY(${ROW_HEIGHT}px)`);
    expect(row('upsolve').style.transform).toBe(`translateY(${ROW_HEIGHT}px)`);
    expect(saved).toEqual([]);
    point('pointerup', 100 - 2 * ROW_HEIGHT);
    expect(saved).toEqual([{ profileSectionOrder: ['rating', 'activity', 'solved', 'contests', 'strengths'] }]);
    expect(row('contests').style.transform).toBe('');
    expect(live()).toBe('Solved by rating, position 4 of 6.');
  });

  it('stops at the pinned card and at the last row of the page', () => {
    point('pointerdown', 500);
    point('pointermove', -900);
    expect(row('solved').style.transform).toBe(`translateY(-${4 * ROW_HEIGHT}px)`);
    point('pointermove', 1900);
    expect(row('solved').style.transform).toBe(`translateY(${ROW_HEIGHT}px)`);
    point('pointerup', 1900);
    expect(onPage().at(-1)).toBe('solved');
  });

  it('puts the row back on Escape without closing the sheet', () => {
    point('pointerdown', 100);
    point('pointermove', 20);
    expect(press('Escape').defaultPrevented).toBe(true);
    expect(row('solved').hasAttribute('data-lifted')).toBe(false);
    expect(row('contests').style.transform).toBe('');
    point('pointerup', 20);
    expect(saved).toEqual([]);
    expect(live()).toBe('Move cancelled.');
  });

  it('forgets a press that ended outside the list', () => {
    point('pointerdown', 100);
    handle('solved').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientY: 20, pointerId: 1 }));
    expect(row('solved').hasAttribute('data-lifted')).toBe(false);
  });
});
