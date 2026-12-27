import { choicesOf } from './choices';
import { DESIGN_SYSTEMS } from './design-systems';

describe('what a person can choose from a list', () => {
  it('is nothing while the list has one entry, and every entry from two on', () => {
    const [dock, rail] = [{ id: 'dock' }, { id: 'rail' }];
    expect(choicesOf([])).toEqual([]);
    expect(choicesOf([dock])).toEqual([]);
    expect(choicesOf([dock, rail])).toEqual([dock, rail]);
  });

  it('leaves out an entry for development, also in a development build, where these tests run', () => {
    expect(import.meta.env.DEV).toBe(true);
    expect(choicesOf(DESIGN_SYSTEMS)).toEqual([]);
    const second = { id: 'second', label: 'Second' };
    expect(choicesOf([...DESIGN_SYSTEMS, second]).map(({ id }) => id)).toEqual(['overclock', 'second']);
  });
});
