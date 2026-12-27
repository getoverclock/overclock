import { DEFAULT_SETTINGS, saveSettings } from '@/settings/settings';

import { pageHintText, startPageHint } from './page-hint';

/** A Ratings page with Codeforces' own search field, `people` rows and a pager up to `lastPage`. */
function ratingsPage(people: number, lastPage: number): void {
  const rows = Array.from(
    { length: people },
    (_, i) =>
      `<tr><td>${String(i)}</td><td data-oc-col="who"><a href="/profile/lab${String(i)}" class="rated-user user-red">lab</a></td></tr>`,
  );
  const pager = [1, 2, lastPage].map((page) => `<li><span class="page-index" pageIndex="${String(page)}"></span></li>`);
  document.body.innerHTML = `<div class="datatable ratingsDatatable"><div><div><span class="filter"><input></span></div></div>
    <table>${rows.join('')}</table></div>
    ${lastPage > 1 ? `<div class="pagination"><ul>${pager.join('')}</ul></div>` : ''}<input id="other">`;
}

describe('the hint under the Ratings search field', () => {
  it('takes its numbers from the rows and the pager', () => {
    ratingsPage(200, 666);
    expect(pageHintText(document, true)).toMatch(
      /^Filters this page only \(200 of about 133,000 people\)\. Press \S+ to search by name\.$/,
    );
    ratingsPage(13, 3);
    expect(pageHintText(document, false)).toBe('Filters this page only (13 of about 600 people).');
  });

  it('is absent when one page holds everyone', () => {
    ratingsPage(40, 1);
    expect(pageHintText(document, true)).toBeNull();
  });

  it('shows while the search field has the focus and for no other field', async () => {
    await saveSettings({ palette: DEFAULT_SETTINGS.palette });
    ratingsPage(5, 2);
    // happy-dom has no popovers
    const shown = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: shown });
    startPageHint();
    document.querySelector<HTMLInputElement>('#other')?.focus();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(shown).not.toHaveBeenCalled();
    document.querySelector<HTMLInputElement>('.filter input')?.focus();
    await vi.waitFor(() => {
      expect(shown).toHaveBeenCalledOnce();
    });
    expect(document.querySelector('.oc-popover')?.textContent).toContain('Filters this page only (5 of about 400');
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
  });
});
