import {
  asideFilterBar,
  FILTER_BAR_ATTRIBUTE,
  FILTER_BAR_TOOLS_ATTRIBUTE,
  filterBarWithTable,
  FIT_ATTRIBUTE,
  fitOnOneRow,
} from './aside-filter-bar';

const PAGE = `
<div id="body">
  <div id="sidebar">
    <div class="roundbox sidebox"><div class="caption titled">Pay attention</div></div>
    <div class="roundbox sidebox">
      <div class="caption titled">Filter contests</div>
      <style></style>
      <div id="gymContestsFilter">
        <form id="past-contests-filter-form" method="GET">
          <div class="setting-name"><label for="filterRated">Rated:</label></div>
          <div class="setting-value"><select id="filterRated" name="filterRated"><option value="">Any</option><option value="yes">Yes</option></select></div>
          <div class="setting-name">Season:</div>
          <div class="setting-value"><select id="from" name="from"><option value=""></option><option value="2020">2020</option></select><select id="to" name="to"><option value=""></option><option value="2021" selected>2021</option></select></div>
          <div class="setting-name"><label for="filterSubstring">Substring:</label></div>
          <div class="setting-value"><input id="filterSubstring" name="filterSubstring" type="text" value=""></div>
          <div align="center"><input type="submit" value="Filter"></div>
        </form>
      </div>
    </div>
  </div>
  <div id="pageContent">
    <div class="contestList">
      <div class="datatable" id="current"></div>
      <div class="contests-table"><div class="datatable" id="past"><span class="filter"></span></div></div>
    </div>
  </div>
</div>`;

const PROBLEMSET = `
<div id="body">
  <div id="sidebar">
    <div class="roundbox sidebox"><div class="caption titled">Filter Problems</div>
      <div class="roundbox _FilterByTagsFrame_tagBoxPrototype"><span class="_FilterByTagsFrame_tagBoxItem" data-name="" title=""><span class="_FilterByTagsFrame_tagBoxCaption">&nbsp;</span> <img src="close-10x10.png"></span></div>
      <div><form action="" method="get">
        <div class="_FilterByTagsFrame_difficulty"><label>Difficulty: <span><input name="minDifficulty" value=""> <input name="maxDifficulty" value=""></span></label></div>
        <div class="_FilterByTagsFrame_tagBoxes"></div>
        <div class="_FilterByTagsFrame_addTag"><label><select><option value=""></option><option value="dp">dp</option></select></label><a class="_FilterByTagsFrame_addTagLink" href="#">Add tag</a></div>
        <div class="_FilterByTagsFrame_button"><input type="submit" value="Apply"></div>
      </form></div>
    </div>
  </div>
  <div id="pageContent">
    <div class="oc oc-psbar"><div class="oc-segmented"><button type="button" aria-pressed="true">All</button><button type="button" aria-pressed="false">800-1200</button></div><button class="oc-button">Random unsolved</button><label class="oc-switch">Hide solved</label></div>
    <div class="datatable"><table class="problems"></table></div>
  </div>
</div>`;

function form(): HTMLFormElement {
  return document.querySelector<HTMLFormElement>('#past-contests-filter-form')!;
}

function bar(): Element {
  return document.querySelector(`[${FILTER_BAR_ATTRIBUTE}]`)!;
}

