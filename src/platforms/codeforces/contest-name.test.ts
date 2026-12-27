import { chipsOf, parseContestName } from './contest-name';
import cases from './contest-name.cases.json';

describe('parseContestName', () => {
  it.each(cases.map(({ name, expected }) => [name, expected] as const))('reads %s', (name, expected) => {
    expect(parseContestName(name)).toMatchObject(expected);
  });

  it.each(['Friday the 13th, Programmers Day', '', '   ', '((', ')(', 'Раунд (Див. 2', '(Div. 2)', 'x'.repeat(5000)])(
    'keeps a name it does not know as it is: %j',
    (name) => {
      const parsed = parseContestName(name);
      expect(parsed.raw.trim() === '' || parsed.title.length > 0).toBe(true);
      expect(() => chipsOf(parsed)).not.toThrow();
    },
  );

  it('gives an unknown name the generic mark, no division and no chip', () => {
    const parsed = parseContestName('Friday the 13th, Programmers Day');
    expect(parsed).toMatchObject({
      kind: 'other',
      emblem: 'generic',
      title: 'Friday the 13th, Programmers Day',
      divisions: [],
    });
    expect(chipsOf(parsed)).toEqual([]);
  });
});
