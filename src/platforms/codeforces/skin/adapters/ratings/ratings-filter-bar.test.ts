import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as queries from '@/platforms/codeforces/api/queries';
import * as institutionData from '@/platforms/codeforces/ratings/institution-data';
import * as session from '@/platforms/codeforces/session';
import { isPageMainTable } from '@/platforms/codeforces/skin/adapters/table-shape';

import { ratingsFilterBar, ratingsFriendsBar, scopeLabel } from './ratings-filter-bar';

const rows = (count: number) =>
  Array.from({ length: count }, (_, i) => `<tr><td>${i + 1}</td><td>user${i}</td><td>3</td><td>1500</td></tr>`).join(
    '',
  );

const PAGE = `
<div id="pageContent">
  <div style="float:right"><form id="locationSelect">
    <select name="countryName"><option value="" selected>any country</option><option value="India">India, 106220</option><option value="China">China, 29504</option></select>
    <select name="cityName" disabled><option value="" selected>any city</option></select>
    <select name="organizationId"><option value="" selected>any organization</option><option value="1">NIT Agartala, 328</option><option value="2">NIT Agartala , 283, 2</option></select>
  </form></div>
  <br class="clearfix">
  <div class="datatable ratingsDatatable"><div>Rating: users participated in recent 6 months</div><div><table><tr><th></th><th>Who</th><th>#</th><th>=</th></tr>${rows(30)}</table></div></div>
</div>`;

/** Lets the packaged data arrive; the clock is a fake one. */
const dataRead = () => vi.advanceTimersByTimeAsync(1);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  // happy-dom has no scheduler.
  vi.stubGlobal('scheduler', {
    postTask: (task: () => unknown) =>
      new Promise((resolve) =>
        setTimeout(() => {
          resolve(task());
        }),
      ),
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ratingsFilterBar', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))),
    );
    vi.stubGlobal('requestIdleCallback', vi.fn());
  });

  it('builds one bar above the table, leaves the native form in place and forwards a choice to its select', () => {
    document.body.innerHTML = PAGE;
    const form = document.querySelector<HTMLFormElement>('#locationSelect');
    const parent = form?.parentElement;
    if (!form) throw new Error('no form');
    const changed = vi.fn();
    const country = form.querySelector<HTMLSelectElement>('[name=countryName]');
    country?.addEventListener('change', () => {
      changed(country.value);
    });
    ratingsFilterBar.adapt(form);
    const bar = document.querySelector('[data-oc-filter-bar]');
    expect(bar?.nextElementSibling?.matches('.ratingsDatatable')).toBe(true);
    expect(form.parentElement).toBe(parent);
    // No City control: the world list has no city to choose.
    expect([...(bar?.querySelectorAll('.oc-filter-bar__name') ?? [])].map((name) => name.textContent)).toEqual([
      'Country',
      'Organization',
    ]);
    expect(bar?.querySelector('.oc-list-search input')?.getAttribute('aria-label')).toBe('Find on this page');
    bar?.querySelector<HTMLButtonElement>('[data-oc-loc=oc-loc-country] > button')?.click();
    const china = [...document.querySelectorAll('[role=option]')].find((node) => node.textContent.includes('China'));
    (china as HTMLElement | undefined)?.click();
    expect(country?.value).toBe('China');
    expect(changed).toHaveBeenCalledWith('China');
    ratingsFilterBar.revert?.(form);
    expect(document.querySelector('[data-oc-filter-bar]')).toBeNull();
  });

  it('lists countries by users, highest first', () => {
    document.body.innerHTML = PAGE;
    const form = document.querySelector<HTMLFormElement>('#locationSelect');
    if (!form) throw new Error('no form');
    ratingsFilterBar.adapt(form);
    document.querySelector<HTMLButtonElement>('[data-oc-loc=oc-loc-country] > button')?.click();
    const names = [...document.querySelectorAll('[data-oc-loc=oc-loc-country] [role=option]')].map((node) =>
      node.getAttribute('aria-label'),
    );
    expect(names).toEqual(['Any country', 'India, 106,220 people', 'China, 29,504 people']);
    ratingsFilterBar.revert?.(form);
  });

  // The slices of 500 options are tested on `locationOptionReader`: happy-dom takes quadratic time for a long select.
  it('reads the organizations, trims the select, builds the index and its rows in idle callbacks of their own', async () => {
    const schools = Array.from({ length: 20 }, (_, i) => `<option value="${i + 10}">School ${i}, ${i + 10}</option>`);
    document.body.innerHTML = PAGE.replace('<option value="2">NIT Agartala , 283, 2</option>', schools.join(''));
    const idle: IdleRequestCallback[] = [];
    vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => idle.push(callback));
    const form = document.querySelector<HTMLFormElement>('#locationSelect');
    if (!form) throw new Error('no form');
    ratingsFilterBar.adapt(form);
    await dataRead();
    let callbacks = 0;
    for (let callback = idle.shift(); callback; callback = idle.shift(), callbacks++) {
      let slices = 1;
      callback({ didTimeout: false, timeRemaining: () => (slices-- > 0 ? 50 : 0) });
    }
    expect(callbacks).toBeGreaterThanOrEqual(4);
    document.querySelector<HTMLButtonElement>('[data-oc-loc=oc-loc-organization] > button')?.click();
    expect(
      document.querySelector('[data-oc-loc=oc-loc-organization] [role=option][aria-label^="School 19,"]'),
    ).not.toBeNull();
    ratingsFilterBar.revert?.(form);
  });
});

