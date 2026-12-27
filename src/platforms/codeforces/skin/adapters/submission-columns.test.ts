import { submissionColumns, submissionRows, submissionsOfOnePerson } from './submission-columns';

const row = (handle: string, language: string): string =>
  `<tr><td class="status-party-cell"><a class="rated-user">${handle}</a></td><td data-oc-col="lang"> ${language} </td></tr>`;

const adapted = (rows: string): HTMLElement => {
  document.body.innerHTML = `<table class="status-frame-datatable">${rows}</table>`;
  const table = document.querySelector<HTMLElement>('table')!;
  submissionColumns.adapt(table);
  return table;
};

it('gives a language its short name, and the full one as a tooltip', () => {
  const table = adapted(row('a', 'C++23 (GCC 14-64, msys2)') + row('a', 'PyPy 3-64'));
  const cells = [...table.querySelectorAll<HTMLElement>('[data-oc-col="lang"]')];
  expect(cells.map((cell) => cell.dataset.ocShortLanguage)).toEqual(['C++23', undefined]);
  expect(cells.map((cell) => cell.title)).toEqual(['C++23 (GCC 14-64, msys2)', '']);
});

it('marks a table only when every row names the same person', () => {
  const isMarked = (...handles: string[]): boolean =>
    adapted(handles.map((handle) => row(handle, 'Go')).join('')).hasAttribute('data-oc-one-person');
  expect([isMarked('a', 'a'), isMarked('a', 'b'), isMarked()]).toEqual([true, false, false]);
});

it('knows the page of one person by its address, before the rows are read', () => {
  const isOfOnePerson = (path: string): boolean | undefined =>
    submissionsOfOnePerson.matches?.(new URL(path, 'https://codeforces.com'));
  expect(
    ['/submissions/tourist', '/submissions/tourist/page/2', '/contest/1/status', '/problemset/status'].map(
      isOfOnePerson,
    ),
  ).toEqual([true, true, false, false]);
});

it('shows the handles again when a row names another person after all', () => {
  document.body.innerHTML = `<table class="status-frame-datatable">${row('a', 'Go')}${row('b', 'Go')}</table>`;
  const table = document.querySelector<HTMLElement>('table')!;
  submissionsOfOnePerson.adapt(table);
  submissionColumns.adapt(table);
  expect(table.hasAttribute('data-oc-one-person')).toBe(false);
});

it('takes everything back', () => {
  const table = adapted(row('a', 'C++23 (GCC 14-64, msys2)'));
  submissionColumns.revert?.(table);
  expect(table.outerHTML).not.toMatch(/data-oc-(?:short|one)|title=/);
});

describe('a row while the page is parsed', () => {
  const show = (rest: string): HTMLTableRowElement => {
    document.body.innerHTML = `<table class="status-frame-datatable"><tbody><tr><td class="status-small"><span class="format-time">Dec/19/2025 19:26</span></td><td data-oc-col="lang"> C++23 (GCC 14-64, msys2) </td>${rest}</tr></tbody></table>`;
    const last = document.querySelector<HTMLElement>(submissionRows.selector)!;
    submissionRows.adapt(last);
    return document.querySelector<HTMLTableRowElement>('tr')!;
  };

  it('gets its short language and date before the script of the site writes the date', () => {
    const row = show('<td>OK</td>');
    expect(row.querySelector<HTMLElement>('[data-oc-col="lang"]')?.dataset.ocShortLanguage).toBe('C++23');
    expect(row.cells[0]?.textContent).toMatch(/^Dec (?:19|20), 2025$/);
    expect(row.querySelector('.format-time')).toBeNull();
  });

  it('gets its short language also while the parser is inside that cell, and the whole name after it', () => {
    const row = show('');
    const language = row.querySelector<HTMLElement>('[data-oc-col="lang"]')!;
    expect(language.dataset.ocShortLanguage).toBe('C++23');
    language.textContent = 'C++23 (GCC 14';
    submissionRows.adapt(language);
    expect([language.dataset.ocShortLanguage, language.title]).toEqual(['C++23', 'C++23 (GCC 14']);
    language.textContent = 'C++23 (GCC 14-64, msys2)';
    row.insertAdjacentHTML('beforeend', '<td>OK</td>');
    submissionRows.adapt(row.querySelector<HTMLElement>(':scope > :last-child')!);
    expect([language.dataset.ocShortLanguage, language.title]).toEqual(['C++23', 'C++23 (GCC 14-64, msys2)']);
  });

  it('leaves a date in the last cell, which the parser may still be filling', () => {
    document.body.innerHTML =
      '<table class="status-frame-datatable"><tbody><tr><td><span class="format-time">Dec/19/2025 19:26</span></td></tr></tbody></table>';
    submissionRows.adapt(document.querySelector<HTMLElement>(submissionRows.selector)!);
    expect(document.querySelector('.format-time')).not.toBeNull();
    // Text after the date says that the parser has closed it, so it is short in the first paint of an unfinished row.
    document.querySelector('td')!.append(' ');
    submissionRows.adapt(document.querySelector<HTMLElement>(submissionRows.selector)!);
    expect(document.querySelector('.format-time')).toBeNull();
  });

  it('gives the date back to the site', () => {
    const row = show('<td>OK</td>');
    submissionRows.revert?.(row.querySelector<HTMLElement>(':scope > :last-child')!);
    expect(row.querySelector('.format-time')?.textContent).toBe('Dec/19/2025 19:26');
  });
});
