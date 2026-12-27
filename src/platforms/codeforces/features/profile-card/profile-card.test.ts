import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { renderUserHandle } from '@/platforms/codeforces/components/user-handle/user-handle';
import { CUSTOMIZE_POPOVER_ID } from '@/platforms/codeforces/profile-contract';
import { getSettings, saveSettings } from '@/settings/settings';

import { profileCard } from './index';

const PROFILE = `
<div id="sidebar"><div class="roundbox sidebox">Native aside box</div></div>
<div id="pageContent">
  <div class="roundbox">
    <div class="userbox">
      <div class="info">
        <div class="main-info">
          <div class="user-rank"><span class="user-cyan">Specialist </span></div>
          <h1><a href="/profile/someone" class="rated-user user-cyan">someone</a></h1>
          <div><div>Some One, <a href="/ratings/country/India/city/Pune">Pune</a>, <a href="/ratings/country/India">India</a></div>
            <div>From <a href="/ratings/organization/7">Some University</a></div></div>
        </div>
        <ul>
          <li><img src="/s/1/images/icons/rating-24x24.png"> Contest rating: <span class="user-cyan">1500</span>
            <span class="smaller">(max. <span class="user-blue">expert, </span> <span class="user-blue">1650</span>)</span></li>
          <li><img src="/s/1/images/icons/star_blue_24.png"> Contribution: <span>0</span></li>
          <li><img src="/s/1/images/icons/star_yellow_24.png"> Friend of: 1234 users</li>
          <li><img src="/s/1/images/icons/mail.png"> someone@example.com</li>
          <li>Last visit: <span class="format-humantime" title="Dec/19/2026 01:15">18 hours ago</span></li>
          <li>Registered: <span class="format-humantime" title="Sep/23/2023 21:52">3 years ago</span></li>
        </ul>
      </div>
    </div>
  </div>
  <style></style>
  <div class="roundbox"><form id="typeSelectForm"><select><option value="rated" selected>Rated</option></select></form>
  <div id="usersRatingGraphPlaceholder"></div></div>
  <div class="_UserActivityFrame_frame">
    <div class="roundbox userActivityRoundBox">
    <div class="_UserActivityFrame_header">Native activity header
      <div class="_UserActivityFrame_selector"><select name="yearSelect"><option value="" selected>Choose year</option>
        <option value="2025">2025</option></select></div>
    </div>
    <div id="userActivityGraph"></div>
    <div class="_UserActivityFrame_footer">
      <div class="_UserActivityFrame_countersRow">
        <div class="_UserActivityFrame_counter"><div class="_UserActivityFrame_counterValue">738 problems</div></div>
        <div class="_UserActivityFrame_counter"><div class="_UserActivityFrame_counterValue">4 problems</div></div>
        <div class="_UserActivityFrame_counter"><div class="_UserActivityFrame_counterValue">2 problems</div></div>
      </div>
      <div class="_UserActivityFrame_countersRow">
        <div class="_UserActivityFrame_counter"><div class="_UserActivityFrame_counterValue">95 days</div></div>
        <div class="_UserActivityFrame_counter"><div class="_UserActivityFrame_counterValue">3    days
        </div></div>
        <div class="_UserActivityFrame_counter"><div class="_UserActivityFrame_counterValue">1 day</div></div>
      </div>
    </div>
    </div>
  </div>
  <script>renderCalendar({ data: { "2025-03-04": { items: [ 3 ] }, "2025-03-05": { items: [ 1 ] } } });</script>
</div>`;

/** Every element the feature adds to the profile page. */
const OVERCLOCK_PARTS = [
  '#oc-profile-hero',
  '#oc-heat',
  '.oc-pc-restore',
  '.oc-plot-head',
  '.oc-heat-head',
  '.oc-heat-scale',
  '.oc-activity-button',
];

/** Display of `selector`, read from a fresh copy beside it: happy-dom keeps an element's computed style after `<html>` changes. */
const display = (selector: string): string => {
  const node = document.querySelector(selector);
  if (!node) throw new Error(`missing ${selector}`);
  const copy = node.cloneNode(true) as Element;
  node.after(copy);
  const value = getComputedStyle(copy).display;
  copy.remove();
  return value;
};

