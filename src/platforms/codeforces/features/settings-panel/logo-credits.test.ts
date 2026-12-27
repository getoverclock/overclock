import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { InstitutionDataset, LogoAttribution } from '@/platforms/codeforces/ratings/institution-data';

import { creditsSection, faceCreditList, type HomeMarkFace, logoCreditList } from './logo-credits';

const PUBLIC = join(import.meta.dirname, '..', '..', '..', '..', '..', 'public', 'institutions');
const read = (file: string): unknown => JSON.parse(readFileSync(join(PUBLIC, file), 'utf8'));

describe('logo credits', () => {
  it('names the organization, the licence and the source of every logo that ships', () => {
    const credits = read('logo-attribution.json') as LogoAttribution[];
    const list = logoCreditList(credits, read('institutions.json') as InstitutionDataset);
    const rows = [...list.querySelectorAll('.oc-credits__row')];
    expect(rows).toHaveLength(credits.length);
    for (const row of rows) {
      expect(row.querySelector('.oc-credits__name')?.textContent).not.toBe('');
      expect(row.querySelector('.oc-credits__licence')?.textContent).not.toBe('');
      expect(row.lastElementChild?.getAttribute('href')).toMatch(/^https?:/);
    }
    const shareAlike = credits.find((credit) => credit.licenseUrl !== null);
    expect(list.querySelector(`a[href="${shareAlike?.licenseUrl ?? ''}"]`)?.textContent).toBe(shareAlike?.license);
  });

  it('names the 9 typefaces of the home marks with their notice and licence, and the package holds the licence', () => {
    const FONTS = join(PUBLIC, '..', 'fonts');
    const faces = JSON.parse(readFileSync(join(FONTS, 'home-mark-faces.json'), 'utf8')) as HomeMarkFace[];
    const licence = readFileSync(join(FONTS, 'LICENSE-home-marks.txt'), 'utf8');
    const rows = [...faceCreditList(faces).querySelectorAll('.oc-credits__row')];
    expect(rows).toHaveLength(9);
    for (const [index, { face, notice }] of faces.entries()) {
      expect(notice).toMatch(/^Copyright .*\d{4}/);
      expect(rows[index]?.textContent).toBe(`${face}${notice}SIL OFL 1.1`);
      expect(licence).toContain(`${face}\n${notice}`);
    }
    expect(licence).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });

  it('reads the list only when it is opened', () => {
    const fetched = vi.fn(() => Promise.resolve(new Response('[]')));
    vi.stubGlobal('fetch', fetched);
    const section = creditsSection(vi.fn());
    document.body.replaceChildren(section);
    expect(fetched).not.toHaveBeenCalled();
    section.querySelector<HTMLButtonElement>('[data-oc-logo-credits]')?.click();
    expect(fetched).toHaveBeenCalled();
  });

  it('opens the notices of the themes from the Credits group', () => {
    const send = vi.spyOn(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(undefined);
    creditsSection(vi.fn()).querySelector<HTMLButtonElement>('[data-oc-theme-credits]')?.click();
    expect(send).toHaveBeenCalledWith({ type: 'oc-notices-open' });
  });
});
