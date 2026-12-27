import type { MockInstance } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { emitPageEvent } from '@/platforms/codeforces/page-events';
import {
  ACTIVITY_THUMB_ATTRIBUTE,
  CUSTOMIZE_POPOVER_ID,
  OPEN_ACTIVITY_STYLE_EVENT,
} from '@/platforms/codeforces/profile-contract';
import { ACTIVITY_COLORS, ACTIVITY_LOOK_LABELS, ACTIVITY_LOOKS } from '@/platforms/codeforces/profile-layout';
import { getSettings, saveSettings } from '@/settings/settings';
import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { ACTIVITY_LOOK_TABLE } from './looks';
import { mountActivity } from './section';

const TODAY = new Date(2026, 11, 23);
const DAYS = new Map([
  ['2026-12-20', 1],
  ['2026-12-21', 2],
  ['2026-12-22', 3],
  ['2026-11-02', 4],
  ['2025-05-05', 2],
]);
const PAGE = `
  <header id="oc-profile-hero" data-oc-rank="cyan"></header>
  <div class="_UserActivityFrame_frame"><div class="roundbox userActivityRoundBox">
    <div class="_UserActivityFrame_header"><span></span>
      <div class="_UserActivityFrame_selector"><label><select name="yearSelect">
        <option value="" selected>Last 12 months</option><option value="2025">2025</option></select></label></div></div>
    <div id="userActivityGraph"></div><div class="_UserActivityFrame_footer"></div>
  </div></div>
  <div id="${CUSTOMIZE_POPOVER_ID}"><button>row</button>
    ${ACTIVITY_LOOKS.map((id) => `<span ${ACTIVITY_THUMB_ATTRIBUTE}="${id}"></span>`).join('')}</div>`;

const one = (selector: string): HTMLElement => {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`missing ${selector}`);
  return node;
};
const button = (): HTMLElement => one('.oc-activity-button');
const option = (id: string): HTMLElement => one(`#oc-activity-style [data-value="${id}"]`);
const press = (key: string): void => {
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

let onDocument: MockInstance<typeof document.addEventListener>;

beforeEach(() => {
  fakeBrowser.reset();
  localStorage.clear();
  for (const name of ['showPopover', 'hidePopover'])
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: vi.fn() });
  document.documentElement.dataset.ocDs = 'overclock';
  document.body.innerHTML = PAGE;
  onDocument = vi.spyOn(document, 'addEventListener');
});

afterEach(() => {
  for (const [type, listener, options] of onDocument.mock.calls) document.removeEventListener(type, listener, options);
  onDocument.mockRestore();
  delete document.documentElement.dataset.ocDs;
  for (const name of ['showPopover', 'hidePopover']) Reflect.deleteProperty(HTMLElement.prototype, name);
});

const mount = (): void => {
  mountActivity(one('._UserActivityFrame_frame'), TODAY)?.fill(DAYS);
};

