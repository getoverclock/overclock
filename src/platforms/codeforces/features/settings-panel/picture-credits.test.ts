import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { emitPageEvent } from '@/platforms/codeforces/page-events';
import type { PlacePictureFile } from '@/platforms/codeforces/ratings/place-picture-data';
import { countryHead } from '@/platforms/codeforces/skin/adapters/ratings/place-head';

import { settingsPanel } from '.';
import { creditsSection } from './logo-credits';
import { pictureCreditList } from './picture-credits';

const LIST = join(import.meta.dirname, '..', '..', '..', '..', '..', 'public', 'places', 'places.json');
const text = readFileSync(LIST, 'utf8');
const { pictures } = JSON.parse(text) as PlacePictureFile;

describe('picture credits', () => {
  it('names the author, the licence, the change and the source of every picture that ships', () => {
    const rows = [...pictureCreditList(pictures).querySelectorAll('.oc-credits__row')];
    expect(rows).toHaveLength(pictures.length);
    for (const { key, author, licence, licenceUrl, source, changes } of pictures) {
      const row = rows.find((line) => line.getAttribute('data-oc-picture-credit') === key);
      expect(row?.textContent).toContain(`${licence}, ${author}, ${changes}`);
      expect([...(row?.querySelectorAll('a') ?? [])].map((link) => link.getAttribute('href'))).toEqual([
        licenceUrl,
        source,
      ]);
    }
  });

  it('opens at the photo that was pressed, and reads the list only then', async () => {
    const fetched = vi.fn(() => Promise.resolve(new Response(text)));
    vi.stubGlobal('fetch', fetched);
    void settingsPanel.start(...([] as unknown as Parameters<typeof settingsPanel.start>));
    const head = countryHead({ value: 'India', name: 'India', count: 9 }, [], document.createTextNode('India'));
    document.body.replaceChildren(head);
    expect(fetched).not.toHaveBeenCalled();
    head.querySelector<HTMLButtonElement>('.oc-place-picture')?.click();
    await vi.waitFor(() => {
      expect(document.querySelector('.oc-credits__row[aria-current]')?.textContent).toMatch(/^India/);
    });
    expect(document.querySelectorAll('.oc-credits__row[aria-current]')).toHaveLength(1);
    expect(emitPageEvent('oc-open-picture-credits', 'in')).toBe(true);
  });

  it('opens from the Credits group of Customize too', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(text))),
    );
    const section = creditsSection(vi.fn());
    document.body.replaceChildren(section);
    section.querySelector<HTMLButtonElement>('[data-oc-picture-credits]')?.click();
    expect(document.body.textContent).toContain('Picture credits');
  });
});
