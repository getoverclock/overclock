import { FILTER_BAR_ATTRIBUTE, filterBarWithTable } from './aside-filter-bar';
import { SKIN_ADAPTERS } from './index';
import { SITE_BOUND_TABLE_TOOLS } from './table-shape';

const PAGE = `
<div id="body">
  <div id="sidebar">
    <div class="roundbox sidebox"><div class="caption titled">Filter Problems</div>
      <div><form action="" method="get">
        <div class="_FilterByTagsFrame_difficulty"><label>Difficulty: <span><input name="minDifficulty" value=""> <input name="maxDifficulty" value=""></span></label></div>
        <div class="_FilterByTagsFrame_button"><input type="submit" value="Apply"></div>
      </form></div>
    </div>
  </div>
  <div id="pageContent">
    <div class="oc oc-psbar"><div class="oc-segmented"><button type="button" aria-pressed="true">All</button></div><button class="oc-button">Random unsolved</button></div>
    <div class="datatable">
      <div class="lt">&nbsp;</div>
      <div style="padding: 4px 0 0 6px;position:relative;">
        Problems
        <i style="cursor: pointer;" class="icon-list userListMarker"></i>
        <div style="position:absolute;right:0.25em;top:0.35em;">
          <span class="rowCount"></span>
          <img class="closed" src="data:,">
          <span class="filter" style="display:none;"><img class="opened" src="data:,"><input></span>
        </div>
      </div>
      <div style="background-color: white;position:relative;">
        <table class="problems"><tr><th>#</th><th>Name</th></tr><tr><td class="id">1A</td><td>Theatre Square</td></tr></table>
      </div>
    </div>
  </div>
</div>
<div id="pageContent2">
  <div style="position: relative; height: 2em;" class="action-link"><div style="position: absolute; right: 0;"><a href="/groups/create">Create group</a></div></div>
  <div class="datatable">
    <div style="position:relative;">Available groups<div style="position:absolute;"><img class="closed" src="data:,"><span class="filter"><img class="opened" src="data:,"><input></span></div></div>
    <div><table><tr><th>Group name</th></tr><tr><td>A</td></tr></table></div>
  </div>
</div>`;

describe('site-bound table tools', () => {
  it('keep every ancestor Codeforces gave them after every skin adapter ran, so its scripts still find them', () => {
    document.documentElement.setAttribute('data-oc-ds', 'overclock');
    document.body.innerHTML = PAGE;
    const selector = SITE_BOUND_TABLE_TOOLS.join(', ');
    const bound = [...document.querySelectorAll(selector)];
    expect(bound.length).toBe(10);
    const ancestors = (node: Element): Element[] => {
      const chain: Element[] = [];
      for (let up = node.parentElement; up; up = up.parentElement) chain.push(up);
      return chain;
    };
    const before = new Map(bound.map((node) => [node, ancestors(node)]));
    for (const adapter of SKIN_ADAPTERS)
      for (const element of document.querySelectorAll<HTMLElement>(adapter.selector)) {
        try {
          adapter.adapt(element);
        } catch {
          // An adapter that needs a real layout or browser API is not under test here.
        }
      }
    const moved = bound.filter((node) => {
      const chain = ancestors(node);
      const was = before.get(node) ?? [];
      return chain.length !== was.length || chain.some((up, index) => up !== was[index]);
    });
    expect(moved.map((node) => node.outerHTML.slice(0, 60))).toEqual([]);
    expect(document.querySelectorAll('[data-oc-filter-bar-tools] .oc-table-search').length).toBeGreaterThan(0);
  });
});