/** Sets the html markers the theme controllers set: `data-oc-ds` and `oc-skin` in palette themes, neither in Classic. */
function showLook(look: 'classic' | 'palette'): void {
  const root = document.documentElement;
  root.classList.toggle('oc-skin', look === 'palette');
  if (look === 'palette') root.dataset.ocDs = 'overclock';
  else delete root.dataset.ocDs;
}

const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  // happy-dom has no popovers
  Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: vi.fn() });
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))),
  );
});

describe('profile card in each look', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    document.head.innerHTML = `<style>${readFileSync(join(import.meta.dirname, 'profile-card.css'), 'utf8')}</style>`;
    document.body.innerHTML = PROFILE;
    document.documentElement.className = '';
    delete document.documentElement.dataset.ocDs;
    await profileCard.start(new URL('https://codeforces.com/profile/someone'));
    await settled();
  });

  it('shows the Codeforces profile as drawn in Classic, with every Overclock part hidden', () => {
    showLook('classic');
    expect(document.documentElement.classList.contains('oc-pc-on')).toBe(true);
    expect(display('.oc-native-userbox')).not.toBe('none');
    for (const part of OVERCLOCK_PARTS) expect(display(part), part).toBe('none');
  });

  it('keeps the Codeforces profile in Classic with the setting off', async () => {
    showLook('classic');
    await saveSettings({ profileSections: { poster: false } });
    await settled();
    expect(display('.oc-native-userbox')).not.toBe('none');
    for (const part of OVERCLOCK_PARTS) expect(display(part), part).toBe('none');
  });

  it('replaces the user box in a palette theme while the setting is on, and restores it when off', async () => {
    showLook('palette');
    expect(display('.oc-native-userbox')).toBe('none');
    expect(display('.oc-pc-restore')).toBe('none');
    await saveSettings({ profileSections: { poster: false } });
    await settled();
    expect(display('.oc-native-userbox')).not.toBe('none');
    expect(display('.oc-pc-restore')).toBe('inline-flex');
    expect(display('#oc-profile-hero')).toBe('none');
  });

  it('follows a live switch from a palette theme to Classic and back without a reload', () => {
    showLook('palette');
    expect(display('.oc-native-userbox')).toBe('none');
    showLook('classic');
    expect(display('.oc-native-userbox')).not.toBe('none');
    for (const part of OVERCLOCK_PARTS) expect(display(part), part).toBe('none');
    showLook('palette');
    expect(display('.oc-native-userbox')).toBe('none');
  });

  it('puts the facts of the user box and the activity block on the card, in the Standard layout', () => {
    const hero = document.querySelector<HTMLElement>('#oc-profile-hero');
    expect(hero?.dataset).toMatchObject({ ocPc: 'standard', ocRank: 'cyan', ocBand: 'specialist' });
    const handle = renderUserHandle(
      { handle: 'someone', rankClass: 'user-cyan' },
      { className: 'oc-profile-hero-handle', hoverCard: false, friendMark: false },
    );
    expect(hero?.querySelector('.oc-profile-hero-handle')?.outerHTML).toBe(handle.outerHTML);
    expect([...(hero?.querySelectorAll('.oc-profile-hero-item') ?? [])].map((item) => item.textContent)).toEqual([
      'Some One',
      'Member since Sep 2023',
      'Seen 18 hours ago',
    ]);
    const tiles = [...document.querySelectorAll('.oc-stat-tile')].map((tile) => [
      tile.querySelector('dt')?.textContent,
      tile.querySelector('.oc-stat-tile-value')?.textContent,
      tile.querySelector('.oc-late-note')?.textContent,
    ]);
    expect(tiles).toEqual([
      ['Solved', '738', 'last year 4 · last month 2'],
      ['Best streak', '95 days', 'last year 3 · last month 1'],
      ['Contests', '\u00a0', undefined],
      ['Friend of', '1,234', undefined],
    ]);
    expect(document.querySelector<HTMLElement>('[data-oc-fact="solved"]')?.title).toBe(
      '738 solved in total, 4 in the last year, 2 in the last month',
    );
    const plate = hero?.querySelector('.oc-institute');
    expect(plate?.querySelector('a')?.getAttribute('href')).toBe('/ratings/organization/7');
    expect(plate?.querySelector('.oc-institute-name')?.textContent).toBe('Some University');
    expect(plate?.querySelector('.oc-institute-place')?.textContent).toBe('Pune, India');
    expect(plate?.querySelector('.oc-institute-place')?.getAttribute('aria-label')).toBe('Location: Pune, India');
    expect(plate?.querySelector('.oc-profile-hero-flag')?.getAttribute('src')).toContain('/flags/IN.svg');
  });

  it('makes the rating and rank the hero: current in its rank, the ladder, the next rank and the peak in its own', () => {
    const rank = document.querySelector('.oc-rank-hero');
    expect(rank?.querySelector('.oc-rank-hero-rating')?.textContent).toBe('1500');
    expect(rank?.querySelector('.oc-rank-hero-title')?.textContent).toBe('Specialist');
    expect(rank?.querySelector('.oc-rank-ladder')?.getAttribute('aria-label')).toBe('1500, 100 points to Expert');
    expect(rank?.querySelector('.oc-rank-hero-next')?.textContent).toBe('100 to Expert');
    expect(rank?.querySelector('.oc-rank-hero-peak')?.textContent).toBe('Peak 1650 Expert');
    expect(rank?.querySelector('.oc-rank-hero-peak')?.getAttribute('data-oc-rank')).toBe('blue');
  });

  it('leaves out a contribution of 0 and has no picture frame when the user has no photo', () => {
    expect(document.querySelector('.oc-profile-hero-who')?.textContent).not.toContain('Contribution');
    expect(document.querySelector('.oc-profile-hero-photo')).toBeNull();
  });

  it('shows the picked card at once, saves it, and follows a change from another tab', async () => {
    const variant = (): string | undefined => document.querySelector<HTMLElement>('#oc-profile-hero')?.dataset.ocPc;
    const actions = document.querySelector('.oc-profile-hero-actions');
    document.querySelector<HTMLButtonElement>('.oc-pc-style')?.click();
    document.querySelector<HTMLButtonElement>('#oc-card-style [data-value="player"]')?.click();
    expect(variant()).toBe('player');
    await settled();
    expect((await getSettings()).profileCardVariant).toBe('player');
    await saveSettings({ profileCardVariant: 'quiet' });
    await settled();
    expect(variant()).toBe('quiet');
    expect(document.querySelector('.oc-profile-hero-actions')).toBe(actions);
    expect(document.querySelectorAll('.oc-pc-menu')).toHaveLength(1);
  });

  it('prints the email only inside the More menu, masked', () => {
    const hero = document.querySelector('#oc-profile-hero');
    const copy = hero?.cloneNode(true) as Element;
    copy.querySelector('.oc-pc-menu')?.remove();
    expect(copy.textContent).not.toContain('example.com');
    expect(hero?.querySelector('.oc-pc-email')?.textContent).toBe('s••••••@example.com');
  });

  it('draws the heatmap from the page data beside the hidden Codeforces calendar, and redraws a picked year', () => {
    const heat = document.querySelector('#userActivityGraph + #oc-heat');
    expect(heat).not.toBeNull();
    expect(document.querySelector('.userActivityRoundBox')?.hasAttribute('data-oc-heat')).toBe(true);
    expect(heat?.querySelectorAll('.oc-heat-grid > i')).toHaveLength(53 * 7);
    const select = document.querySelector<HTMLSelectElement>('select[name="yearSelect"]');
    if (!select) throw new Error('missing year select');
    select.value = '2025';
    select.dispatchEvent(new Event('change'));
    expect(heat?.querySelectorAll('.oc-heat-grid > i[data-level]')).toHaveLength(365);
    expect(heat?.querySelector('[data-level="3"]')?.getAttribute('data-tip')).toBe('Tue, Mar 4, 2025');
    expect(heat?.querySelector('[data-level="0"]')?.getAttribute('data-tip')).toBe('Wed, Jan 1, 2025, no activity');
    expect(document.querySelector('.oc-heat-head-sub')?.textContent).toBe('2 active days in 2025');
  });

  it('marks the rating graph and the activity block off when their sections are switched off', async () => {
    const ratingBox = document.querySelector('#usersRatingGraphPlaceholder')?.parentElement;
    const activity = document.querySelector('._UserActivityFrame_frame');
    expect(ratingBox?.hasAttribute('data-oc-profile-off')).toBe(false);
    expect(activity?.hasAttribute('data-oc-profile-off')).toBe(false);
    await saveSettings({ profileSections: { rating: false, activity: false } });
    await settled();
    expect(ratingBox?.hasAttribute('data-oc-profile-off')).toBe(true);
    expect(activity?.hasAttribute('data-oc-profile-off')).toBe(true);
    expect(document.documentElement.classList.contains('oc-pc-on')).toBe(true);
  });

  it('adds no profile card of its own', () => {
    expect(document.querySelector('#oc-profile-card')).toBeNull();
  });
});

