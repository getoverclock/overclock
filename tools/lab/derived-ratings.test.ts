import { describe, expect, it } from 'vitest';

import { ratedPeople, withChosenOption, withOnlyOption, withPager, withPeople } from './derived-ratings';

const PAGE = `<select name="countryName"><option value="">any</option><option value="China">China, 5</option>
<option value="India">
  India, 7</option></select>
<select name="cityName" style="x" disabled><option value="" selected>any city</option></select>
<div class="datatable ratingsDatatable"><table class=""><tr><th></th></tr>
<tr ><td> 1 </td><td>ada</td>
<tr ><td> 2 </td><td>bo</td></table></div>
<div class="pagination"><ul><li>1</li></ul></div>`;

describe('the derived ratings pages', () => {
  it('choose exactly one option of the native select', () => {
    const page = withChosenOption(PAGE, 'countryName', (text) => text.startsWith('India,'));
    expect(page).toContain('<option value="India" selected="selected">');
    expect(page.match(/selected="selected"/g)).toHaveLength(1);
    expect(() => withChosenOption(PAGE, 'countryName', () => false)).toThrow('no option of countryName');
    expect(() => withChosenOption(PAGE, 'organizationId', () => true)).toThrow('no select organizationId');
  });

  it('name only the chosen country and no city, as the page of a country does', () => {
    const country = withOnlyOption(PAGE, 'countryName', 'any country', 'India, 7');
    expect(country).not.toContain('China');
    expect(country).toContain('<option value="India" selected="selected">India, 7</option>');
    const page = withOnlyOption(country, 'cityName', 'any city', null);
    expect(page).toContain('<select name="cityName" style="x"><option value="" selected>any city</option></select>');
  });

  it('have invented people in the order of their rating, from the wanted place', () => {
    const people = ratedPeople('x', 3, 3100, 900);
    expect(people.map(({ rating }) => rating)).toEqual([...people.map(({ rating }) => rating)].sort((a, b) => b - a));
    const page = withPeople(PAGE, people, 201, 'in');
    expect(page).not.toContain('ada');
    expect(page).toContain('<th></th>');
    expect([...page.matchAll(/<td>\s+(\d+)\s+<\/td>\s+<td style/g)].map(([, place]) => place)).toEqual([
      '201',
      '202',
      '203',
    ]);
  });

  it('have a pager with a gap, and none for one page', () => {
    const pager = withPager(PAGE, '/ratings', 1, 40);
    expect(pager).toContain('pageIndex="40"');
    expect(pager.match(/\.\.\./g)).toHaveLength(1);
    expect(withPager(PAGE, '/ratings', 1, 1)).not.toContain('pagination');
  });
});