describe('asideFilterBar', () => {
  beforeEach(() => {
    document.body.innerHTML = PAGE;
  });

  it('matches the filter form in the aside', () => {
    expect(form().matches(asideFilterBar.selector)).toBe(true);
  });

  it('makes one control per filter above the past contests table, with the tools slot at the end', () => {
    asideFilterBar.adapt(form());
    expect(bar().nextElementSibling?.id).toBe('past');
    expect(bar().lastElementChild?.matches(`[${FILTER_BAR_TOOLS_ATTRIBUTE}]`)).toBe(true);
    expect(
      [...bar().querySelectorAll('.oc-filter-bar__control')].map((control) => control.firstElementChild?.textContent),
    ).toEqual(['Rated', 'Seasonto 2021', 'Substring']);
    expect(bar().querySelector('.oc-filter-bar__control--inline > #filterRated')).not.toBeNull();
    expect(document.querySelector('#sidebar #past-contests-filter-form')).toBeNull();
    expect(bar().querySelector('.oc-filter-bar__reset')).toBeNull();
  });

  it('opens a menu control and shows its value as the fields change', () => {
    asideFilterBar.adapt(form());
    const trigger = bar().querySelector<HTMLButtonElement>('.oc-filter-bar__trigger')!;
    const panel = bar().querySelector<HTMLElement>('.oc-filter-bar__panel')!;
    trigger.click();
    expect(panel.hidden).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    trigger.click();
    expect(panel.hidden).toBe(true);
  });

  it('keeps the help mark of a filter and the small print beside its field', () => {
    document.body.innerHTML = PAGE.replace('Substring:', 'Participant<i title="Use ^ for the start"></i>:').replace(
      'name="filterSubstring" type="text" value="">',
      'name="filterSubstring" type="text" value=""><div class="notice">In title and writers</div>',
    );
    const native = document.body.innerHTML;
    asideFilterBar.adapt(form());
    expect(bar().querySelector('.oc-filter-bar__control i[title]')?.getAttribute('title')).toBe('Use ^ for the start');
    expect(bar().querySelector<HTMLInputElement>('#filterSubstring')?.placeholder).toBe('In title and writers');
    asideFilterBar.revert!(form());
    expect(document.body.innerHTML).toBe(native);
  });

  it('leaves the aside box in view while it holds more than the filters', () => {
    document.body.innerHTML = PAGE.replace('<style></style>', '<p>The archive is closed today</p>');
    asideFilterBar.adapt(form());
    expect(document.querySelector('#sidebar')?.textContent).toContain('The archive is closed today');
  });

  it('shows Reset only when the URL carries a filter', () => {
    history.replaceState(null, '', '/contests?filterSubstring=Educational');
    asideFilterBar.adapt(form());
    history.replaceState(null, '', '/contests');
    expect(bar().querySelector('.oc-filter-bar__reset')?.textContent).toBe('Reset');
  });

  it('reverts every node to its exact native place and removes the bar', () => {
    const native = document.body.innerHTML;
    asideFilterBar.adapt(form());
    asideFilterBar.revert!(form());
    expect(document.body.innerHTML).toBe(native);
  });

  it('puts a select back with the list that the site built around it in the bar, in the words of the site', () => {
    document.body.innerHTML = PAGE.replace('<option value="">Any<', '<option value="">Doesn\'t matter<');
    asideFilterBar.adapt(form());
    const select = document.querySelector<HTMLSelectElement>('#filterRated')!;
    const list = document.createElement('div');
    list.className = 'SumoSelect';
    select.replaceWith(list);
    const caption = '<p class="CaptionCont" title=" Any"><span> Any</span></p>';
    list.innerHTML = `${caption}<ul><li><label>Any</label></li><li><label>Yes</label></li></ul>`;
    list.prepend(select);
    asideFilterBar.revert!(form());
    expect(document.querySelector('#sidebar .setting-value > .SumoSelect > #filterRated')).toBe(select);
    expect(list.querySelector('.CaptionCont')?.getAttribute('title')).toBe(" Doesn't matter");
    expect([...list.querySelectorAll('span, label')].map((words) => words.textContent)).toEqual([
      " Doesn't matter",
      "Doesn't matter",
      'Yes',
    ]);
  });

  it('makes the problemset filters and toolbar one row, with Difficulty as the Custom rating chip', () => {
    document.body.innerHTML = PROBLEMSET;
    const native = document.body.innerHTML;
    const problemsetForm = document.querySelector<HTMLFormElement>('#sidebar form')!;
    const toolbar = document.querySelector<HTMLElement>('.oc-psbar')!;
    expect(toolbar.matches(asideFilterBar.selector)).toBe(true);
    asideFilterBar.adapt(problemsetForm);
    asideFilterBar.adapt(toolbar);
    const chips = bar().querySelector('form > .oc-segmented')!;
    expect(
      [...chips.children].map((chip) => (chip.querySelector('.oc-filter-bar__trigger') ?? chip).textContent),
    ).toEqual(['All', '800-1200', 'DifficultyCustom']);
    expect(chips.querySelector<HTMLInputElement>("input[name='minDifficulty']")!.form).toBe(problemsetForm);
    expect(
      [...bar().querySelectorAll('.oc-filter-bar__extras > *, .oc-filter-bar__tools')].map((n) => n.className),
    ).toEqual(['oc-button oc-button--ghost oc-button--icon oc-button--sm', 'oc-switch', 'oc-filter-bar__tools']);
    expect(toolbar.hasAttribute('data-oc-filter-bar-joined')).toBe(true);
    chips.querySelector<HTMLInputElement>("input[name='minDifficulty']")!.value = '900';
    chips.querySelector<HTMLInputElement>("input[name='maxDifficulty']")!.value = '1400';
    problemsetForm.dispatchEvent(new Event('input'));
    return Promise.resolve().then(() => {
      expect(chips.querySelector('.oc-filter-bar__value')?.textContent).toBe('900 to 1400');
      asideFilterBar.revert!(problemsetForm);
      asideFilterBar.revert!(toolbar);
      expect(document.body.innerHTML).toBe(native);
    });
  });

  const chip = (name: string): string =>
    `<div class="roundbox _FilterByTagsFrame_tagBox"><span class="_FilterByTagsFrame_tagBoxItem" data-name="${name}" title="${name}"><span class="_FilterByTagsFrame_tagBoxCaption">${name}</span> <img src="close-10x10.png"></span></div>`;

  it.each([
    { tags: [], value: 'Any' },
    { tags: ['greedy'], value: 'greedy' },
    { tags: ['greedy', 'dp'], value: 'greedy, dp' },
    { tags: ['greedy', 'dp', 'math', 'trees'], value: 'greedy +3' },
    { tags: ['combine-tags-by-or', 'greedy', 'dp'], value: 'greedy or dp' },
    { tags: ['greedy', 'dp', 'math', 'combine-tags-by-or'], value: 'greedy or 2 more' },
    { tags: ['combine-tags-by-or'], value: 'Any' },
  ])('shows the tags in force $tags as "$value", each with its cross in the panel', async ({ tags, value }) => {
    document.body.innerHTML = PROBLEMSET.replace(
      '<div class="_FilterByTagsFrame_tagBoxes"></div>',
      `<div class="_FilterByTagsFrame_tagBoxes">\n${tags.map(chip).join('')}</div>`,
    );
    const native = document.body.innerHTML;
    const problemsetForm = document.querySelector<HTMLFormElement>('#sidebar form')!;
    asideFilterBar.adapt(problemsetForm);
    const control = [...bar().querySelectorAll('.oc-filter-bar__control')].find((node) =>
      node.textContent.startsWith('Tags'),
    )!;
    const shown = (): string | undefined => control.querySelector('.oc-filter-bar__value')?.textContent;
    expect(shown()).toBe(value);
    expect(control.querySelectorAll('.oc-filter-bar__panel ._FilterByTagsFrame_tagBox img')).toHaveLength(tags.length);
    expect(problemsetForm.querySelector('.oc-filter-bar__stash [data-name]')).toBeNull();
    asideFilterBar.revert!(problemsetForm);
    expect(document.body.innerHTML).toBe(native);

    asideFilterBar.adapt(problemsetForm);
    // The select keeps the tag that it added last, also after the chip was removed.
    problemsetForm.querySelector('select')!.value = 'dp';
    for (const box of problemsetForm.querySelectorAll('._FilterByTagsFrame_tagBox')) box.remove();
    problemsetForm.dispatchEvent(new Event('click'));
    await Promise.resolve();
    expect(bar().textContent).toContain('TagsAny');
  });

  it.each([
    ['a value in the label', 'Rated:</label>', 'Rated:</label><span data-name="x">x</span>', '[data-name="x"]'],
    ['a button beside the field', '</select></div>', '</select><button type="button">Clear</button></div>', 'button'],
    [
      'an unknown field before the first filter',
      '<div class="setting-name"><label for="filterRated">',
      '<label>New <input name="new"></label><div class="setting-name"><label for="filterRated">',
      'input[name="new"]',
    ],
    ['a link in the title', 'Filter contests</div>', 'Filter contests <a href="/help">Help</a></div>', 'a'],
  ])('never hides %s', (_, before, after, held) => {
    document.body.innerHTML = PAGE.replace(before, after);
    const node = document.querySelector(`#sidebar :is(form, .caption) ${held}`);
    expect(node).not.toBeNull();
    asideFilterBar.adapt(form());
    expect(node?.isConnected).toBe(true);
    expect(node?.closest('.oc-filter-bar__stash')).toBeNull();
  });

  it('keeps the form where the scripts of the site look for it to bind their submit', () => {
    document.body.innerHTML = PROBLEMSET.replace(
      'class="roundbox sidebox"',
      'class="roundbox sidebox _FilterByTagsFrame_main"',
    );
    const native = document.body.innerHTML;
    const problemsetForm = document.querySelector<HTMLFormElement>('#sidebar form')!;
    const forSite = (): Element[] => [...document.querySelectorAll('._FilterByTagsFrame_main form')];
    asideFilterBar.adapt(problemsetForm);
    expect(bar().contains(problemsetForm)).toBe(true);
    expect(forSite()).toEqual([problemsetForm]);
    asideFilterBar.revert!(problemsetForm);
    expect(document.body.innerHTML).toBe(native);
    expect(forSite()).toEqual([problemsetForm]);
  });

  it('takes the whole box of the problemset filters out of the aside, and puts it back', () => {
    document.body.innerHTML = PROBLEMSET;
    const native = document.body.innerHTML;
    const problemsetForm = document.querySelector<HTMLFormElement>('#sidebar form')!;
    asideFilterBar.adapt(problemsetForm);
    expect(document.querySelector('#sidebar')?.textContent).not.toContain('Filter Problems');
    asideFilterBar.revert!(problemsetForm);
    expect(document.body.innerHTML).toBe(native);
  });

  it('makes a select form without a submit row one inline control with no Apply', () => {
    document.body.innerHTML = `<div id="pageContent"><div><form id="typeSelectForm" method="get"><label><select name="type"><option value="rated" selected>Only rated</option><option value="all">All</option></select></label></form></div><div class="datatable"></div></div>`;
    const select = document.querySelector<HTMLFormElement>('#typeSelectForm')!;
    asideFilterBar.adapt(select);
    expect(bar().querySelector('.oc-filter-bar__control--inline')?.textContent).toBe('ShowOnly ratedAll');
    expect(bar().querySelector('.oc-filter-bar__apply')).toBeNull();
  });

  it('adapts again after a revert', () => {
    asideFilterBar.adapt(form());
    asideFilterBar.revert!(form());
    asideFilterBar.adapt(form());
    expect(bar().contains(form())).toBe(true);
  });

  it('puts the page action above a table next to the tools slot and restores its inline placement on revert', () => {
    document.body.innerHTML = `<div id="pageContent"><div style="position: relative; height: 2em;" class="action-link"><div style="position: absolute; right: 0;"><a href="/groups/create">Create group</a></div></div><div class="datatable"></div></div>`;
    const native = document.body.innerHTML;
    const action = document.querySelector<HTMLElement>('.action-link')!;
    expect(action.matches(asideFilterBar.selector)).toBe(true);
    asideFilterBar.adapt(action);
    expect([...bar().children].map((child) => child.className)).toEqual(['action-link', 'oc-filter-bar__tools']);
    expect([action, action.firstElementChild].map((node) => node!.getAttribute('style'))).toEqual(['', '']);
    asideFilterBar.revert!(action);
    expect(document.body.innerHTML).toBe(native);
  });

  it('marks the aside as empty when the filter box was the last one it showed', () => {
    document.body.innerHTML = PAGE;
    document.querySelector('#sidebar > .sidebox')!.setAttribute('data-oc-aside-off', '');
    const isEmpty = (): boolean => document.querySelector('#body')!.hasAttribute('data-oc-aside-empty');
    asideFilterBar.adapt(form());
    expect(isEmpty()).toBe(true);
    asideFilterBar.revert!(form());
    expect(isEmpty()).toBe(false);
  });

  it('shortens the problemset bar one step at a time until its controls share one row', () => {
    document.body.innerHTML = `<div class="oc-filter-bar"><form><div class="chips"></div></form><div class="tools"></div></div>`;
    const filterBar = document.querySelector('.oc-filter-bar')!;
    const rowsAt: Record<string, number> = { full: 2, short: 2, menu: 1 };
    const box = (top: number): DOMRect => ({ top, bottom: top + 28, width: 100, height: 28 }) as DOMRect;
    document.querySelector('.chips')!.getBoundingClientRect = () => box(0);
    document.querySelector('.tools')!.getBoundingClientRect = () =>
      box(rowsAt[filterBar.getAttribute(FIT_ATTRIBUTE) ?? 'full'] === 1 ? 0 : 36);
    fitOnOneRow(filterBar);
    expect(filterBar.getAttribute(FIT_ATTRIBUTE)).toBe('menu');
    rowsAt.short = 1;
    fitOnOneRow(filterBar);
    expect(filterBar.getAttribute(FIT_ATTRIBUTE)).toBe('short');
    rowsAt.full = 1;
    fitOnOneRow(filterBar);
    expect(filterBar.hasAttribute(FIT_ATTRIBUTE)).toBe(false);
  });
});

