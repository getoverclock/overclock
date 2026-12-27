import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { InstitutionDataset } from '@/platforms/codeforces/ratings/institution-data';
import type { LocationOption } from '@/platforms/codeforces/ratings/location-options';

const option = (name: string): LocationOption => ({ value: '7', name, count: 5 });

const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** The modules read the files once per page, so every test has its own. */
async function headOf(name: string, { isRead = true } = {}): Promise<HTMLElement> {
  vi.resetModules();
  const { loadOrganizationFacts } = await import('@/platforms/codeforces/ratings/organization-cards');
  const { organizationTop } = await import('./organization-head');
  if (isRead) await loadOrganizationFacts();
  const { element } = organizationTop(option(name), document.createElement('h2'), new AbortController().signal);
  document.body.replaceChildren(element);
  return element;
}
const facts = (head: HTMLElement): string[] =>
  [...head.querySelectorAll('.oc-place-head__fact')].map((fact) => fact.textContent.trim());
const isHeld = (): boolean => document.documentElement.hasAttribute('data-oc-organization-card-wait');
const rows = (head: HTMLElement): (string | null)[] => [...head.querySelectorAll('dt')].map((row) => row.textContent);

describe('the card of an organization', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-oc-organization-card-off');
    document.documentElement.removeAttribute('data-oc-organization-card-wait');
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve(new Response(readFileSync(`public${new URL(url, 'http://x').pathname}`, 'utf8'))),
    );
  });

  it('has the line, the World Finals, the founders and the things in the first frame', async () => {
    const itmo = await headOf('ITMO University');
    expect(facts(itmo)).toEqual(['University', 'Since 1900', 'St Petersburg, Russia', '5 people']);
    expect(itmo.querySelector('.oc-org-card__line')?.textContent).toBe(
      'The ICPC world title came here seven times, more than to any other university.',
    );
    expect(rows(itmo)[0]).toBe('ICPC World Finals');
    expect(rows(await headOf('Google'))).toEqual(['Founded by', 'Made here']);
  });

  it('has no empty part when little is known', async () => {
    const half = await headOf('Telkom University');
    expect(facts(half)).toEqual(['University', 'Since 2013', 'Bandung, Indonesia', '5 people']);
    expect(half.querySelector('.oc-org-card__body')).toBeNull();
    const onlyName = await headOf('Riverside Coding Club');
    expect(facts(onlyName)).toEqual(['5 people']);
    expect(onlyName.querySelector('.oc-org-card__body, .oc-place-picture, .oc-org-card__group')).toBeNull();
  });

  it('shows the type and the place of a school, and no number, picture or person', async () => {
    const school = await headOf('Nanjing Foreign Language School');
    expect(facts(school)).toEqual(['School', 'Nanjing, China']);
    expect(school.querySelector('.oc-place-picture, .oc-org-card__group, dl')).toBeNull();
  });

  it('is held with the list under it until its files are read, and then has its photo and its body', async () => {
    const files = Promise.withResolvers<undefined>();
    const read = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string) => files.promise.then(() => read(url)));
    const late = await headOf('ITMO University', { isRead: false });
    await new Promise(requestAnimationFrame);
    await settled();
    expect(isHeld()).toBe(true);
    files.resolve(undefined);
    await vi.waitFor(() => {
      expect(isHeld()).toBe(false);
    });
    expect(facts(late)).toContain('Since 1900');
    expect(late.querySelector('.oc-place-picture')).not.toBeNull();
    expect(late.querySelector('.oc-org-card__body')).not.toBeNull();
  });

  it('shows after 1.5 seconds without its files, and never grows after that', async () => {
    const files = Promise.withResolvers<undefined>();
    const read = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string) => files.promise.then(() => read(url)));
    vi.useFakeTimers();
    const late = await headOf('ITMO University', { isRead: false });
    vi.advanceTimersByTime(1500);
    vi.useRealTimers();
    expect(isHeld()).toBe(false);
    files.resolve(undefined);
    await vi.waitFor(() => {
      expect(facts(late)).toContain('Since 1900');
    });
    expect(late.querySelector('.oc-org-card__body, .oc-place-picture')).toBeNull();
  });
});

describe('the photo of the card', () => {
  const { institutions } = JSON.parse(
    readFileSync('public/institutions/institutions.json', 'utf8'),
  ) as InstitutionDataset;

  it('shows the own city of the organization, never the country', async () => {
    const { organizationPicture } = await import('./organization-head');
    const pictures = institutions.map((institution) => [institution, organizationPicture(institution)] as const);
    expect(pictures.filter(([, picture]) => picture).length).toBeGreaterThan(100);
    for (const [{ name, country }, picture] of pictures)
      if (picture) expect(picture.key, name).toMatch(new RegExp(`^${country?.toLowerCase() ?? ''}-`, 'u'));
    expect(pictures.find(([{ name }]) => name === 'Google')?.[1]).toBeNull();
  });
});

describe('worldFinals', () => {
  it('leaves out what is zero', async () => {
    const { worldFinals } = await import('./organization-head');
    expect(worldFinals({ champion: [1978, 2021], medals: [3, 0, 1] })).toEqual([
      ['Champion 1978 and 2021', '3 gold, 1 bronze since 2018'],
    ]);
    expect(worldFinals({ champion: [1999], medals: [0, 0, 0] })).toEqual([['Champion 1999']]);
    expect(worldFinals({ champion: [], medals: [0, 2, 0] })).toEqual([['2 silver since 2018']]);
    expect(worldFinals({ champion: [], medals: [0, 0, 0] })).toEqual([]);
  });
});
