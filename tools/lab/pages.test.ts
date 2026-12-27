import { describe, expect, it } from 'vitest';

import { LAB_PAGES, selectLabPages } from './pages';

describe('selectLabPages', () => {
  it('selects every lab page without ids', () => {
    expect(selectLabPages()).toEqual(LAB_PAGES);
  });

  it('selects the pages with the given ids', () => {
    expect(selectLabPages(['problem', 'home']).map((page) => page.id)).toEqual(['home', 'problem']);
  });

  it('throws on a mistyped id and names it', () => {
    expect(() => selectLabPages(['problem', 'problemst'])).toThrow('unknown lab page problemst');
  });

  it('throws on an empty selection', () => {
    expect(() => selectLabPages([])).toThrow('no lab page selected');
  });
});