/** A filter form in the frame that Codeforces gives it, and the selectors its scripts use for it on the saved pages. */
const FORMS: readonly { name: string; aside?: string; above?: string; bound: readonly string[] }[] = [
  {
    name: 'problemset',
    aside: `<div class="roundbox sidebox _FilterByTagsFrame_main borderTopRound"><div class="caption titled">Filter Problems</div>
      <div class="roundbox _FilterByTagsFrame_tagBoxPrototype"><span class="_FilterByTagsFrame_tagBoxItem" data-name="" title=""></span></div>
      <div style="padding: 0.5em;"><form action="" method="get">
        <div class="_FilterByTagsFrame_difficulty"><label>Difficulty: <span><input name="minDifficulty" value=""> <input name="maxDifficulty" value=""></span></label></div>
        <div class="_FilterByTagsFrame_tagBoxes"><div class="roundbox _FilterByTagsFrame_tagBox"><span class="_FilterByTagsFrame_tagBoxItem" data-name="greedy" title="Greedy">greedy <img src="data:,"></span></div></div>
        <div class="_FilterByTagsFrame_addTag smaller"><label class="_FilterByTagsFrame_addTagLabel"><select><option value=""></option></select></label><a class="_FilterByTagsFrame_addTagLink" href="#">Add tag</a></div>
        <div class="_FilterByTagsFrame_button"><input type="submit" value="Apply"></div>
      </form></div></div>`,
    bound: [
      '._FilterByTagsFrame_main form',
      '._FilterByTagsFrame_tagBox img',
      '._FilterByTagsFrame_tagBox ._FilterByTagsFrame_tagBoxItem',
      '._FilterByTagsFrame_addTagLink',
      '._FilterByTagsFrame_addTagLabel',
      '._FilterByTagsFrame_addTag select',
      '._FilterByTagsFrame_tagBoxPrototype',
      '._FilterByTagsFrame_tagBoxes',
      "._FilterByTagsFrame_difficulty input[name='minDifficulty']",
      "._FilterByTagsFrame_difficulty input[name='maxDifficulty']",
    ],
  },
  {
    name: 'past contests',
    aside: `<div class="roundbox sidebox"><div class="caption titled">Filter contests</div><form method="GET" id="past-contests-filter-form">
      <div class="setting-name"><label for="filterTypes">Contest type:</label></div><div class="setting-value"><select id="filterTypes" multiple name="filterTypes" class="filterTypes"></select></div>
      <div class="setting-name"><label for="filterRated">Rated:</label></div><div class="setting-value"><select id="filterRated" name="filterRated" class="filterRated"><option value="">Any</option></select></div>
      <div align="center"><input type="submit" value="Filter"></div></form></div>`,
    bound: ['.filterTypes', '.filterRated, .filterTried'],
  },
  {
    name: 'gyms',
    aside: `<div class="roundbox sidebox"><div class="caption titled">Filter</div><form method="GET" id="gym-filter-form">
      <div class="setting-name"><label>Contest type:</label></div><div class="setting-value"><select name="filterContestType"><option value="">Any</option></select></div>
      <div class="setting-name icpc-region" style="display: none;"><label>ICPC region:</label></div><div class="setting-value icpc-region" style="display: none;"><select name="filterIcpcRegion"><option value="">Any</option></select></div>
      <div align="center"><input type="submit" value="Filter"></div></form></div>`,
    bound: [
      '#gym-filter-form',
      '#gym-filter-form select',
      'select[name=filterContestType]',
      'div.icpc-region',
      'select[name=filterIcpcRegion]',
    ],
  },
  {
    name: 'status',
    aside: `<div class="roundbox sidebox"><div class="caption titled">Status filter</div><form method="post" action="" class="status-filter"><input type="hidden" class="action" name="action" value="setupSubmissionFilter">
      <div class="status-filter-box-content"><div class="status-filter-form-part"><div class="setting-name"><label for="verdictName">Verdict:</label></div><div><select class="setting-value" name="verdictName" id="verdictName"><option value="anyVerdict">any</option></select></div></div></div>
      <div><input type="submit" value="Apply"><input type="button" class="reset-button" value="Reset"></div></form></div>`,
    bound: ['.status-filter .reset-button', 'form.status-filter input.action', 'form.status-filter'],
  },
  {
    name: 'switches of the problemset status',
    above: `<form method="get" class="friendsEnabledSwitch"><label><input name="friends" type="checkbox"> friends only</label></form><form method="get" class="myEnabledSwitch"><label><input name="my" type="checkbox"> my only</label></form>`,
    bound: ['input[name=friends]', 'form.friendsEnabledSwitch', 'input[name=my]', 'form.myEnabledSwitch'],
  },
  {
    name: 'switch of the standings',
    above: `<form method="post" class="toggle-show-unofficial"><input name="showUnofficial" id="showUnofficial" type="checkbox"><label for="showUnofficial">show unofficial</label></form>`,
    bound: [".toggle-show-unofficial input[name='showUnofficial']", '.toggle-show-unofficial'],
  },
  {
    name: 'contests of a person',
    above: `<div><form method="get" id="typeSelectForm"><label><select name="type"><option value="rated">Only rated</option></select></label></form></div>`,
    bound: ['#typeSelectForm select', '#typeSelectForm'],
  },
];

describe('site-bound filter forms', () => {
  // The scripts of the site run once the page is parsed, after the bar was built with its table.
  it.each(FORMS)('are where the scripts of the site look for them in the bar: $name', ({ aside, above, bound }) => {
    document.documentElement.setAttribute('data-oc-ds', 'overclock');
    document.body.innerHTML = `<div id="body"><div id="sidebar">${aside ?? ''}</div><div id="pageContent">${above ?? ''}<div class="contests-table"><div class="datatable"><table></table></div></div></div></div>`;
    const found = (): Element[][] => bound.map((selector) => [...document.querySelectorAll(selector)]);
    const before = found();
    expect(before.every((nodes) => nodes.length > 0)).toBe(true);
    filterBarWithTable.adapt(document.querySelector<HTMLElement>('.datatable')!);
    expect(document.querySelector(`[${FILTER_BAR_ATTRIBUTE}] form`)).not.toBeNull();
    expect(found()).toEqual(before);
  });
});