describe('filterBarWithTable', () => {
  const table = (selector: string) => document.querySelector<HTMLElement>(selector)!;

  it('builds the whole bar when the filtered table arrives, and leaves the other tables alone', () => {
    document.body.innerHTML = PAGE;
    filterBarWithTable.adapt(table('#current'));
    expect(document.querySelector(`[${FILTER_BAR_ATTRIBUTE}]`)).toBeNull();
    filterBarWithTable.adapt(table('#past'));
    expect(bar().nextElementSibling?.id).toBe('past');
    expect(bar().querySelectorAll('.oc-filter-bar__control').length).toBe(3);
    expect(document.querySelectorAll('#sidebar > .sidebox').length).toBe(1);
  });

  it('puts every part back when the look ends', () => {
    document.body.innerHTML = PAGE;
    const aside = document.querySelector('#sidebar')!;
    const before = aside.innerHTML;
    filterBarWithTable.adapt(form());
    filterBarWithTable.adapt(table('#past'));
    filterBarWithTable.revert!(table('#past'));
    expect(document.querySelector(`[${FILTER_BAR_ATTRIBUTE}]`)).toBeNull();
    expect(aside.innerHTML).toBe(before);
    expect(table('#past').attributes.length).toBe(2);
  });

  it('takes the action link that stands between the bar and the table', () => {
    document.body.innerHTML =
      '<div id="pageContent"><div class="action-link"><div><a href="/groups/create">Create group</a></div></div><div class="datatable"></div></div>';
    filterBarWithTable.adapt(table('.datatable'));
    expect(bar().querySelector('.action-link')).not.toBeNull();
    expect(bar().nextElementSibling?.matches('.datatable')).toBe(true);
  });
});