const UNRATED_PROFILE = PROFILE.replace(
  /<li><img src="\/s\/1\/images\/icons\/rating-24x24\.png">[\s\S]*?<\/li>/,
  '',
).replace(
  /<div class="roundbox"><form id="typeSelectForm">[\s\S]*?<div id="usersRatingGraphPlaceholder"><\/div><\/div>/,
  '',
);

describe('profile card of a user with no rated contest', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    document.body.innerHTML = UNRATED_PROFILE;
    await profileCard.start(new URL('https://codeforces.com/profile/someone'));
    await settled();
  });

  it('says Unrated, with no rating, peak, change or contest count and no rating title row', () => {
    expect(document.querySelector('#usersRatingGraphPlaceholder')).toBeNull();
    expect([...document.querySelectorAll<HTMLElement>('.oc-stat-tile')].map((tile) => tile.dataset.ocFact)).toEqual([
      'solved',
      'best-streak',
      undefined,
    ]);
    expect(document.querySelector('.oc-plot-head')).toBeNull();
    expect(document.querySelector('[data-oc-profile-off]')).toBeNull();
    expect(document.querySelector('.oc-rank-hero')?.textContent).toBe(
      'UnratedNo rated contests yetFirst rated contest sets the rank',
    );
    expect(document.querySelector('.oc-rank-ladder-empty')).not.toBeNull();
  });
});

