import type { Institution, InstitutionDataset } from '../ratings/institution-data';
import { mergeOrganizations } from '../ratings/organizations';
import { organizationOfProfile, parseOrganizationPage } from './organization-page';
import { RATINGS_PAGE } from './ratings-page.fixture';

describe('parseOrganizationPage', () => {
  it('reads all 200 rows of a ratings page with their handle and rating', () => {
    const page = parseOrganizationPage(RATINGS_PAGE);
    expect(page.members).toHaveLength(200);
    // The first letter of a legendary handle is an element of its own.
    expect(page.members[0]).toEqual({ handle: 'Made.Up001', rating: 3720 });
    expect(page.members.at(-1)).toEqual({ handle: 'invented_200', rating: 2520 });
    expect(page.members.every((member) => member.rating > 0)).toBe(true);
    expect(page.pageCount).toBe(666);
  });

  it('reads every spelling of an organization from the dropdown with its people count', () => {
    const { organizations } = parseOrganizationPage(RATINGS_PAGE);
    expect(organizations).toContainEqual({
      value: '107',
      name: 'Quillmere Institute Of Technology (QIT), Quillmere',
      count: 540,
    });
    expect(organizations.filter((option) => /^quillmere instit/i.test(option.name))).toHaveLength(17);
  });

  it('finds all 17 spellings of one organization with the grouping the Ratings page uses', () => {
    const institute = {
      id: 'x-quillmere',
      name: 'Quillmere Institute of Technology',
      shortName: 'QIT',
      city: 'Quillmere',
      aliases: [],
      keys: [
        'quillmere institute technology',
        'quillmere institute technology quillmere',
        'quillmere institute technology qit quillmere',
      ],
    } as unknown as Institution;
    const dataset: InstitutionDataset = { version: 1, generatedAt: '', institutions: [institute], groups: [] };
    const group = mergeOrganizations(parseOrganizationPage(RATINGS_PAGE).organizations, dataset).find((entry) =>
      entry.variants.some((variant) => variant.value === '107'),
    );
    expect(group?.variants).toHaveLength(17);
    expect(group?.count).toBe(680);
  });

  it('decodes entities in organization names and reads one page when there is no pagination', () => {
    const page = parseOrganizationPage(
      '<select name="organizationId"><option value="7">\n  Ecole d&#39;Arts &amp; M&#xe9;tiers, 12\n</option></select>',
    );
    expect(page.organizations).toEqual([{ value: '7', name: "Ecole d'Arts & Métiers", count: 12 }]);
    expect(page.pageCount).toBe(1);
    expect(page.members).toEqual([]);
  });
});

describe('organizationOfProfile', () => {
  it('reads the organization id from the profile link', () => {
    expect(organizationOfProfile('<div>From <a href="/ratings/organization/107">QIT Quillmere</a></div>')).toBe('107');
    expect(organizationOfProfile('<div>Quillmere, Exampland</div>')).toBeNull();
  });
});
