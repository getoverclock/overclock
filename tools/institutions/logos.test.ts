import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { type LogoAttribution } from '../../src/platforms/codeforces/ratings/institution-data';
import { LOGO_OVERRIDES } from './logo-overrides';
import { headerLogos, infoboxFiles, titleNamesAnotherInstitution } from './logos';
import { PUBLIC_DIR } from './paths';

describe('infoboxFiles', () => {
  it('keeps the image field when the field before it is empty', () => {
    const wikitext = [
      '{{Infobox university',
      ' | name        = Indian Institute of Technology (Indian School of Mines) Dhanbad',
      ' | native_name = ',
      ' | image       = IIT (ISM) Dhanbad Logo.svg',
      ' | logo        =',
      '}}',
    ].join('\n');
    expect(infoboxFiles(wikitext)).toEqual(['IIT (ISM) Dhanbad Logo.svg']);
  });

  it('reads a file link with size options', () => {
    expect(infoboxFiles('| image = [[File:Juit_logo.jpg|200px]]\n')).toEqual(['Juit logo.jpg']);
  });
});

describe('titleNamesAnotherInstitution', () => {
  const candidate = (name: string, otherNames: string[]) => ({
    institution: 'x',
    wikidata: null,
    domain: null,
    country: 'IN',
    name,
    otherNames,
  });

  it('rejects a file of another campus with the same generic name', () => {
    const bhubaneswar = candidate('International Institute of Information Technology', [
      'IIIT Bhubaneswar',
      'Bhubaneswar',
    ]);
    expect(
      titleNamesAnotherInstitution(
        'File:International Institute of Information Technology, Pune Logo.svg',
        bhubaneswar,
      ),
    ).toBe(true);
  });

  it('rejects a longer name that is a different institution', () => {
    expect(
      titleNamesAnotherInstitution(
        'File:Anhui University of Chinese Medicine logo.png',
        candidate('Anhui University', ['Hefei']),
      ),
    ).toBe(true);
  });

  it('accepts the short name, the city and filler words', () => {
    const rourkela = candidate('National Institute of Technology Rourkela', ['NIT Rourkela', 'Rourkela']);
    expect(titleNamesAnotherInstitution('File:NIT_Rourkela_Colour_Logo.svg', rourkela)).toBe(false);
    const costaRica = candidate('Instituto Tecnológico de Costa Rica', ['Cartago']);
    expect(titleNamesAnotherInstitution('File:Isologotipo del Tecnológico de Costa Rica.jpg', costaRica)).toBe(false);
  });
});

describe('LOGO_OVERRIDES', () => {
  it('gives every curated institution its curated logo', () => {
    const attributions = JSON.parse(
      readFileSync(join(PUBLIC_DIR, 'logo-attribution.json'), 'utf8'),
    ) as LogoAttribution[];
    const rungOf = new Map(attributions.map((attribution) => [attribution.institution, attribution.rung]));
    for (const id of Object.keys(LOGO_OVERRIDES)) expect(rungOf.get(id), id).toBe('curated');
  });
});

describe('headerLogos', () => {
  it('takes the first images that call themselves a logo and skips accreditation marks and data images', () => {
    const html = `<img src="/img/naac-logo.png"><img src="data:image/gif;base64,x" data-src="/img/college-logo.png">
      <img src="/banner.jpg"><img class="site-logo" src="https://cdn.example.edu/a.svg"><img src="/logo3.png">`;
    expect(headerLogos(html, 'https://example.edu/')).toEqual([
      'https://example.edu/img/college-logo.png',
      'https://cdn.example.edu/a.svg',
    ]);
  });
});