const OWN_PROFILE = PROFILE.replace(
  '<div class="info">',
  '<div class="title-photo"><img src="/userpic/1/title/a.jpg"></div><a id="change-title-photo"></a><div class="unset-title-photo-form"><form></form></div><div class="info">',
);

describe('removing the profile photo', () => {
  const submit = vi.fn();
  const menuButton = () => document.querySelector<HTMLButtonElement>('.oc-pc-more > button');
  const dialog = () => document.querySelector<HTMLDialogElement>('dialog.oc-dialog');
  const answer = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('dialog.oc-dialog button')].find(
      (button) => button.textContent === label,
    );

  beforeEach(async () => {
    fakeBrowser.reset();
    submit.mockClear();
    document.body.innerHTML = OWN_PROFILE;
    vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(submit);
    vi.stubGlobal('confirm', submit);
    Object.defineProperty(HTMLElement.prototype, 'getAnimations', { configurable: true, value: () => [] });
    await profileCard.start(new URL('https://codeforces.com/profile/someone'));
    await settled();
    menuButton()?.click();
    [...document.querySelectorAll<HTMLButtonElement>('.oc-pc-menu button')]
      .find((row) => row.textContent === 'Remove photo')
      ?.click();
  });

  it('is not offered to a person without a photo', async () => {
    document.body.innerHTML = OWN_PROFILE.replace('/userpic/1/title/a.jpg', '/userpic/no-title.jpg');
    await profileCard.start(new URL('https://codeforces.com/profile/someone'));
    await settled();
    menuButton()?.click();
    const menu = document.querySelector('.oc-pc-menu')?.textContent;
    expect(menu).toContain('View the original Codeforces box');
    expect(menu).not.toContain('Remove photo');
  });

  it('asks in a dialog of its own, with Cancel focused first', () => {
    expect(dialog()?.open).toBe(true);
    expect(document.activeElement).toBe(answer('Cancel'));
    expect(submit).not.toHaveBeenCalled();
  });

  it('keeps the photo on Cancel and gives the focus back to the menu button', async () => {
    answer('Cancel')?.click();
    await settled();
    expect(submit).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(menuButton());
  });

  it('sends the form of Codeforces once on Remove photo', async () => {
    answer('Remove photo')?.click();
    await settled();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
  });
});