describe('ratingsFilterBar native options', () => {
  const values = (name: string) =>
    [...(document.querySelector<HTMLSelectElement>(`[name=${name}]`)?.options ?? [])].map((option) => option.value);
  const drainIdle = async (idle: IdleRequestCallback[]) => {
    await dataRead();
    for (let callback = idle.shift(); callback; callback = idle.shift())
      callback({ didTimeout: false, timeRemaining: () => 50 });
  };
  const choose = (picker: string, label: string) => {
    document.querySelector<HTMLButtonElement>(`[data-oc-loc=${picker}] > button`)?.click();
    [...document.querySelectorAll<HTMLElement>(`[data-oc-loc=${picker}] [role=option]`)]
      .find((node) => node.getAttribute('aria-label')?.startsWith(label))
      ?.click();
  };
  let idle: IdleRequestCallback[];

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))),
    );
    idle = [];
    vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => idle.push(callback));
  });

  it('keeps only the "any" and the chosen option once read, and puts every option back on revert', async () => {
    document.body.innerHTML = PAGE;
    const organization = document.querySelector<HTMLSelectElement>('[name=organizationId]');
    const form = document.querySelector<HTMLFormElement>('#locationSelect');
    if (!form || !organization) throw new Error('no form');
    organization.value = '2';
    ratingsFilterBar.adapt(form);
    expect(values('countryName')).toEqual(['']);
    await drainIdle(idle);
    expect(values('organizationId')).toEqual(['', '2']);
    ratingsFilterBar.revert?.(form);
    expect(values('countryName')).toEqual(['', 'India', 'China']);
    expect(values('organizationId')).toEqual(['', '1', '2']);
    expect(organization.value).toBe('2');
  });

  it('hands Codeforces the chosen value of a trimmed select, "any" included', async () => {
    document.body.innerHTML = PAGE;
    const form = document.querySelector<HTMLFormElement>('#locationSelect');
    if (!form) throw new Error('no form');
    const sent: string[] = [];
    for (const select of form.querySelectorAll('select'))
      select.addEventListener('change', () => {
        sent.push(`${select.name}=${select.value}`);
      });
    ratingsFilterBar.adapt(form);
    await drainIdle(idle);
    choose('oc-loc-organization', 'NIT Agartala, 330 people');
    choose('oc-loc-country', 'China');
    choose('oc-loc-organization', 'Any organization');
    choose('oc-loc-country', 'Any country');
    expect(sent).toEqual(['organizationId=1', 'countryName=China', 'organizationId=', 'countryName=']);
    ratingsFilterBar.revert?.(form);
  });
});

