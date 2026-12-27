import { fakeBrowser } from 'wxt/testing/fake-browser';

import { peekContestProblems } from './api/queries';
import { rememberContestOfPage } from './contest-page-facts';

const page = (
  base: string,
  name: string,
  problems: readonly (readonly [index: string, name: string])[] = [],
): Document =>
  new DOMParser().parseFromString(
    `<div id="sidebar"><table class="rtable"><tbody><tr><th class="left"><a href="${base}">${name}</a></th></tr></tbody></table></div>
     <table class="problems"><tr><th>#</th><th>Name</th><th></th><th></th></tr>${problems
       .map(
         ([index, title]) =>
           `<tr><td class="id"><a href="${base}/problem/${index}"> ${index} </a></td>
            <td><div><div><a href="${base}/problem/${index}"><!-- x -->${title}<!-- y --></a></div><div class="notice">1 s</div></div></td>
            <td class="act"></td><td></td></tr>`,
       )
       .join('')}</table>`,
    'text/html',
  );
const known = async (id: number): Promise<unknown> => (await peekContestProblems([id])).get(id);

describe('what a page of a contest says about it', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it.each([
    ['a round', '/contest/2280', 2280],
    ['a gym', '/gym/106905', 106_905],
    ['a contest of a group', '/group/abc/contest/500123', 500_123],
  ])('is its name and its whole problem list on the page of %s', async (_, base, id) => {
    await rememberContestOfPage(
      page(base, 'The contest', [
        ['A', 'First'],
        ['B1', 'Second'],
      ]),
      base,
    );
    expect(await known(id)).toEqual({
      name: 'The contest',
      problems: [
        { index: 'A', name: 'First', rating: 0, tags: [] },
        { index: 'B1', name: 'Second', rating: 0, tags: [] },
      ],
      isWhole: true,
      askedAtMs: 0,
    });
  });

  it('is only the name on its other pages, and they keep the list that is known', async () => {
    const inner = page('/gym/100001', 'Winter Camp');
    await rememberContestOfPage(inner, '/gym/100001/problem/A');
    expect(await known(100_001)).toMatchObject({ name: 'Winter Camp', problems: [], isWhole: false });
    await rememberContestOfPage(page('/gym/100001', 'Winter Camp', [['A', 'First']]), '/gym/100001');
    await rememberContestOfPage(inner, '/gym/100001/standings');
    expect(await known(100_001)).toMatchObject({ problems: [{ index: 'A' }], isWhole: true });
  });

  it('is nothing on an error page, on another contest and outside contests', async () => {
    const error = new DOMParser().parseFromString('<title>Just a moment...</title>', 'text/html');
    await rememberContestOfPage(error, '/contest/2280');
    await rememberContestOfPage(page('/contest/22', 'Other'), '/contest/2280/standings');
    await rememberContestOfPage(page('/contest/22', 'Other'), '/problemset');
    expect(await fakeBrowser.storage.local.get(null)).toEqual({});
  });

  it('does not stop the reader of the page when it cannot be stored', async () => {
    const write = vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValue(new Error('quota'));
    await expect(
      rememberContestOfPage(page('/contest/2280', 'Round', [['A', 'First']]), '/contest/2280'),
    ).resolves.toBeUndefined();
    write.mockRestore();
  });

  it('is written once, and again only when the contest changed', async () => {
    const write = vi.spyOn(fakeBrowser.storage.local, 'set');
    const written = (): string[] => write.mock.calls.flatMap(([entries]) => Object.keys(entries));
    const round = page('/contest/2280', 'Round', [['A', 'First']]);
    await rememberContestOfPage(round, '/contest/2280');
    await rememberContestOfPage(round, '/contest/2280');
    expect(written()).toHaveLength(1);
    await rememberContestOfPage(
      page('/contest/2280', 'Round', [
        ['A', 'First'],
        ['B', 'Late'],
      ]),
      '/contest/2280',
    );
    expect(written()).toHaveLength(2);
    expect(await known(2280)).toMatchObject({ problems: [{ index: 'A' }, { index: 'B' }] });
    write.mockRestore();
  });
});