const PROFILE_WITH_LINKS = PROFILE.replace(
  '<li>Last visit:',
  '<li><a href="/blog/someone">Blog entries (3)</a></li><li><a href="/comments/with/someone">Comments</a></li><li>Last visit:',
);

describe('profile card More menu', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    document.body.innerHTML = PROFILE_WITH_LINKS;
    await profileCard.start(new URL('https://codeforces.com/profile/someone'));
    await settled();
  });

  it('moves focus into its rows on open, between them with the arrow keys, Home and End, and back on Escape', () => {
    const button = document.querySelector<HTMLButtonElement>('.oc-pc-more > button');
    button?.focus();
    button?.click();
    const rows = [...document.querySelectorAll<HTMLElement>('.oc-pc-menu [role="menuitem"]')];
    expect(rows.map((row) => row.textContent)).toEqual([
      'Blog (3)',
      'Comments',
      'Emails••••••@example.com',
      'View the original Codeforces box',
    ]);
    const press = (key: string): void => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    };
    press('ArrowDown');
    expect(document.activeElement).toBe(rows[1]);
    press('End');
    expect(document.activeElement).toBe(rows[3]);
    press('ArrowDown');
    expect(document.activeElement).toBe(rows[0]);
    press('ArrowUp');
    expect(document.activeElement).toBe(rows[3]);
    press('Home');
    expect(document.activeElement).toBe(rows[0]);
    press('Escape');
    expect(document.querySelector<HTMLElement>('.oc-pc-menu')?.hidden).toBe(true);
    expect(document.activeElement).toBe(button);
  });

  it('lists at its foot what a card leaves out, with no row to press', () => {
    const facts = [...document.querySelectorAll('.oc-pc-menu-fact')].map((fact) =>
      [...fact.children].map((node) => node.textContent),
    );
    expect(facts).toEqual([
      ['Friend of', '1,234'],
      ['Last visit', '18 hours ago'],
      ['Registered', 'Sep 2023'],
    ]);
    expect(document.querySelector('[role="menu"] .oc-pc-menu-fact')).toBeNull();
  });

  it('offers Customize profile while the profile panel has it, asked again on every open', () => {
    const button = document.querySelector<HTMLButtonElement>('.oc-pc-more > button');
    const rows = (): (string | null)[] =>
      [...document.querySelectorAll('.oc-pc-menu [role="menuitem"]')].map((row) => row.textContent);
    button?.click();
    expect(rows()).not.toContain('Customize profile');
    button?.click();
    const popover = document.createElement('div');
    popover.id = CUSTOMIZE_POPOVER_ID;
    const show = vi.fn();
    Object.defineProperty(popover, 'showPopover', { value: show });
    document.body.append(popover);
    button?.click();
    expect(rows().slice(-2)).toEqual(['Customize profile', 'View the original Codeforces box']);
    [...document.querySelectorAll<HTMLElement>('.oc-pc-menu [role="menuitem"]')].at(-2)?.click();
    expect(show).toHaveBeenCalledTimes(1);
    expect(document.querySelector<HTMLElement>('.oc-pc-menu')?.hidden).toBe(true);
  });

  it('logs a rejected settings write from View the original Codeforces box, with no unhandled rejection', async () => {
    vi.spyOn(fakeBrowser.storage.sync, 'set').mockRejectedValue(new Error('Extension context invalidated.'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    [...document.querySelectorAll<HTMLButtonElement>('.oc-pc-menu button')]
      .find((row) => row.textContent === 'View the original Codeforces box')
      ?.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledWith('[Overclock] profile card setting was not saved', expect.any(Error));
  });

  it('says the copy failed where the check mark shows, when the browser refuses the clipboard', async () => {
    const writeText = vi.fn().mockRejectedValue(new DOMException('Write permission denied.', 'NotAllowedError'));
    vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({ writeText } as unknown as Clipboard);
    document.querySelector<HTMLButtonElement>('.oc-pc-menu [title="Show and copy your email"]')?.click();
    await settled();
    expect(writeText).toHaveBeenCalledWith('someone@example.com');
    expect(document.querySelector<HTMLElement>('.oc-pc-email')?.dataset.copied).toBe('Failed');
  });
});

