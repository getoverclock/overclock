import { describe, expect, it } from 'vitest';

import { codeforcesTag, TAG_KINDS, type TagKind, tagValue } from './site-address';

describe('codeforcesTag', () => {
  it.each([
    ['https://codeforces.com/contest/1139/submission/401003535', 'submission', '401003535'],
    ['https://codeforces.com/gym/102001/submission/401003535', 'submission', '401003535'],
    ['https://codeforces.com/problemset/submission/1139/401003535', 'submission', '401003535'],
    ['https://codeforces.com/contest/1139/problem/d', 'problem', '1139D'],
    ['https://m1.codeforces.com/problemset/problem/1139/D2?locale=ru', 'problem', '1139D2'],
    ['codeforces.com/contest/1139', 'contest', '1139'],
    ['https://www.codeforces.com/contest/1139/#comment-1', 'contest', '1139'],
    ['https://m3.codeforces.com/contest/1139/standings/page/2', 'standings', '1139'],
    ['https://codeforces.com/profile/lab_member', 'user', 'lab_member'],
  ])('reads %s', (address, kind, value) => {
    expect(codeforcesTag(address)).toEqual({ kind, value });
  });

  it.each([
    'https://codeforces.com/gym/102001/problem/A',
    'https://codeforces.com/gym/102001',
    'https://codeforces.com/contest/102001/standings',
    'https://codeforces.com/blog/entry/1',
    'https://codeforces.com.example.org/contest/1139',
    'https://example.org/contest/1139',
    '1139',
    'some words',
    '',
  ])('has no tag for %j', (address) => {
    expect(codeforcesTag(address)).toBeNull();
  });
});

describe('tagValue', () => {
  it.each<[TagKind, string, string]>([
    ['problem', ' 1139d ', '1139D'],
    ['problem', '1139/d2', '1139D2'],
    ['problem', 'https://codeforces.com/contest/1139/problem/D', '1139D'],
    ['contest', 'https://codeforces.com/contest/1139/problem/D', '1139'],
    ['standings', 'https://codeforces.com/contest/1139', '1139'],
    ['user', '@lab_member', 'lab_member'],
    ['submission', '401003535', '401003535'],
  ])('reads a %s from %j', (kind, typed, value) => {
    expect(tagValue(kind, typed)).toBe(value);
    expect(TAG_KINDS[kind].accepts(value)).toBe(true);
  });

  it.each<[TagKind, string]>([
    ['contest', 'https://codeforces.com/contest/1139/submission/401003535'],
    ['problem', '1139'],
    ['user', 'two words'],
    ['submission', '12a'],
  ])('gives a %s that is not accepted for %j', (kind, typed) => {
    expect(TAG_KINDS[kind].accepts(tagValue(kind, typed))).toBe(false);
  });

  it('accepts the example of each kind', () => {
    for (const { example, accepts } of Object.values(TAG_KINDS)) expect(accepts(example)).toBe(true);
  });
});
