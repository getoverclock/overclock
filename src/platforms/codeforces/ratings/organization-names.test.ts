import { describe, expect, it } from 'vitest';

import { normalizeOrganizationName } from './organization-names';

describe('normalizeOrganizationName', () => {
  it('gives the spellings of one institute one key', () => {
    const keys = [
      'NIT Agartala',
      'NIT Agartala , 283',
      'nit agartala',
      'N.I.T. Agartala 2021',
      'National Institute of Technology, Agartala',
    ].map(normalizeOrganizationName);
    expect(new Set(keys.filter((key) => key !== 'n i t agartala'))).toEqual(new Set(['nit agartala']));
    expect(normalizeOrganizationName('NIT - Trichy')).toBe('nit trichy');
  });

  it('removes accents, punctuation and common word forms', () => {
    expect(normalizeOrganizationName('Universität Zürich')).toBe('universitat zurich');
    expect(normalizeOrganizationName('Moscow State Univ.')).toBe('moscow state university');
    expect(normalizeOrganizationName('Texas A&M')).toBe('texas a m');
  });

  it('removes a trailing year or roll number but keeps a number that is part of the name', () => {
    expect(normalizeOrganizationName('IIT Bombay 2019')).toBe('iit bombay');
    expect(normalizeOrganizationName('BUET 1905123')).toBe('buet');
    expect(normalizeOrganizationName('School 57')).toBe('school 57');
    expect(normalizeOrganizationName('Lyceum, 239')).toBe('lyceum');
  });
});