describe('profile poster facts of other users', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('marks the first letter of the legendary title and draws no place or organization item without them', async () => {
    document.body.innerHTML = PROFILE.replace(/user-cyan/g, 'user-legendary')
      .replace('Specialist ', 'Legendary Grandmaster ')
      .replace('>1500<', '>3408<')
      .replace(/<div><div>Some One[\s\S]*?<\/div><\/div>/, '<div><div>Some One</div></div>');
    await profileCard.start(new URL('https://codeforces.com/profile/someone'));
    await settled();
    expect(document.querySelector('.oc-profile-hero-first-letter')?.textContent).toBe('L');
    expect(document.querySelector('.oc-rank-hero-title')?.textContent).toBe('LegendaryGrandmaster');
    expect(document.querySelector('.oc-institute')).toBeNull();
    expect(document.querySelector('.oc-stat-tiles-tall')).not.toBeNull();
  });
});

describe('the user box while the page is parsed', () => {
  const root = document.documentElement;
  const [beforeGraph = '', fromGraph = ''] = PROFILE.split(/(?=<div class="roundbox"><form)/);
  const skin = (file: string): string => readFileSync(join(import.meta.dirname, '../../skin', file), 'utf8');
  /** The skin's own rule for the wait, with its two names written out the way the skin compiler does. */
  const waitRule = (): string => {
    const rule = /:--oc-root[^{}]*\[data-oc-pc-wait\][^{}]*\{[^}]*\}/.exec(skin('kit/profile.css'))?.[0] ?? '';
    const frame = /:--oc-profile-userbox-frame ([^;]+);/.exec(skin('catalog/profile.css'))?.[1] ?? '';
    return rule.replace(':--oc-root', 'html[data-oc-ds]').replace(':--oc-profile-userbox-frame', frame);
  };
  const nativeVisibility = (): string => {
    const box = document.querySelector('.roundbox:has(> .userbox)');
    return box ? getComputedStyle(box).visibility : 'missing';
  };
  const parse = (html: string): void => {
    const next = document.createElement('div');
    next.innerHTML = html;
    document.querySelector('#pageContent')?.append(...next.childNodes);
  };
  const finish = (): void => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
    document.dispatchEvent(new Event('DOMContentLoaded'));
  };

  beforeEach(() => {
    fakeBrowser.reset();
    document.head.innerHTML = `<style>${readFileSync(join(import.meta.dirname, 'profile-card.css'), 'utf8')}${waitRule()}</style>`;
    document.body.innerHTML = beforeGraph;
    root.className = 'oc-pc-on';
    root.dataset.ocDs = 'overclock';
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    root.removeAttribute('data-oc-pc-wait');
    delete root.dataset.ocDs;
  });

  it('is hidden until the card is there, which is before the rating graph has its content', async () => {
    void profileCard.start(new URL('https://codeforces.com/profile/someone'));
    expect(nativeVisibility()).toBe('hidden');
    parse('<style></style>');
    await settled();
    expect(document.querySelector('#oc-profile-hero')).toBeNull();
    parse('<div class="roundbox"></div>');
    await settled();
    expect(document.querySelector('#oc-profile-hero')?.nextElementSibling?.className).toContain('oc-native-userbox');
    expect(document.querySelector('#usersRatingGraphPlaceholder')).toBeNull();
    expect(document.querySelector('#oc-profile-hero [data-oc-fact="contests"]')).not.toBeNull();
    expect(root.hasAttribute('data-oc-pc-wait')).toBe(false);
    finish();
  });

  it('requests the emblem of the card before the card is there, from the address that the card then shows', async () => {
    root.classList.add('oc-skin');
    void profileCard.start(new URL('https://codeforces.com/profile/someone'));
    await settled();
    const early = document.querySelector<HTMLElement>('.oc-emblem.oc-emblem-early');
    expect(early?.style.getPropertyValue('--oc-emblem-on-dark')).toContain('/ranks/');
    expect(document.querySelector('#oc-profile-hero')).toBeNull();
    parse('<div class="roundbox"></div>');
    await settled();
    const emblem = document.querySelector<HTMLElement>('#oc-profile-hero .oc-rank-hero-emblem .oc-emblem');
    expect(emblem?.style.getPropertyValue('--oc-emblem-on-dark')).toBe(
      early?.style.getPropertyValue('--oc-emblem-on-dark'),
    );
    finish();
    window.dispatchEvent(new Event('load'));
    expect(document.querySelector('.oc-emblem-early')).toBeNull();
    root.classList.remove('oc-skin');
  });

  it('requests no emblem in Classic, which has a page tone but shows no card', async () => {
    root.dataset.ocMode = 'light';
    void profileCard.start(new URL('https://codeforces.com/profile/someone'));
    await settled();
    expect(document.querySelector('.oc-emblem-early')).toBeNull();
    parse('<div class="roundbox"></div>');
    finish();
    await settled();
    delete root.dataset.ocMode;
  });

  it('draws the activity of a person without a graph before the page is complete, also behind the sections', async () => {
    const [frame = '', data = ''] = fromGraph
      .slice(fromGraph.indexOf('<div class="_UserActivityFrame_frame">'))
      .split(/(?=<script>)/);
    void profileCard.start(new URL('https://codeforces.com/profile/someone'));
    expect(root.hasAttribute('data-oc-activity-wait')).toBe(true);
    parse('<style></style><div class="roundbox"></div>');
    await settled();
    parse(frame);
    await settled();
    const activity = document.querySelector('._UserActivityFrame_frame');
    expect(root.hasAttribute('data-oc-activity-wait')).toBe(false);
    expect(activity?.ariaBusy).toBe('true');
    expect(activity?.querySelector('#oc-heat')).not.toBeNull();
    parse('<section class="oc-pi"></section>');
    parse(data.slice(0, data.indexOf('</div>')));
    await settled();
    expect(activity?.ariaBusy).toBe('true');
    parse('<div></div>');
    await settled();
    expect(activity?.ariaBusy).toBeNull();
    expect(activity?.querySelector('#oc-heat')).not.toBeNull();
    finish();
  });

  it('gives way to a card style that is picked before the page is complete, and the style stays', async () => {
    const started = profileCard.start(new URL('https://codeforces.com/profile/someone'));
    parse('<div class="roundbox"></div>');
    await settled();
    document.querySelector<HTMLButtonElement>('.oc-pc-style')?.click();
    document.querySelector<HTMLButtonElement>('#oc-card-style [data-value="player"]')?.click();
    await settled();
    parse(fromGraph);
    finish();
    await started;
    await settled();
    expect(document.querySelector<HTMLElement>('#oc-profile-hero')?.dataset.ocPc).toBe('player');
  });

  it('stays on screen in Classic and with the card switched off', () => {
    void profileCard.start(new URL('https://codeforces.com/profile/someone'));
    root.classList.remove('oc-pc-on');
    expect(nativeVisibility()).not.toBe('hidden');
    root.classList.add('oc-pc-on');
    delete root.dataset.ocDs;
    expect(nativeVisibility()).not.toBe('hidden');
    finish();
  });

  it('comes back when the card cannot be built', async () => {
    const before = vi.spyOn(Element.prototype, 'before').mockImplementation(() => {
      throw new Error('no card');
    });
    const started = profileCard.start(new URL('https://codeforces.com/profile/someone'));
    const failed = expect(started).rejects.toThrow('no card');
    parse(fromGraph);
    await failed;
    before.mockRestore();
    expect(nativeVisibility()).not.toBe('hidden');
    expect(document.querySelector('.oc-native-userbox')).toBeNull();
    expect(document.querySelector('#oc-profile-hero')).toBeNull();
  });

  it('leaves a page without a user box as it is', async () => {
    document.body.innerHTML = '<div id="pageContent"><div class="roundbox">No such user</div></div>';
    const started = profileCard.start(new URL('https://codeforces.com/profile/someone'));
    finish();
    await started;
    expect(root.hasAttribute('data-oc-pc-wait')).toBe(false);
    expect(document.querySelector('#oc-profile-hero')).toBeNull();
  });
});
