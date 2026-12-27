import { nameTableColumns } from '@/platforms/codeforces/table-columns';

import { ratingsAllRank, ratingsFlags } from './ratings-table-parts';

const FLAG = '//codeforces.com/codeforces.org/s/1/images/flags-16/cn.png';

describe('ratingsFlags', () => {
  const flagOf = (src: string): HTMLImageElement => {
    document.body.innerHTML = `<div class="ratingsDatatable"><img class="standings-flag" src="${src}"></div>`;
    const flag = document.querySelector('img');
    if (!flag) throw new Error('no flag');
    return flag;
  };

  it('draws the flag of the lists in place of the bitmap, and puts the bitmap back for Classic', () => {
    const flag = flagOf(FLAG);
    ratingsFlags.adapt(flag);
    expect(flag.getAttribute('src')).toContain('/flags/CN.svg');
    expect(flag.hasAttribute('data-oc-ratings-flag')).toBe(true);
    ratingsFlags.revert?.(flag);
    expect(flag.getAttribute('src')).toBe(FLAG);
    expect(flag.hasAttribute('data-oc-ratings-flag')).toBe(false);
  });

  it('leaves a country it has no file for as Codeforces draws it', () => {
    const flag = flagOf(FLAG.replace('cn.png', 'zz.png'));
    ratingsFlags.adapt(flag);
    expect(flag.getAttribute('src')).toContain('zz.png');
  });
});

describe('ratingsAllRank', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('keeps the place in the world as a tooltip in the list of a place', () => {
    history.replaceState(null, '', '/ratings/country/India');
    document.body.innerHTML =
      '<div class="ratingsDatatable"><table><tr><th></th></tr><tr><td>1\u00a0(3260)</td></tr><tr><td>-</td></tr></table></div>';
    const frame = document.querySelector<HTMLElement>('.ratingsDatatable');
    if (!frame) throw new Error('no frame');
    nameTableColumns(frame.querySelector('table')!);
    const native = frame.innerHTML;
    ratingsAllRank.adapt(frame);
    expect(frame.querySelector('td')?.title).toBe('3,260th in the world');
    expect(frame.querySelector('span')?.hidden).toBe(true);
    expect(frame.hasAttribute('data-oc-ratings-two-places')).toBe(false);
    ratingsAllRank.revert?.(frame);
    expect(frame.innerHTML).toBe(native);
  });

  it('gives every bracket the width of the longest, and puts the one text back for Classic', () => {
    history.replaceState(null, '', '/ratings/friends/true');
    const ranks = ['1\u00a0(2)', '14\u00a0(108)', '15'];
    document.body.innerHTML = `<div class="ratingsDatatable"><table><tr><th></th><th>Who</th></tr>${ranks.map((rank) => `<tr><td>${rank}</td><td>a</td></tr>`).join('')}</table></div>`;
    const frame = document.querySelector<HTMLElement>('.ratingsDatatable');
    if (!frame) throw new Error('no frame');
    nameTableColumns(frame.querySelector('table')!);
    const native = frame.innerHTML;
    ratingsAllRank.adapt(frame);
    expect([...frame.querySelectorAll('tr td:first-child')].map((cell) => cell.textContent)).toEqual(ranks);
    expect([...frame.querySelectorAll('span')].map((all) => all.textContent)).toEqual(['(2)', '(108)']);
    expect(frame.style.getPropertyValue('--oc-ratings-all-rank')).toBe('4.3ch');
    expect(frame.querySelectorAll('[data-oc-ratings-two-ranks]')).toHaveLength(1);
    ratingsAllRank.revert?.(frame);
    expect(frame.innerHTML).toBe(native);
    expect(frame.style.getPropertyValue('--oc-ratings-all-rank')).toBe('');
  });
});
