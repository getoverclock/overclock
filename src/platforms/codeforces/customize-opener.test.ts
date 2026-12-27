import { DEFAULT_SETTINGS } from '@/settings/settings';

import { heroActions } from './features/profile-card/actions';
import { mountHero } from './features/profile-card/hero-card';
import { readHeroValues } from './features/profile-card/hero-values';
import { readUserbox } from './features/profile-card/read-userbox';
import { customizeSheet } from './features/profile-insights/customize-sheet';
import type { ProfilePanel } from './features/profile-insights/panel-state';
import { CARD_VARIANTS } from './profile-layout';

const panel: ProfilePanel = {
  handle: 'someone',
  signedInHandle: 'someone',
  viewingSelf: true,
  data: { sum: null, sumAt: 0, me: null, hist: null, ps: null, contests: null, errors: {} },
  ui: { selectedBucket: null, seed: 1, expanded: {} },
  root: document.body,
  settings: DEFAULT_SETTINGS,
  render: () => undefined,
  save: () => Promise.resolve(),
  reload: () => undefined,
  loadAgain: () => undefined,
};

// Two features meet here: the menu of the real card opens the real sheet, so a new wrapper in the card shows up.
it.each(CARD_VARIANTS)('Customize profile gives the focus back to the More button of the %s card', (variant) => {
  const { element: sheet } = customizeSheet(panel, () => ({ viewingSelf: true, signedIn: true, skinned: true }));
  document.body.innerHTML = `
    <div id="native"><div class="info"><h1><a href="/profile/someone">someone</a></h1></div></div>
    <button class="bar">Customize profile</button>`;
  document.body.append(sheet);
  const native = document.querySelector('#native') ?? document.body;
  const facts = readUserbox(native);
  const values = readHeroValues(facts, false);
  const picker = document.createElement('button');
  mountHero(
    native,
    values,
    heroActions(facts, values, native, picker, () => undefined),
    variant,
  );
  /** happy-dom has no popovers, so the test sends what the browser sends. */
  const toggle = (newState: 'open' | 'closed'): void => {
    for (const type of ['beforetoggle', 'toggle']) {
      sheet.dispatchEvent(Object.assign(new Event(type), { newState }));
    }
  };
  const close = (): void => {
    (document.activeElement as HTMLElement | null)?.blur();
    toggle('closed');
  };
  Object.defineProperty(sheet, 'showPopover', {
    value: () => {
      toggle('open');
      sheet.focus();
    },
  });

  // The other opener first: a lookup that finds nothing must not answer with the last one.
  const bar = document.querySelector<HTMLElement>('.bar');
  bar?.focus();
  sheet.showPopover();
  close();
  expect(document.activeElement).toBe(bar);

  const more = document.querySelector<HTMLElement>('.oc-pc-more > button');
  more?.click();
  const row = [...document.querySelectorAll<HTMLElement>('.oc-pc-menu [role="menuitem"]')].find(
    (item) => item.textContent === 'Customize profile',
  );
  row?.focus();
  expect(document.activeElement).toBe(row);
  row?.click();
  close();
  expect(more).not.toBeNull();
  expect(document.activeElement).toBe(more);
});