describe('ratingsFilterBar lists with fewer than 10 people', () => {
  const SMALL_PAGE = PAGE.replace(
    '<option value="China">China, 29504</option>',
    '<option value="China">China, 29504</option><option value="Nauru">Nauru, 3</option>',
  ).replace(
    '<option value="2">NIT Agartala , 283, 2</option>',
    '<option value="2">NIT Agartala , 283, 2</option><option value="3">Tiny School, 4</option>',
  );
  const labels = (picker: string) =>
    [...document.querySelectorAll(`[data-oc-loc=${picker}] [role=option]`)].map((node) =>
      node.getAttribute('aria-label'),
    );
  const open = (picker: string) => {
    document.querySelector<HTMLButtonElement>(`[data-oc-loc=${picker}] > button`)?.click();
  };
  const type = (picker: string, text: string) => {
    const search = document.querySelector<HTMLInputElement>(`[data-oc-loc=${picker}] input`);
    if (!search) throw new Error('no search');
    search.value = text;
    search.dispatchEvent(new Event('input'));
  };

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 404 }))),
    );
    vi.stubGlobal('requestIdleCallback', vi.fn());
    document.body.innerHTML = SMALL_PAGE;
  });

  it('lists every country, however few people it has', () => {
    const form = document.querySelector<HTMLFormElement>('#locationSelect');
    if (!form) throw new Error('no form');
    ratingsFilterBar.adapt(form);
    open('oc-loc-country');
    expect(labels('oc-loc-country')).toEqual([
      'Any country',
      'India, 106,220 people',
      'China, 29,504 people',
      'Nauru, 3 people',
    ]);
    ratingsFilterBar.revert?.(form);
  });

  it('keeps small organizations out of the list until asked, and finds them by search', async () => {
    const form = document.querySelector<HTMLFormElement>('#locationSelect');
    if (!form) throw new Error('no form');
    ratingsFilterBar.adapt(form);
    await dataRead();
    open('oc-loc-organization');
    const listed = labels('oc-loc-organization');
    expect(listed.some((label) => label?.startsWith('Tiny School'))).toBe(false);
    expect(listed.at(-1)).toBe('Fewer than 10 people: 1 more organization, 4 people');
    type('oc-loc-organization', 'tiny');
    expect(labels('oc-loc-organization')).toEqual(['Tiny School, 4 people']);
    const list = document.querySelector('[data-oc-loc=oc-loc-organization] [role=listbox]');
    expect(list?.querySelector('.oc-loc-row--heading')?.textContent).toBe('Fewer than 10 people');
    expect(list?.querySelector('.oc-org-tile')).toBeNull();
    ratingsFilterBar.revert?.(form);
  });

  it('opens the section when the chosen organization is a small one', async () => {
    const select = document.querySelector<HTMLSelectElement>('[name=organizationId]');
    if (!select) throw new Error('no select');
    select.value = '3';
    const form = document.querySelector<HTMLFormElement>('#locationSelect');
    if (!form) throw new Error('no form');
    ratingsFilterBar.adapt(form);
    expect(document.querySelector('[data-oc-loc=oc-loc-organization] .oc-loc-value')?.textContent).toBe('Tiny School');
    await dataRead();
    document.querySelector<HTMLButtonElement>('[data-oc-loc=oc-loc-organization] .oc-loc-title')?.click();
    expect(labels('oc-loc-organization')).toContain('Tiny School, 4 people');
    ratingsFilterBar.revert?.(form);
  });
});

