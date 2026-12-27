import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { LogoAttribution } from '../../src/platforms/codeforces/ratings/institution-data';
import { authorName, isFreeLicense } from './logo-license';
import { ATTRIBUTION_FILE } from './paths';

describe('authorName', () => {
  it.each([
    ['Unknown author Unknown author', 'Unknown author'],
    [
      'Unknown author Unknown author , employee of the University of Illinois',
      'Unknown author, employee of the University of Illinois',
    ],
    ['Anonymous Unknown author', 'Anonymous'],
    ['Original: Unknown author Vector: 麗春', 'Original: Unknown author Vector: 麗春'],
    ['AlexD This W3C-unspecified vector image was created with Inkscape .', 'AlexD'],
    ['bn:User:Niasoh', 'Niasoh'],
    ['Joseph.w.s ( talk )', 'Joseph.w.s'],
    ['Wellnet; Sixeleven [1]', 'Wellnet; Sixeleven'],
    ['Tiffany & Co.', 'Tiffany & Co.'],
    ['', null],
  ])('reads %s as %s', (text, author) => {
    expect(authorName(text)).toBe(author);
  });

  it('has cleaned every author in the credits that ship', () => {
    const credits = JSON.parse(readFileSync(ATTRIBUTION_FILE, 'utf8')) as LogoAttribution[];
    const authors = credits.flatMap(({ author }) => author ?? []);
    expect(authors.filter((author) => authorName(author) !== author)).toEqual([]);
  });
});

describe('isFreeLicense', () => {
  it('accepts public domain, CC0, CC BY and CC BY-SA', () => {
    for (const license of [
      'Public domain',
      'PD',
      'PD-textlogo',
      'CC0',
      'CC BY-SA 4.0',
      'CC-BY-SA-3.0',
      'CC BY 2.5',
      'CC BY-SA 3.0 de',
    ])
      expect(isFreeLicense(license), license).toBe(true);
  });

  it('rejects fair use, non-commercial, no-derivatives and unknown licenses', () => {
    for (const license of [
      null,
      '',
      '合理使用',
      'Добросовестное использование',
      'DU-PemerintahIndonesia',
      'CC BY-NC-SA 4.0',
      'CC BY-ND 4.0',
      'GFDL',
      'Copyrighted free use',
    ])
      expect(isFreeLicense(license), String(license)).toBe(false);
  });
});
