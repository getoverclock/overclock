import { type ActionRow, actionRowFaults, type ContestRow, contestRowFaults, withBuiltContests } from './aside-rows';

const row = (change: Partial<ContestRow> = {}): ContestRow => ({
  name: 'Round',
  lefts: [0, 36],
  actionRight: 296,
  actionInPlace: true,
  mark: ['white', 'white'],
  ...change,
});

describe('contestRowFaults', () => {
  it('passes rows of one grammar, with and without an action', () => {
    expect(contestRowFaults([row(), row({ actionRight: null })])).toEqual([]);
  });

  it.each([
    ['another left edge', { lefts: [0, 40] }],
    ['no emblem', { lefts: [Number.NaN, 36] }],
    ['an action at another place', { actionRight: 250 }],
    ['a link to register that floats', { actionInPlace: false }],
    ['a dimmed mark', { mark: ['gray', 'white'] as const }],
  ])('names %s', (_name, change) => {
    expect(contestRowFaults([row(), row(change)])).toHaveLength(1);
  });

  it('fails a page without rows', () => {
    expect(contestRowFaults([])).toHaveLength(1);
  });
});

const action = (change: Partial<ActionRow> = {}): ActionRow => ({
  title: 'A post',
  left: 1060,
  lines: 1,
  titleHref: '/blog/entry/7',
  handleHref: '/profile/ada',
  height: 54,
  titleAfterIcon: true,
  arrow: false,
  marks: ['New comments'],
  ...change,
});

describe('actionRowFaults', () => {
  it('passes a post and an Edu lesson', () => {
    expect(actionRowFaults([action(), action({ titleHref: '/edu/course/2/lesson/4#comment-1', marks: [] })])).toEqual(
      [],
    );
  });

  it.each([
    ['another left edge', { left: 1120 }],
    ['a title of two lines', { lines: 2 }],
    ['a row of another height', { height: 74 }],
    ['a title after the handle', { titleAfterIcon: false }],
    ['an arrow', { arrow: true }],
    ['a mark without a name', { marks: ['New comments', ''] }],
    ['a title that leads elsewhere', { titleHref: 'https://example.com/' }],
    ['a handle that leads elsewhere', { handleHref: '' }],
  ])('names %s', (_name, change) => {
    expect(actionRowFaults([action(), action(change)])).toHaveLength(1);
  });

  it('fails a page without rows', () => {
    expect(actionRowFaults([])).toHaveLength(1);
  });
});

describe('withBuiltContests', () => {
  it('fills the box and leaves the page around it', () => {
    const page =
      'a<div class="caption">&rarr; Pay attention</div>\n<div style="padding: 0.5em;">\n  <div>old</div>\n</div>\n    </div>b';
    const built = withBuiltContests(page);
    expect(built.match(/contest-state-phase/g)).toHaveLength(4);
    expect(built).not.toContain('old');
    expect(built.endsWith('</div>b')).toBe(true);
    expect(() => withBuiltContests('<div></div>')).toThrow('no "Pay attention" box');
  });
});
