import { placeTableTools, tableCaptionRow, tableHeadWords, tableShape } from './table-shape';

const FRAME = `<div class="datatable">
  <div><span data-oc-table-caption="repeat">Contests</span><div><img class="closed"><span class="filter"><input></span></div></div>
  <div data-oc-table-holder><table><tr><th>Name</th><th>Actions</th></tr></table></div>
</div>`;

function placeIn(markup: string): string | null {
  document.body.innerHTML = markup;
  const frame = document.querySelector<HTMLElement>('.datatable');
  if (!frame) throw new Error('no table');
  placeTableTools(frame);
  return frame.getAttribute('data-oc-table-tools');
}

describe('the place of the tools of a table without a label', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {
          // The width does not matter here.
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.ocContestsLayout;
    document.body.innerHTML = '';
  });

  it('is the head row, where the last column makes room for them', () => {
    expect(placeIn(FRAME)).toBe('head');
  });

  it('keeps the room of the stylesheet while the page is not drawn, and takes the measured width after that', () => {
    let resized = (): void => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe(): void {
          // The test calls the callback itself.
        }
        unobserve(): void {
          // The frame is watched only until it is drawn.
        }
      },
    );
    placeIn(FRAME);
    const frame = document.querySelector<HTMLElement>('.datatable');
    resized();
    expect(frame?.style.getPropertyValue('--oc-table-tools-width')).toBe('');
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 36, 28));
    resized();
    vi.restoreAllMocks();
    expect(frame?.style.getPropertyValue('--oc-table-tools-width')).toBe('36px');
  });

  it('is the row over the table in the contest list, whose columns have fixed widths', () => {
    document.documentElement.dataset.ocContestsLayout = 'lineup';
    expect(placeIn(`<div class="contestList"><div class="contests-table">${FRAME}</div></div>`)).toBe('label');
  });
});

describe('the caption row while the page is parsed', () => {
  const frame = (caption: string): string => `<div class="datatable">
    <div>${caption}<div><span class="filter"><input></span></div></div><div><table><tr><th>Name</th></tr></table></div>
  </div>`;
  const captionOf = (index: number): string | null | undefined =>
    document
      .querySelectorAll('.datatable')
      [index]?.querySelector('[data-oc-table-caption]')
      ?.getAttribute('data-oc-table-caption');
  const enter = (): void => {
    const table = document.querySelector<HTMLElement>('#pageContent .datatable table');
    if (!table) throw new Error('no table');
    tableCaptionRow.adapt(table);
  };

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {
          // The width does not matter here.
        }
        disconnect(): void {
          // Nothing is measured.
        }
      },
    );
    document.title = 'Talks - Codeforces';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('is settled when the table enters: a caption that repeats the page gives its row to the head', () => {
    document.body.innerHTML = `<div id="pageContent">${frame('Talks')}</div>`;
    enter();
    expect(captionOf(0)).toBe('repeat');
    expect(document.querySelector('.datatable')?.getAttribute('data-oc-table-tools')).toBe('head');
  });

  it('goes at once under a filter bar, which takes the tools with it so that its rows stay', () => {
    document.body.innerHTML = `<div id="pageContent">
      <div data-oc-filter-bar><div data-oc-filter-bar-tools></div></div>${frame('Talks')}</div>`;
    enter();
    expect(document.querySelector('.datatable')?.getAttribute('data-oc-table-tools')).toBe('bar');
    expect(document.querySelector('[data-oc-filter-bar-tools]')?.childElementCount).toBe(1);
    for (const part of document.querySelectorAll<HTMLElement>('.datatable')) tableShape.adapt(part);
    expect(document.querySelector('[data-oc-filter-bar-tools]')?.childElementCount).toBe(1);
  });

  it('keeps the name of a person whose submissions have no row', () => {
    document.title = 'Submissions - Codeforces';
    history.replaceState(null, '', '/submissions/Somebody');
    const captionWith = (row: string): string | null | undefined => {
      document.body.innerHTML = `<div id="pageContent">${frame('somebody submissions')}</div>`;
      document.querySelector('#pageContent table')?.insertAdjacentHTML('beforeend', row);
      for (const part of document.querySelectorAll<HTMLElement>('.datatable')) tableShape.adapt(part);
      return captionOf(0);
    };
    expect(captionWith('')).toBe('label');
    expect(captionWith('<tr><td><a href="/profile/somebody">somebody</a></td></tr>')).toBe('repeat');
    history.replaceState(null, '', '/');
  });

  it('waits when only a second table would make the caption the name of a section', () => {
    document.title = 'My talks - Codeforces';
    document.body.innerHTML = `<div id="pageContent">${frame('Old talks')}</div>`;
    enter();
    expect(captionOf(0)).toBeUndefined();
    document.querySelector('#pageContent')?.insertAdjacentHTML('beforeend', frame('New'));
    for (const part of document.querySelectorAll<HTMLElement>('.datatable')) tableShape.adapt(part);
    expect(captionOf(0)).toBe('label');
  });
});

describe('the words of the heads of a table that is still being parsed', () => {
  const heads = (): string[] => [...document.querySelectorAll('th')].map((head) => head.textContent.trim());
  const row = (index: number): HTMLElement => document.querySelector('table')!.rows[index]!;

  it('come with the first row under them, before its last row is read, and go with the look', () => {
    document.body.innerHTML = `<div id="pageContent"><div class="datatable"><div>Contest status</div><div>
      <table class="status-frame-datatable"><tr><th>#</th><th>Lang</th></tr><tr><td>1</td></tr></table></div></div></div>`;
    expect(row(0).matches(tableHeadWords.selector)).toBe(true);
    expect(row(1).matches(tableHeadWords.selector)).toBe(true);
    // The parser may still add heads to the first row.
    tableHeadWords.adapt(row(0));
    expect(heads()).toEqual(['#', 'Lang']);
    tableHeadWords.adapt(row(1));
    expect(heads()).toEqual(['#', 'Language']);
    tableShape.adapt(document.querySelector<HTMLElement>('.datatable')!);
    expect(heads()).toEqual(['#', 'Language']);
    tableHeadWords.revert?.(row(1));
    tableShape.revert?.(document.querySelector<HTMLElement>('.datatable')!);
    expect(heads()).toEqual(['#', 'Lang']);
  });
});