describe('ratings helpers', () => {
  it('names the table scope', () => {
    expect(scopeLabel('Rating:\u00a0users\u00a0participated\u00a0in\u00a0recent\u00a06\u00a0months')).toBe(
      'Active in the last 6 months',
    );
  });

  it('lets the only main table of a page fill the column and keeps a short or secondary table at content width', () => {
    document.body.innerHTML = PAGE;
    const frame = document.querySelector('.ratingsDatatable');
    expect(frame && isPageMainTable(frame)).toBe(true);
    frame?.after(Object.assign(document.createElement('div'), { className: 'datatable' }));
    expect(frame && isPageMainTable(frame)).toBe(false);
    document.body.innerHTML = PAGE.replace(rows(30), rows(5));
    const short = document.querySelector('.ratingsDatatable');
    expect(short && isPageMainTable(short)).toBe(false);
  });
});

describe('the page of a chosen organization', () => {
  const CHOSEN = PAGE.replace(
    '<option value="" selected>any organization</option>',
    '<option value="">any organization</option>',
  ).replace(
    '<option value="1">NIT Agartala, 328</option><option value="2">NIT Agartala , 283, 2</option>',
    '<option value="1" selected>NIT Agartala, 328</option><option value="2">NIT AGARTALA, 12</option><option value="3">nit agartala, 4</option><option value="4">Alone, 50</option>',
  );
  const idle: IdleRequestCallback[] = [];
  const drainIdle = async () => {
    await dataRead();
    for (let callback = idle.shift(); callback; callback = idle.shift())
      callback({ didTimeout: false, timeRemaining: () => 50 });
  };
  const adapt = (html: string, chosen?: string): HTMLFormElement => {
    document.body.innerHTML = html;
    const select = document.querySelector<HTMLSelectElement>('[name=organizationId]');
    if (select && chosen !== undefined) select.value = chosen;
    const form = document.querySelector<HTMLFormElement>('#locationSelect');
    if (!form) throw new Error('no form');
    ratingsFilterBar.adapt(form);
    return form;
  };
  const head = () => document.querySelector('[data-oc-ratings-organization-head]');
  const count = () => head()?.querySelector('.oc-place-head__fact:not(:has(img, svg))')?.textContent;
  const withOthers = () => head()?.querySelector('.oc-loc-spellings-label')?.textContent;
  const notice = () => document.querySelector('[data-oc-filter-bar] [data-oc-largest-spelling]');
  const trigger = () => document.querySelector<HTMLButtonElement>('[data-oc-loc=oc-loc-organization] .oc-loc-title');

  beforeEach(() => {
    localStorage.clear();
    idle.length = 0;
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 404 })));
    vi.stubGlobal('requestIdleCallback', (callback: IdleRequestCallback) => idle.push(callback));
  });

  it('has a head from the first paint, which later says how many of its people the page lists', async () => {
    const form = adapt(CHOSEN);
    expect(head()?.nextElementSibling?.matches('[data-oc-filter-bar]')).toBe(true);
    expect(head()?.querySelector('h2')?.textContent).toBe('NIT Agartala');
    expect(count()).toBe('328 people');
    const lines = head()?.querySelector('.oc-place-head__text')?.childElementCount;
    await drainIdle();
    await dataRead();
    // The spelling with 4 people is counted too.
    expect(count()).toBe('328 people');
    expect(withOthers()).toBe('344 with other names');
    expect(head()?.querySelector('.oc-place-head__text')?.childElementCount).toBe(lines);
    expect(notice()).toBeNull();
    expect(
      [...(head()?.querySelectorAll('a.oc-chip') ?? [])].map((chip) => [chip.textContent, chip.getAttribute('href')]),
    ).toEqual([
      ['NIT AGARTALA12', '/ratings/organization/2'],
      ['nit agartala4', '/ratings/organization/3'],
    ]);
    ratingsFilterBar.revert?.(form);
    expect(head()).toBeNull();
  });

  it('says so in a background tab too, which gets no idle time and no frame', async () => {
    const frame = vi.fn();
    vi.stubGlobal('requestAnimationFrame', frame);
    const form = adapt(CHOSEN);
    for (let turn = 0; turn < 20; turn++) await dataRead();
    expect(count()).toBe('328 people');
    expect(withOthers()).toBe('344 with other names');
    expect(head()?.querySelectorAll('.oc-loc-spellings a')).toHaveLength(2);
    ratingsFilterBar.revert?.(form);
  });

  it('asks the select for its value a few times only, since each time it looks through every option', async () => {
    const small = Array.from({ length: 200 }, (_, i) => `<option value="${i + 100}">Small ${i}, 2</option>`).join('');
    document.body.innerHTML = CHOSEN.replace('<option value="4"', `${small}<option value="4"`);
    const select = document.querySelector<HTMLSelectElement>('[name=organizationId]');
    const form = document.querySelector<HTMLFormElement>('#locationSelect');
    if (!select || !form) throw new Error('no form');
    const read = vi.fn(() => '1');
    Object.defineProperty(select, 'value', { get: read });
    ratingsFilterBar.adapt(form);
    for (let turn = 0; turn < 60; turn++) await dataRead();
    expect(count()).toBe('328 people');
    expect(withOthers()).toBe('344 with other names');
    expect(read.mock.calls.length).toBeLessThan(20);
    ratingsFilterBar.revert?.(form);
  });

  it('names no other spellings for an organization that has one', async () => {
    const form = adapt(CHOSEN, '4');
    await drainIdle();
    expect(count()).toBe('50 people');
    expect(head()?.querySelector('.oc-loc-spellings')).toBeNull();
    expect(notice()).toBeNull();
    ratingsFilterBar.revert?.(form);
  });

  it('says on the page of a rare spelling where most people are, on the next visit from the first paint', async () => {
    history.replaceState(null, '', '/ratings/organization/3');
    const form = adapt(CHOSEN, '3');
    expect(notice()).toBeNull();
    await drainIdle();
    await dataRead();
    expect(notice()?.textContent).toBe(
      'Most people of this organization are listed as NIT Agartala (328 people)Open that list',
    );
    expect(notice()?.querySelector('a')?.getAttribute('href')).toBe('/ratings/organization/1');
    ratingsFilterBar.revert?.(form);
    ratingsFilterBar.revert?.(adapt(CHOSEN, '3'));
    const again = adapt(CHOSEN, '3');
    expect(notice()).not.toBeNull();
    ratingsFilterBar.revert?.(again);
    history.replaceState(null, '', '/');
  });

  it('shows no name for an answer that names no organization, and leaves it out of the list', async () => {
    vi.spyOn(institutionData, 'loadInstitutions').mockResolvedValue({
      version: 1,
      generatedAt: '',
      institutions: [],
      groups: [],
      notOrganizations: ['alone', 'nobody'],
    });
    const form = adapt(CHOSEN.replace('>Alone, 50<', '>Alone, 50</option><option value="5">Nobody , 4<'), '4');
    await drainIdle();
    expect(head()?.querySelector('h2')?.textContent).toBe('Not an organization');
    trigger()?.click();
    const search = document.querySelector<HTMLInputElement>('[data-oc-loc=oc-loc-organization] [role=combobox]');
    const shown = () => document.querySelector('[data-oc-loc=oc-loc-organization] [role=listbox]')?.textContent;
    expect(shown()).not.toMatch(/alone|nobody/iu);
    for (const text of ['alone', 'nobody']) {
      if (search) search.value = text;
      search?.dispatchEvent(new Event('input'));
      expect(shown()).not.toMatch(/alone|nobody/iu);
    }
    ratingsFilterBar.revert?.(form);
    vi.restoreAllMocks();
  });

  it('puts the small organization with the very name of the search before longer ones with more people', async () => {
    const form = adapt(
      PAGE.replace(
        '<option value="1">',
        '<option value="8">ZQT Lyceum, 5</option><option value="9">ZQT, 2</option><option value="1">',
      ),
    );
    await dataRead();
    document.querySelector<HTMLButtonElement>('[data-oc-loc=oc-loc-organization] > button')?.click();
    const search = document.querySelector<HTMLInputElement>('[data-oc-loc=oc-loc-organization] [role=combobox]');
    if (search) search.value = 'zqt';
    search?.dispatchEvent(new Event('input'));
    const labels = [...document.querySelectorAll('[data-oc-loc=oc-loc-organization] [role=option]')].map((node) =>
      node.getAttribute('aria-label'),
    );
    expect(labels).toEqual(['ZQT, 2 people', 'ZQT Lyceum, 5 people']);
    ratingsFilterBar.revert?.(form);
  });

  it('opens the list of organizations from the title, and has no filter left in the row of the search', () => {
    const form = adapt(CHOSEN);
    const row = document.querySelector('[data-oc-filter-bar]');
    expect(row?.querySelector('.oc-filter-bar__trigger, .oc-loc-remove, .oc-filter-bar__reset')).toBeNull();
    expect(row?.querySelector('.oc-list-search')).not.toBeNull();
    trigger()?.click();
    expect(trigger()?.getAttribute('aria-expanded')).toBe('true');
    expect(head()?.querySelector('[role=listbox]')).not.toBeNull();
    ratingsFilterBar.revert?.(form);
  });

  it('draws a country page from the one country it names, with the list of an earlier page', () => {
    const country = PAGE.replace(
      /<option value="" selected>any country.*?<\/select>/u,
      () => '<option value="">any country</option><option value="India" selected>India, 106220</option></select>',
    );
    history.replaceState(null, '', '/ratings/country/India');
    const names = () => {
      document.querySelector<HTMLButtonElement>('[data-oc-loc=oc-loc-country] .oc-loc-title')?.click();
      return [...document.querySelectorAll('[data-oc-loc=oc-loc-country] [role=option]')].map((node) =>
        node.getAttribute('aria-label'),
      );
    };
    const facts = () => document.querySelector('[data-oc-ratings-country-head] .oc-place-head__facts')?.textContent;
    const first = adapt(country);
    expect(names()).toEqual(['Any country', 'India, 106,220 people']);
    expect(facts()).toBe('106,220 people');
    expect(document.querySelector<HTMLElement>('.oc-place-picture')?.title).toBe('Ghats of Varanasi');
    // An `img` would load on a phone and with the switch off too.
    expect(document.querySelector('.oc-place-picture img')).toBeNull();
    // Codeforces lists no city on this page, so there is no City control with nothing in it.
    expect(document.querySelector('[data-oc-loc=oc-loc-city]')).toBeNull();
    // The people follow the head: the map is in the sidebar.
    expect(document.querySelector('[data-oc-place-map]')).toBeNull();
    ratingsFilterBar.revert?.(first);
    ratingsFilterBar.revert?.(adapt(PAGE));
    const second = adapt(country);
    expect(names()).toEqual(['Any country', 'India, 106,220 people', 'China, 29,504 people']);
    expect(facts()).toBe('106,220 people1st of 2 countries');
    ratingsFilterBar.revert?.(second);
    history.replaceState(null, '', '/');
  });

  it('shows the same final counts on the first open, before and after idle work, and on the second', async () => {
    const family = (id: string, keys: string[]) => ({ id, name: id, shortName: id, keys, aliases: [], city: null });
    vi.spyOn(institutionData, 'loadInstitutions').mockResolvedValue({
      version: 1,
      generatedAt: '',
      institutions: [family('NIT Agartala', ['nit agartala']), family('NIT Goa', ['nit goa'])],
      groups: [
        {
          id: 'nit',
          name: 'NITs',
          shortName: 'NIT',
          kind: 'family',
          country: null,
          members: ['NIT Agartala', 'NIT Goa'],
        },
      ],
      notOrganizations: [],
    } as never);
    vi.spyOn(institutionData, 'loadLoneSpellings').mockResolvedValue(new Set([4, 6]));
    const form = adapt(
      CHOSEN.replace(
        '>Alone, 50<',
        '>Alone, 50</option><option value="5">NIT Goa, 9</option><option value="6">Quiet, 2</option><option value="7">nit goa, 3</option><option value="8">NIT GOA, 1<',
      ),
    );
    const labels = () =>
      [...document.querySelectorAll('[data-oc-loc=oc-loc-organization] [role=option]')].map((node) =>
        node.getAttribute('aria-label'),
      );
    await dataRead();
    trigger()?.click();
    const first = labels();
    expect(first).toEqual([
      'Any organization',
      'NITs, 2 campuses, choose one, 357 people',
      'NIT Agartala, 344 people, 3 spellings',
      'Alone, 50 people',
      'NIT Goa, 13 people, 3 spellings',
      'Fewer than 10 people: 1 more organization, 2 people',
    ]);
    await drainIdle();
    expect(labels()).toEqual(first);
    trigger()?.click();
    trigger()?.click();
    expect(labels()).toEqual(first);

    const search = document.querySelector<HTMLInputElement>('[data-oc-loc=oc-loc-organization] [role=combobox]');
    if (!search) throw new Error('no search');
    search.value = 'nit';
    search.dispatchEvent(new Event('input'));
    const members = ['NIT Agartala, 344 people, 3 spellings', 'NIT Goa, 13 people, 3 spellings'];
    expect(labels()).toEqual(['NITs, 2 campuses, choose one, 357 people', ...members]);
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    // Open, the family lists its members, and the section below does not repeat them.
    expect(labels()).toEqual(['NITs, 2 campuses, choose one, 357 people', ...members]);
    expect(document.querySelector('[data-oc-loc=oc-loc-organization] .oc-loc-row--heading')).toBeNull();
    ratingsFilterBar.revert?.(form);
    vi.restoreAllMocks();
  });

  it('lists groups in sections, a company from 5 people and a school from 10', async () => {
    const one = (id: string) => ({
      id,
      name: id,
      shortName: null,
      keys: [id.toLowerCase()],
      aliases: [],
      city: 'Paris',
    });
    const group = (id: string, kind: string, members: string[]) => ({
      id,
      name: id,
      shortName: id,
      kind,
      country: null,
      members,
    });
    const names = ['Alpha', 'Beta', 'Firm A', 'Firm B', 'Firm C', 'Lyceum A', 'Lyceum B', 'Lyceum C'];
    vi.spyOn(institutionData, 'loadInstitutions').mockResolvedValue({
      version: 1,
      generatedAt: '',
      institutions: names.map(one),
      groups: [
        ...['League 1', 'League 2', 'League 3', 'League 4'].map((id) => group(id, 'league', ['Alpha', 'Beta'])),
        group('Firms', 'companies', ['Firm A', 'Firm B', 'Firm C']),
        { ...group('Networks', 'schools', ['Lyceum A', 'Lyceum B', 'Lyceum C']), unit: 'networks' },
      ],
      notOrganizations: [],
    } as never);
    vi.spyOn(institutionData, 'loadLoneSpellings').mockResolvedValue(new Set());
    // The list draws only the rows in view, and happy-dom gives it no height.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(2000);
    const people = [70, 60, 50, 7, 3, 40, 30, 7];
    const listed = names.map((name, at) => `<option value="${10 + at}">${name}, ${people[at] ?? 0}</option>`).join('');
    const form = adapt(PAGE.replace('NIT Agartala , 283, 2</option>', () => `NIT Agartala , 283, 2</option>${listed}`));
    await dataRead();
    const control = document.querySelector('[data-oc-loc=oc-loc-organization]');
    control?.querySelector<HTMLElement>(':scope > button')?.click();
    await dataRead();
    const rows = () => [...(control?.querySelectorAll('.oc-loc-row') ?? [])];
    const labels = () => rows().map((node) => node.getAttribute('aria-label') ?? node.textContent);
    const press = (name: string) =>
      [...(control?.querySelectorAll<HTMLElement>('.oc-loc-filters > button') ?? [])]
        .find((button) => button.textContent === name)
        ?.click();
    const league = (at: number) => `League ${at}, 2 universities, choose one, 130 people`;
    expect(labels().slice(0, 8)).toEqual([
      'Any organization',
      'Universities, show all 4',
      league(1),
      league(2),
      league(3),
      'Companies',
      'Firms, 2 companies, choose one, 57 people',
      'Schools and olympiads',
    ]);
    // The school with 7 people is no member, and the company with 7 is not among the small ones.
    expect(labels()).toContain('Networks, 2 networks, choose one, 70 people');
    expect(labels().at(-1)).toBe('Fewer than 10 people: 2 more organizations, 10 people');

    control?.querySelector<HTMLElement>('.oc-loc-show-all')?.click();
    expect(labels().slice(1, 6)).toEqual(['Universities, show fewer', league(1), league(2), league(3), league(4)]);

    press('Schools');
    expect(labels()).toEqual([
      'Any organization',
      'Schools and olympiads',
      'Networks, 2 networks, choose one, 70 people',
    ]);
    rows()[2]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(labels().slice(3)).toEqual(['Lyceum A, 40 people', 'Lyceum B, 30 people']);
    expect(rows()[3]?.querySelector('.oc-loc-place')).toBeNull();

    const search = control?.querySelector<HTMLInputElement>('[role=combobox]');
    if (!search) throw new Error('no search');
    search.value = 'firm b';
    search.dispatchEvent(new Event('input'));
    expect(labels()).toEqual(['Firm B, 7 people']);
    expect(control?.querySelector('.oc-loc-filters > [aria-pressed=true]')?.textContent).toBe('All');
    ratingsFilterBar.revert?.(form);
    vi.restoreAllMocks();
  });

  it('counts a name the packaged ids do not know, and shows no count before they are read', async () => {
    const form = adapt(CHOSEN);
    trigger()?.click();
    const list = () => document.querySelector('[data-oc-loc=oc-loc-organization] [role=listbox]');
    expect(list()?.textContent).toBe('Counting people');
    // Seen, with the height of the full list, and not "No organization matches".
    expect(list()?.hasAttribute('hidden')).toBe(false);
    expect(list()?.hasAttribute('data-oc-waiting')).toBe(true);
    expect(document.querySelector('[data-oc-loc=oc-loc-organization] .oc-loc-empty')?.hasAttribute('hidden')).toBe(
      true,
    );
    await dataRead();
    expect(list()?.hasAttribute('data-oc-waiting')).toBe(false);
    expect(list()?.querySelector('[aria-label^="NIT Agartala, 344 people"]')).not.toBeNull();
    ratingsFilterBar.revert?.(form);
  });

  it("offers the signed-in user's own organization as the second row, from cached account details", async () => {
    vi.spyOn(session, 'currentHandle').mockReturnValue('lab_user');
    vi.spyOn(queries, 'peekUserInfo').mockResolvedValue({
      value: { handle: 'lab_user', organization: 'nit agartala' },
      loadedAt: 0,
    } as never);
    const form = adapt(PAGE);
    await drainIdle();
    await dataRead();
    document.querySelector<HTMLButtonElement>('[data-oc-loc=oc-loc-organization] > button')?.click();
    const labels = [...document.querySelectorAll('[data-oc-loc=oc-loc-organization] [role=option]')].map((node) =>
      node.getAttribute('aria-label'),
    );
    expect(labels[1]).toBe('NIT Agartala, 330 people, 2 spellings, Your organization');
    ratingsFilterBar.revert?.(form);
    vi.restoreAllMocks();
  });
});

describe('ratingsFriendsBar', () => {
  it('gives the friends table a bar for its search, and takes it away for Classic', () => {
    document.body.innerHTML =
      '<div id="pageContent"><div class="datatable ratingsDatatable"><table></table></div></div>';
    const frame = document.querySelector<HTMLElement>('.ratingsDatatable');
    if (!frame) throw new Error('no table');
    ratingsFriendsBar.adapt(frame);
    expect(frame.previousElementSibling?.querySelector('[data-oc-filter-bar-tools]')).not.toBeNull();
    ratingsFriendsBar.revert?.(frame);
    expect(document.querySelector('[data-oc-filter-bar]')).toBeNull();
  });
});
