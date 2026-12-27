import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { LeaderboardPerson } from '@/platforms/codeforces/api/queries';
import type { Institution, InstitutionDataset } from '@/platforms/codeforces/ratings/institution-data';
import { filterList } from '@/platforms/codeforces/skin/adapters/ratings/page-search';
import { ratingsNameColumn } from '@/platforms/codeforces/skin/adapters/ratings/ratings-name-column';

import { fillOrganizationCells, linkOrganizations } from './organization-cells';
import { ROW_TITLES } from './row-titles';

const institution = (id: string, name: string, more: Partial<Institution> = {}): Institution => ({
  id,
  name,
  shortName: null,
  family: null,
  country: null,
  city: null,
  displayCity: null,
  lat: null,
  lng: null,
  domain: null,
  logo: null,
  keys: [],
  aliases: [],
  ...more,
});
const packaged = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../../../public/institutions/institutions.json'), 'utf8'),
) as InstitutionDataset;
const HILL = institution('hill', 'Hill Institute of Learning', {
  shortName: 'Hill',
  keys: ['hill'],
  aliases: ['shared name', 'hi'],
});
const DATA: InstitutionDataset = {
  version: 1,
  generatedAt: '',
  institutions: [
    HILL,
    institution('lake', 'Lake University', { aliases: ['shared name'] }),
    institution('marked', 'Quiet House', { school: true, keys: ['quiet house'] }),
  ],
  groups: [],
  notOrganizations: ['none'],
};

function list(organizations: readonly (string | undefined)[]): {
  frame: HTMLElement;
  people: Map<string, LeaderboardPerson>;
} {
  const handles = organizations.map((_, at) => `person${String(at)}`);
  document.body.innerHTML = `<div id="pageContent"><div class="datatable ratingsDatatable"><table>
    <tr><th></th><th>Who</th><th>#</th><th>=</th></tr>
    ${handles.map((handle, at) => `<tr><td>${String(at + 1)}</td><td><a href="/profile/${handle}" class="rated-user user-red">${handle}</a></td><td>10</td><td>2500</td></tr>`).join('')}
  </table></div></div>`;
  const frame = document.querySelector<HTMLElement>('.ratingsDatatable');
  if (!frame) throw new Error('no frame');
  ratingsNameColumn.adapt(frame);
  const people = new Map(
    handles.map((handle, at) => {
      const organization = organizations[at];
      return [handle, { name: '', joinYear: null, ...(organization === undefined ? {} : { organization }) }];
    }),
  );
  return { frame, people };
}

const cells = (frame: HTMLElement): HTMLElement[] => [
  ...frame.querySelectorAll<HTMLElement>('td[data-oc-col="organization"]'),
];

describe('the Organization column', () => {
  it('shows our short name for a known spelling or a full official name, else the name as written', () => {
    const { frame, people } = list(['HILL', 'Hill Institute of Learning', 'Shared Name', 'HI', 'Small  Works , Ltd']);
    fillOrganizationCells(frame, people, DATA);
    expect(cells(frame).map((cell) => cell.textContent)).toEqual([
      'Hill',
      'Hill',
      'Shared Name',
      'HI',
      'Small Works, Ltd',
    ]);
    expect(cells(frame)[0]?.title).toBe('Hill Institute of Learning');
  });

  it('leaves the cell of a school, of "none" and of no answer empty, with no tip that names it', () => {
    const { frame, people } = list(['Quiet House', 'Marlow High School', 'none', undefined, ' ']);
    expect(fillOrganizationCells(frame, people, DATA)).toEqual([]);
    for (const cell of cells(frame)) expect([cell.innerHTML, cell.title]).toEqual(['', '']);
  });

  it('links the spelling with the most people, else the very name, else nothing', () => {
    const { frame, people } = list(['hill', 'Small Works', 'Nowhere Listed']);
    const shown = fillOrganizationCells(frame, people, DATA);
    const largest = { value: '7', name: 'Hill Institute', count: 90 };
    const entry = {
      id: 'hill',
      name: 'Hill',
      fullName: HILL.name,
      institution: HILL,
      count: 91,
      variants: [largest],
      terms: [],
      names: [],
      cities: [],
    };
    linkOrganizations(
      shown,
      [entry],
      [
        { value: '3', name: 'hill', count: 1 },
        { value: '5', name: 'Small Works', count: 2 },
      ],
    );
    expect(cells(frame).map((cell) => cell.querySelector('a')?.getAttribute('href') ?? null)).toEqual([
      '/ratings/organization/7',
      '/ratings/organization/5',
      null,
    ]);
    expect(cells(frame).map((cell) => cell.textContent)).toEqual(['Hill', 'Small Works', 'Nowhere Listed']);
  });

  it('is found by the search of the page, by its short and its full name', () => {
    const { frame, people } = list(['hill', 'Small Works']);
    fillOrganizationCells(frame, people, DATA);
    expect(filterList(frame, 'institute of learning')).toBe(1);
    expect(filterList(frame, 'small')).toBe(1);
  });

  it('has row titles only for institutions of the data that have no short name yet', () => {
    const shortNames = new Map(packaged.institutions.map(({ id, shortName }) => [id, shortName]));
    expect(Object.keys(ROW_TITLES).filter((id) => shortNames.get(id) !== null)).toEqual([]);
  });

  it('is not there on the page of an organization', () => {
    history.replaceState(null, '', '/ratings/organization/77');
    try {
      const { frame, people } = list(['hill']);
      expect(cells(frame)).toEqual([]);
      expect(frame.querySelectorAll('td[data-oc-col="peak"]')).toHaveLength(1);
      expect(fillOrganizationCells(frame, people, DATA)).toEqual([]);
    } finally {
      history.replaceState(null, '', '/');
    }
  });
});
