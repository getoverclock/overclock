import { type AsidePaint, type AsidePart, asidePaintFaults } from './first-paint-aside';

const part = (values: Partial<AsidePart>): AsidePart => ({
  name: 'top-rated',
  first: { left: 1060, top: 313 },
  last: { left: 1060, top: 313 },
  postsBottom: null,
  ...values,
});
const beside = (...parts: AsidePart[]): AsidePaint => ({ windowHeight: 900, postsTop: 84, stacked: false, parts });
const under = (...parts: AsidePart[]): AsidePaint => ({ windowHeight: 800, postsTop: 265, stacked: true, parts });

describe('asidePaintFaults', () => {
  it('passes a part that keeps its place, within a pixel', () => {
    expect(asidePaintFaults(beside(part({ last: { left: 1060.6, top: 312.4 } })))).toEqual([]);
  });

  it('names a part that moves or goes in the first window', () => {
    const moved = part({ first: { left: 1060, top: 600 } });
    const gone = part({ name: 'personal', last: null });
    expect(asidePaintFaults(beside(moved, gone))).toEqual([
      'top-rated moved from 1060,600 to 1060,313',
      'personal stood at 1060,313 and is gone after the load',
    ]);
  });

  it('allows a move that starts and ends below the first window', () => {
    expect(
      asidePaintFaults(beside(part({ first: { left: 1060, top: 1783 }, last: { left: 1060, top: 1496 } }))),
    ).toEqual([]);
  });

  it('wants a part under the posts below the window until there are posts, then below them', () => {
    const last = { left: 24, top: 19_807 };
    expect(asidePaintFaults(under(part({ first: { left: 24, top: 908 }, last })))).toEqual([]);
    expect(asidePaintFaults(under(part({ first: { left: 24, top: 1223 }, last, postsBottom: 1199 })))).toEqual([]);
    expect(asidePaintFaults(under(part({ first: { left: 24, top: 265 }, last })))).toEqual([
      'top-rated started at 24,265, above the posts',
    ]);
  });

  it('wants a part that stands over the posts to keep its place', () => {
    const contests = part({ name: 'pay-attention', first: { left: 24, top: 84 }, last: { left: 24, top: 84 } });
    expect(asidePaintFaults(under(contests))).toEqual([]);
    expect(asidePaintFaults(under({ ...contests, first: { left: 24, top: 0 } }))).toHaveLength(1);
  });
});
