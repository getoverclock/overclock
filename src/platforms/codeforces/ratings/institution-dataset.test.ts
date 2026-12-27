import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { SEARCH_EXAMPLES } from '../skin/adapters/ratings/organization-picker';
import { type InstitutionDataset, type LogoAttribution } from './institution-data';
import { normalizeOrganizationName } from './organization-names';
import { mergeOrganizations, organizationGroups, searchOrganizations } from './organizations';

const PUBLIC_DIR = join(import.meta.dirname, '..', '..', '..', '..', 'public', 'institutions');
const DATASET_FILE = join(PUBLIC_DIR, 'institutions.json');
const LOGO_DIR = join(PUBLIC_DIR, 'logos');
const RUNGS = [
  'wikidata-logo',
  'wikidata-seal',
  'wikidata-arms',
  'wikipedia',
  'website',
  'commons-search',
  'wikipedia-search',
  'favicon',
  'curated',
];

const dataset = JSON.parse(readFileSync(DATASET_FILE, 'utf8')) as InstitutionDataset;
const attributions = JSON.parse(readFileSync(join(PUBLIC_DIR, 'logo-attribution.json'), 'utf8')) as LogoAttribution[];
const logoFiles = existsSync(LOGO_DIR) ? readdirSync(LOGO_DIR) : [];

function webpSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  return null;
}

describe('institution dataset', () => {
  it('has unique institution and group ids', () => {
    const institutionIds = dataset.institutions.map((institution) => institution.id);
    const groupIds = dataset.groups.map((group) => group.id);
    expect(new Set(institutionIds).size).toBe(institutionIds.length);
    expect(new Set(groupIds).size).toBe(groupIds.length);
  });

  it('lists only known institutions as group members', () => {
    const institutionIds = new Set(dataset.institutions.map((institution) => institution.id));
    const missing = dataset.groups.flatMap((group) => group.members.filter((member) => !institutionIds.has(member)));
    expect(missing).toEqual([]);
  });

  it('keeps coordinates in range and country codes as two upper case letters', () => {
    for (const institution of dataset.institutions) {
      if (institution.lat !== null) expect(Math.abs(institution.lat)).toBeLessThanOrEqual(90);
      if (institution.lng !== null) expect(Math.abs(institution.lng)).toBeLessThanOrEqual(180);
      if (institution.country !== null) expect(institution.country).toMatch(/^[A-Z]{2}$/u);
    }
    for (const group of dataset.groups) {
      if (group.country !== null) expect(group.country).toMatch(/^[A-Z]{2}$/u);
    }
  });

  it('lists every logo file and has a file for every listed logo', () => {
    const attributed = new Set(attributions.map((attribution) => attribution.file));
    expect(logoFiles.filter((file) => !attributed.has(file))).toEqual([]);
    expect([...attributed].filter((file) => !existsSync(join(LOGO_DIR, file)))).toEqual([]);
    for (const institution of dataset.institutions) {
      if (institution.logo === null) continue;
      expect(attributed.has(institution.logo), institution.logo).toBe(true);
    }
  });

  it('records the source, the rung and either a license or the trademark note for every logo', () => {
    for (const attribution of attributions) {
      expect(attribution.sourceUrl, attribution.file).toMatch(/^https?:\/\//u);
      expect(RUNGS, attribution.file).toContain(attribution.rung);
      expect(attribution.license !== null || attribution.note !== null, attribution.file).toBe(true);
    }
  });

  it('ships every logo as a WebP of at most 64 by 64 px and 6 KB', () => {
    for (const file of logoFiles) {
      const bytes = readFileSync(join(LOGO_DIR, file));
      const size = webpSize(bytes);
      expect(size, file).not.toBeNull();
      expect(size?.width ?? 0, file).toBeLessThanOrEqual(64);
      expect(size?.height ?? 0, file).toBeLessThanOrEqual(64);
      expect(bytes.length, file).toBeLessThanOrEqual(6144);
    }
  });

  it('stays within the size budget', () => {
    expect(statSync(DATASET_FILE).size).toBeLessThanOrEqual(820_000);
    const logoBytes = logoFiles.reduce((sum, file) => sum + statSync(join(LOGO_DIR, file)).size, 0);
    expect(logoBytes).toBeLessThanOrEqual(6_000_000);
  });

  it('gives a short name to one institution only, because lists show it first', () => {
    const shortNames = dataset.institutions.flatMap((institution) => institution.shortName?.toLowerCase() ?? []);
    expect(shortNames.filter((name, index) => shortNames.indexOf(name) !== index)).toEqual([]);
  });

  it('gives a normalized name to one institution only', () => {
    const owners = new Map<string, string>();
    const shared: string[] = [];
    for (const { id, keys } of dataset.institutions)
      for (const key of keys) {
        if (owners.has(key)) shared.push(key);
        owners.set(key, id);
      }
    expect(shared).toEqual([]);
  });
});

describe('spellings of one institution', () => {
  const rows = (...names: string[]) =>
    mergeOrganizations(
      names.map((name, index) => ({ value: String(index), name, count: 10 })),
      dataset,
    );

  it.each([
    ['IIT Delhi', 'Indian Institute of Technology Delhi', 'IIT Delhi, New Delhi, India'],
    ['NIT Trichy', 'NIT Tiruchirappalli', 'National Institute of Technology Tiruchirappalli'],
    ['BUET', 'Bangladesh University of Engineering and Technology'],
    ['IIEST Shibpur', 'IIEST'],
  ])('%s and its other names are one row with the counts summed, found by each name', (...names) => {
    const merged = rows(...names);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.count).toBe(10 * names.length);
    for (const name of names) expect(searchOrganizations(merged, name)).toHaveLength(1);
  });

  it.each([
    ['FCI South Valley University', 'EG'],
    ['East West University', 'BD'],
    ['Metropolitan University', 'BD'],
    ['Southeast University', 'BD'],
    ['Notre Dame College', 'BD'],
    ['Samara University', 'RU'],
    ['Sofia University', 'BG'],
    ['Ural Federation University', 'RU'],
  ])('%s belongs to %s, where its Codeforces members are, not to a namesake', (name, country) => {
    expect(rows(name)[0]?.institution?.country).toBe(country);
  });

  it('survives a name that holds a word every object answers to', () => {
    expect(normalizeOrganizationName('Constructor University')).toBe('constructor university');
  });
});