describe('the activity section', () => {
  it('draws the saved look and colour at once, from the copy on the site', () => {
    localStorage.setItem('oc-profile-layout', 'standard|bands|||boxes|violet');
    mount();
    expect(one('._UserActivityFrame_frame').dataset).toMatchObject({
      ocActivityColour: 'violet',
      ocActivityRank: 'cyan',
    });
    expect(one('#oc-heat').getAttribute('role')).toBe('img');
    expect(one('#oc-heat').getAttribute('aria-label')).toBe('Boxes, 4 active days');
    expect(button().nextElementSibling?.querySelector('select')).not.toBeNull();
  });

  it('holds the room with the title and an empty drawing until the days are there', () => {
    const section = mountActivity(one('._UserActivityFrame_frame'), TODAY);
    expect(one('._UserActivityFrame_frame').ariaBusy).toBe('true');
    expect(one('.oc-heat-head-title').textContent).toBe('Activity');
    const cells = document.querySelectorAll('.oc-heat-grid > i[data-level]').length;
    expect(cells).toBeGreaterThan(360);
    section?.fill(DAYS);
    expect(one('._UserActivityFrame_frame').ariaBusy).toBeNull();
    expect(document.querySelectorAll('.oc-heat-grid > i[data-level]')).toHaveLength(cells);
  });

  it("shows Codeforces' calendar in place of the drawing, and draws again when asked", () => {
    const section = mountActivity(one('._UserActivityFrame_frame'), TODAY);
    section?.showCodeforcesCalendar();
    expect(document.querySelector('#oc-heat, [data-oc-heat], .oc-heat-scale')).toBeNull();
    expect(one('.oc-heat-head-sub').textContent).toBe('');
    section?.fill(DAYS);
    expect(one('.userActivityRoundBox').dataset.ocHeat).toBe('boxes');
    expect(one('#oc-heat').getAttribute('aria-label')).toBe('Boxes, 4 active days');
    expect(document.querySelectorAll('.oc-heat-scale')).toHaveLength(1);
  });

  it("shows Codeforces' calendar when the drawing fails", () => {
    const draw = vi.spyOn(ACTIVITY_LOOK_TABLE.boxes, 'draw').mockImplementation(() => {
      throw new Error('no drawing');
    });
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mount();
    expect(document.querySelector('#oc-heat, [data-oc-heat]')).toBeNull();
    expect(document.querySelector('#userActivityGraph')).not.toBeNull();
    expect(report).toHaveBeenCalled();
    draw.mockRestore();
    report.mockRestore();
  });

  it.each([
    ['without the year list', /<div class="_UserActivityFrame_selector">[\s\S]*?<\/select><\/label><\/div>/],
    ['without a title row', /<div class="_UserActivityFrame_header">[\s\S]*?<\/select><\/label><\/div><\/div>/],
  ])('offers the looks and the colours to a new account, %s', async (_, part) => {
    expect(PAGE).toMatch(part);
    document.body.innerHTML = PAGE.replace(part, '');
    mountActivity(one('._UserActivityFrame_frame'), TODAY)?.fill(new Map());
    expect(button().previousElementSibling?.textContent).toContain('0 active days');
    expect(document.querySelectorAll('.oc-heat-grid > i[data-level="0"]').length).toBeGreaterThan(360);
    button().click();
    option('violet').click();
    expect(one('._UserActivityFrame_frame').dataset.ocActivityColour).toBe('violet');
    await vi.waitFor(async () => {
      expect((await getSettings()).activityColour).toBe('violet');
    });
  });

  it('recolours without drawing the days again, saves the pick and keeps the panel open', async () => {
    mount();
    button().click();
    const cell = one('.oc-heat-grid > i');
    option('teal').click();
    expect(one('._UserActivityFrame_frame').dataset.ocActivityColour).toBe('teal');
    expect(one('#oc-activity-style').dataset.ocActivityColour).toBe('teal');
    expect(one('.oc-heat-grid > i')).toBe(cell);
    expect(option('teal').getAttribute('aria-checked')).toBe('true');
    expect(option('green').getAttribute('aria-checked')).toBe('false');
    await vi.waitFor(async () => {
      expect((await getSettings()).activityColour).toBe('teal');
    });
  });

  it('offers every look with a drawing and every colour by name, and ignores a page script', () => {
    mount();
    button().click();
    const looks = ACTIVITY_LOOKS.map((id) => option(id));
    expect(looks.map((node) => node.textContent.replace('Default', ''))).toEqual(
      ACTIVITY_LOOKS.map((id) => ACTIVITY_LOOK_LABELS[id]),
    );
    expect(looks.every((node) => node.querySelector('svg path'))).toBe(true);
    expect(ACTIVITY_COLORS.map((id) => option(id).getAttribute('aria-label'))).toEqual([
      'Green',
      'Teal',
      'Blue',
      'Violet',
      'Pink',
      'Red',
      'Orange',
      'Yellow',
      'Grey',
      'Theme',
      'Rank',
    ]);
    clickFromPageScript(option('red'));
    expect(one('._UserActivityFrame_frame').dataset.ocActivityColour).toBe('green');
  });

  it('moves with the arrow keys and gives the focus back on Escape', () => {
    mount();
    button().click();
    expect(document.activeElement).toBe(option(ACTIVITY_LOOKS[0]));
    option('green').focus();
    press('ArrowRight');
    expect(document.activeElement).toBe(option('teal'));
    press('Escape');
    expect(document.activeElement).toBe(button());
  });

  it('follows a choice saved in another tab', async () => {
    mount();
    await saveSettings({ activityColour: 'orange' });
    await vi.waitFor(() => {
      expect(one('._UserActivityFrame_frame').dataset.ocActivityColour).toBe('orange');
    });
  });

  it('opens from Customize profile and fills its preview in the chosen colour', () => {
    mount();
    const customize = one(`#${CUSTOMIZE_POPOVER_ID}`);
    customize.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' }));
    for (const holder of customize.querySelectorAll<HTMLElement>(`[${ACTIVITY_THUMB_ATTRIBUTE}]`)) {
      expect(holder.querySelector('svg path')).not.toBeNull();
      expect(holder.dataset.ocActivityColour).toBe('green');
    }
    const row = one(`#${CUSTOMIZE_POPOVER_ID} button`);
    emitPageEvent(OPEN_ACTIVITY_STYLE_EVENT, { anchor: row });
    one('#oc-activity-style .oc-button--sm').click();
    expect(document.activeElement).toBe(row);
  });
});
