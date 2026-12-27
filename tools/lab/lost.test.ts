import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { groupLosses, isAbout, isProven, LOST_GROUPS, lostParts, type Part, readAllowlist } from './lost';
import { selectLabPages } from './pages';
import { REPO_DIR } from './paths';

const part = (fields: Partial<Part>): Part => ({
  kind: 'words',
  address: '',
  text: '',
  title: '',
  native: 'td > div',
  ...fields,
});

describe('lostParts', () => {
  it('names the proven faults: a star, a note, a link and a help mark that no longer show', () => {
    const star = part({ kind: 'press', address: 'star 159436', title: 'Add to favourites' });
    const note = part({ text: 'Unrated allowed' });
    const history = part({ kind: 'press', address: '/topic/1/en8', text: 'history' });
    const help = part({ kind: 'tip', title: 'Filters participants by handle' });
    const ours = [part({ kind: 'press', address: 'star 77', title: 'Add to favourites' }), part({ text: 'Rated' })];
    expect(lostParts([star, note, history, help], ours)).toEqual([star, note, history, help]);
  });

  it('finds a part wherever it stands now: by address, by words, by tooltip', () => {
    const native = [
      part({ kind: 'press', address: '/contest/1/hacks', text: 'Hacks' }),
      part({ text: 'Before start' }),
      part({ text: '3 weeks ago', title: 'Dec/01/2026 10:00' }),
    ];
    const ours = [
      part({ kind: 'press', address: '/contest/1/hacks', text: 'All hacks', native: 'li > a' }),
      part({ text: 'before start:' }),
      part({ text: '1 Dec', title: 'Dec/01/2026 10:00' }),
    ];
    expect(lostParts(native, ours)).toEqual([]);
  });

  it('counts a text that a box of ours cuts, and not one that Codeforces cuts too', () => {
    const name = part({ kind: 'cut', text: 'A long name of a problem' });
    const native = part({ kind: 'press', address: '/problem/1', text: 'A long name of a problem' });
    const link = part({ kind: 'press', address: '/problem/1', text: 'A long name of a problem' });
    expect(lostParts([native], [link, name])).toEqual([name]);
    expect(lostParts([native, name], [link, name])).toEqual([]);
  });
});

it('puts the same kind of loss into one line with its count', () => {
  const rows = ['a', 'b', 'c'].map((text) => part({ text }));
  expect(groupLosses(rows)).toEqual([{ native: 'td > div', kind: 'words', count: 3, samples: ['a', 'b', 'c'] }]);
});

describe('an entry of the allow list', () => {
  const entry = { native: '^td > div$', shownBy: '.oc-x', reason: 'r' };

  it('is about the pages, the elements and the words it names', () => {
    expect(isAbout({ ...entry, page: 'contests|gyms' }, 'gyms', part({}))).toBe(true);
    expect(isAbout({ ...entry, page: 'contests' }, 'gyms', part({}))).toBe(false);
    expect(isAbout({ ...entry, text: '^Until' }, 'gyms', part({ text: 'Before start' }))).toBe(false);
  });

  it('counts only while the element it names holds the same words, tooltip or address', () => {
    const lost = part({ text: 'Until closing' });
    expect(isProven(entry, lost, [])).toBe(false);
    expect(isProven(entry, lost, [part({ text: 'Closes in 3 days' })])).toBe(false);
    expect(isProven(entry, lost, [part({ title: 'Until closing' })])).toBe(true);
    expect(
      isProven({ ...entry, rewritten: [['^Until closing$', 'Closes in']] }, lost, [part({ text: 'Closes in 3 days' })]),
    ).toBe(true);
    const day = { ...entry, rewritten: [['^Dec/0?(\\d+)/2026$', 'Dec $1']] as const };
    expect(isProven(day, part({ text: 'Dec/01/2026' }), [part({ text: 'Sat, Dec 12, 20:05' })])).toBe(false);
    expect(isProven(day, part({ text: 'Dec/01/2026' }), [part({ text: 'Tue, Dec 1 20:05' })])).toBe(true);
    expect(isProven(entry, part({ address: 'field order' }), [part({ address: 'field order' })])).toBe(true);
  });

  it('names a decision that exists, or an element', () => {
    const log = readFileSync(join(REPO_DIR, 'docs', 'decisions', 'decision-log.md'), 'utf8');
    const unknown = readAllowlist().filter(({ decision }) => decision && !log.includes(`| ${decision} |`));
    expect(unknown).toEqual([]);
  });
});

it('checks every page of its groups once', () => {
  const pages = Object.values(LOST_GROUPS).flat();
  expect(new Set(pages).size).toBe(pages.length);
  expect(selectLabPages(pages)).toHaveLength(pages.length);
});
