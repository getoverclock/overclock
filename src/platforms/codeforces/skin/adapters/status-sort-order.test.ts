import { statusSortOrder, statusSortOrderRoom, statusSortOrderRoomEnds } from './status-sort-order';

const ROW = `
<div id="row">Sort by:
  <div><form class="choose-order" action="" method="get">
    <label><input type="radio" name="order" value=""> Default order</label>
    <label><input type="radio" name="order" value="BY_JUDGED_DESC" checked> Judging Time</label>
    <label><input type="radio" name="order" value="BY_PROGRAM_LENGTH_ASC"> Solution Size</label>
  </form></div>
</div>`;
const BAR = '<div data-oc-filter-bar><form></form><div data-oc-filter-bar-tools></div></div>';

function page(bar: string): HTMLFormElement {
  document.body.innerHTML = `<div id="pageContent">${bar}<div class="datatable"></div>${ROW}</div>`;
  return document.querySelector<HTMLFormElement>('form.choose-order')!;
}

describe('the sort order of the status page', () => {
  it('is one select in the filter bar, before the table tools, with the current order chosen', () => {
    const form = page(BAR);
    statusSortOrder.adapt(form);
    statusSortOrder.adapt(form);
    const selects = document.querySelectorAll<HTMLSelectElement>('[data-oc-filter-bar] > span > select');
    expect(selects).toHaveLength(1);
    expect([...selects[0]!.options].map((option) => option.text)).toEqual([
      'Default order',
      'Judging time',
      'Solution size',
    ]);
    expect(selects[0]!.value).toBe('BY_JUDGED_DESC');
    expect(selects[0]!.parentElement?.nextElementSibling?.hasAttribute('data-oc-filter-bar-tools')).toBe(true);
    expect(document.querySelector('#row')?.hasAttribute('data-oc-order-in-filter-bar')).toBe(true);
  });

  it('submits the native form with the chosen order', () => {
    const form = page(BAR);
    const submitted: (string | undefined)[] = [];
    form.requestSubmit = () => {
      submitted.push(form.querySelector<HTMLInputElement>('input:checked')?.value);
    };
    statusSortOrder.adapt(form);
    const select = document.querySelector<HTMLSelectElement>('[data-oc-filter-bar] select')!;
    select.value = 'BY_PROGRAM_LENGTH_ASC';
    select.dispatchEvent(new Event('change'));
    expect(submitted).toEqual(['BY_PROGRAM_LENGTH_ASC']);
  });

  it('has its place in the bar from the time the table arrives until the choice or the end of the page comes', () => {
    const loading = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const form = page(
      '<div data-oc-filter-bar><form class="status-filter"></form><div data-oc-filter-bar-tools></div></div>',
    );
    statusSortOrderRoom.adapt(document.querySelector<HTMLElement>('.datatable')!);
    loading.mockRestore();
    const room = document.querySelector<HTMLElement>('[data-oc-sort-order-room]')!;
    expect(room.nextElementSibling?.hasAttribute('data-oc-filter-bar-tools')).toBe(true);
    expect(room.matches(statusSortOrderRoomEnds.selector)).toBe(true);
    statusSortOrderRoomEnds.adapt(room);
    statusSortOrder.adapt(form);
    expect(document.querySelectorAll('[data-oc-filter-bar] > span > select')).toHaveLength(1);
    expect(document.querySelector('[data-oc-sort-order-room]')).toBeNull();
  });

  it('leaves the native row alone without a filter bar,and restores it on revert', () => {
    const alone = page('');
    statusSortOrder.adapt(alone);
    expect(document.querySelector('[data-oc-order-in-filter-bar]')).toBeNull();
    const form = page(BAR);
    const before = document.body.innerHTML;
    statusSortOrder.adapt(form);
    statusSortOrder.revert?.(form);
    expect(document.body.innerHTML).toBe(before);
  });
});