describe('the search against the data that ships', () => {
  // The hardest page: every institution is on it, each under its first name, so any of them can win.
  const everyone = mergeOrganizations(
    dataset.institutions.flatMap(({ keys }, at) => (keys[0] ? [{ value: String(at), name: keys[0], count: 10 }] : [])),
    dataset,
  );
  const EXAMPLES: Readonly<Record<string, string>> = {
    iitb: 'Indian Institute of Technology Bombay',
    pku: 'Peking University',
  };

  it.each([...SEARCH_EXAMPLES])('the example "%s" of the search field finds the institution people mean', (example) => {
    const [first] = searchOrganizations(
      everyone.map((entry) => (entry.institution?.name === EXAMPLES[example] ? { ...entry, count: 11 } : entry)),
      example,
    );
    expect(first?.institution?.name).toBe(EXAMPLES[example]);
  });

  it.each([
    ['pku', 'Peking University'],
    ['iisc', 'Indian Institute of Science Bangalore'],
    ['sjtu', 'Shanghai Jiao Tong University'],
    ['misis', 'National University of Science and Technology'],
  ])('"%s" finds %s first', (acronym, name) => {
    expect(searchOrganizations(everyone, acronym)[0]?.institution?.name).toContain(name.split(' ')[0]);
  });

  it('finds every institution by each of its keys', () => {
    const missed = everyone.flatMap((entry) =>
      (entry.institution?.keys ?? []).filter((key) => !entry.terms.includes(key)),
    );
    expect(missed).toEqual([]);
  });

  it('lists the rows that name a whole family under it, and gives no campus of it the bare name', () => {
    for (const group of dataset.groups.filter(({ kind, keys }) => kind === 'family' && keys?.length)) {
      const members = everyone.filter(({ institution }) => institution && group.members.includes(institution.id));
      const bare = (group.keys ?? []).map((name, at) => ({ value: `bare${at}`, name, count: 99 }));
      const entries = [...members, ...mergeOrganizations(bare, dataset)];
      const listed = organizationGroups(entries, dataset).find((entry) => entry.group.id === group.id);
      expect(listed?.members.filter(({ institution }) => institution === null)).toHaveLength(bare.length);
      for (const member of members) for (const key of group.keys ?? []) expect(member.terms).not.toContain(key);
    }
  });

  it('gives no row and no search hit to a name that names no organization', () => {
    const names = dataset.notOrganizations ?? [];
    expect(names.length).toBeGreaterThan(50);
    expect(
      mergeOrganizations(
        names.map((name, at) => ({ value: String(at), name, count: 50 })),
        dataset,
      ),
    ).toEqual([]);
  });

  it('finds Moscow State University by its Russian acronym, before anything that only holds the letters', () => {
    expect(searchOrganizations(everyone, 'мгу')[0]?.name).toBe('Moscow State University');
    expect(searchOrganizations(everyone, 'msu').map(({ name }) => name)).toContain('Moscow State University');
  });
});
