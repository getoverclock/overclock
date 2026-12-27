import { type ReadingColumn, readingFaults } from './reading-column';

const area = { left: 25, right: 961 };
const column = { left: 209, right: 777 };
const post: ReadingColumn = {
  page: 'home',
  width: 1337,
  aside: 'focused aside',
  area,
  measure: 568.5,
  parts: [
    { name: 'post', span: column },
    { name: 'title', span: column },
    { name: 'paragraph', span: column },
  ],
  wide: [],
};

describe('reading column check', () => {
  it('passes when every part is on the edges of a centered column', () => {
    expect(readingFaults([post, { ...post, page: 'problem' }])).toEqual([]);
  });

  it('reports text that ends before its frame', () => {
    const frame = { left: 133, right: 853 };
    const parts = [
      { name: 'post', span: frame },
      { name: 'paragraph', span: { left: 133, right: 642 } },
    ];
    expect(readingFaults([{ ...post, measure: 720, parts }])).toEqual([
      'home at 1337 px (focused aside): paragraph is at 133.0 to 642.0, the column at 133.0 to 853.0',
    ]);
  });

  it('reports a column that is not in the middle of its area', () => {
    expect(readingFaults([{ ...post, area: { left: 25, right: 1297 } }])).toEqual([
      'home at 1337 px (focused aside): the column is -168.0 px off the middle of 25.0 to 1297.0',
    ]);
  });

  it('reports a column that is not as wide as the measure of its page', () => {
    expect(readingFaults([{ ...post, measure: 658.2 }])).toEqual([
      'home at 1337 px (focused aside): the column is 568.0 px wide, not 658.2 px',
    ]);
  });

  it('takes the whole area as the width when the measure does not fit', () => {
    const parts = [{ name: 'post', span: { left: 24, right: 321 } }];
    expect(readingFaults([{ ...post, width: 360, area: { left: 24, right: 321 }, parts }])).toEqual([]);
  });

  it('holds the smaller text of a comment inside the column and at 88 characters', () => {
    const text = { name: 'comment text', edges: 'inside', text: 14, span: { left: 249, right: 777 } } as const;
    expect(readingFaults([{ ...post, parts: [...post.parts, text] }])).toEqual([]);
    const long = { ...text, text: 12 };
    expect(readingFaults([{ ...post, parts: [...post.parts, long] }])).toEqual([
      'home at 1337 px (focused aside): a line of comment text holds 100 characters, over 88',
    ]);
    const past = { ...text, span: { left: 249, right: 779 } };
    expect(readingFaults([{ ...post, parts: [...post.parts, past] }])).toHaveLength(1);
  });

  it('reports a missing part and a part that sticks out, so an empty page never passes', () => {
    const parts = [...post.parts, { name: 'foot', span: null }];
    expect(readingFaults([{ ...post, parts, wide: ['pre ends at 900.0 px, past the column'] }])).toEqual([
      'home at 1337 px (focused aside): no foot to judge',
      'home at 1337 px (focused aside): pre ends at 900.0 px, past the column',
    ]);
    expect(readingFaults([{ ...post, parts: [{ name: 'post', span: null }] }])).toEqual([
      'home at 1337 px (focused aside): no post to judge',
    ]);
  });
});
