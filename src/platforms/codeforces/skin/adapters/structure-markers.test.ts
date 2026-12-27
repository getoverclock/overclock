import { CHILD_MARKERS, childMarkers, TAB_ROW_ATTRIBUTE, tabRowLayout } from './structure-markers';

function adaptAll(adapter: typeof tabRowLayout): void {
  for (const element of document.querySelectorAll<HTMLElement>(adapter.selector)) adapter.adapt(element);
}

const post = (body: string): string =>
  `<div class="topic"><div class="content"><div class="ttypography">${body}</div></div></div>`;

beforeEach(() => {
  for (const name of document.body.getAttributeNames()) document.body.removeAttribute(name);
  document.body.replaceChildren();
});

describe('tabRowLayout', () => {
  it('marks #pageContent with a tab row', () => {
    document.body.innerHTML =
      '<div id="sidebar"></div><div id="pageContent"><div class="second-level-menu"></div></div>';
    adaptAll(tabRowLayout);
    expect(document.querySelector('#pageContent')?.hasAttribute(TAB_ROW_ATTRIBUTE)).toBe(true);
  });

  it('ignores a tab row nested deeper in the page', () => {
    document.body.innerHTML = '<div id="pageContent"><div><div class="second-level-menu"></div></div></div>';
    adaptAll(tabRowLayout);
    expect(document.querySelector('#pageContent')?.hasAttribute(TAB_ROW_ATTRIBUTE)).toBe(false);
  });
});

describe('childMarkers', () => {
  it('marks a table wrapper with an attribute, so it keeps having no class', () => {
    document.body.innerHTML = '<div class="datatable"><div class="title">x</div><div><table></table></div></div>';
    adaptAll(childMarkers);
    const wrapper = document.querySelector('.datatable > div:last-child');
    expect(wrapper?.hasAttribute('data-oc-table-holder')).toBe(true);
    expect(wrapper?.hasAttribute('class')).toBe(false);
  });

  it('takes "Hide solved" for a duplicate only where the toolbar has the same switch', () => {
    const box =
      '<div id="sidebar"><div class="roundbox"><div class="smaller"><input id="change-hide-solved-status"></div></div></div>';
    const isDuplicate = (path: string): boolean => {
      history.replaceState(null, '', path);
      document.body.innerHTML = box;
      adaptAll(childMarkers);
      return document.querySelector('.smaller')!.hasAttribute('data-oc-duplicate-of');
    };
    expect(['/problemset', '/problemset/page/2'].map(isDuplicate)).toEqual([true, true]);
    expect(['/problemset/standings', '/problemset/submit'].map(isDuplicate)).toEqual([false, false]);
    history.replaceState(null, '', '/');
  });

  it('marks the box and the page of a signed out form, and no other box of a page', () => {
    document.body.innerHTML =
      '<div id="pageContent"><div class="page"><div class="roundbox box" style="width: 30em;margin: 2em auto;"><form></form></div></div>' +
      '<div class="other"><div class="roundbox"><form></form></div></div></div>';
    adaptAll(childMarkers);
    const marked = (name: string): string[] =>
      [...document.querySelectorAll(`[${name}]`)].map((node) => node.className);
    expect(marked('data-oc-account-box')).toEqual(['roundbox box']);
    expect(marked('data-oc-account-page')).toEqual(['page']);
  });

  it('tells the difficulty box from the tag list box', () => {
    document.body.innerHTML =
      '<div id="sidebar"><div class="roundbox a"><div class="tag-box" title="Сложность">*800</div></div>' +
      '<div class="roundbox b"><div class="tag-box" title="*special">*special</div></div></div>';
    adaptAll(childMarkers);
    expect(document.querySelector('.a')?.hasAttribute('data-oc-difficulty-box')).toBe(true);
    expect(document.querySelector('.b')?.hasAttribute('data-oc-tag-list-box')).toBe(true);
    expect(document.querySelector('.b')?.hasAttribute('data-oc-difficulty-box')).toBe(false);
  });

  it('marks an element by its inline style once, so rules select the marker above their subject', () => {
    document.body.innerHTML =
      '<table class="problems"><tr><td><div style="float: right; font-size: 1.1rem"><a>dp</a></div></td></tr></table>' +
      '<div class="usertalks"><table><tr><td><div style="margin: 1em 0">sent</div><div>other</div></td></tr></table></div>';
    adaptAll(childMarkers);
    const tags = document.querySelector('td > div');
    expect(tags?.hasAttribute('data-oc-row-tags')).toBe(true);
    tags?.setAttribute('style', 'float: right; display: none');
    expect(document.querySelector('[data-oc-row-tags]')).toBe(tags);
    expect(document.querySelectorAll('[data-oc-talk-status]')).toHaveLength(1);
  });

  it.each([
    ['data-oc-recent-action', '<div id="pageContent"><div style="margin:3em 1em" id="m"></div></div>'],
    ['data-oc-row-tags', '<table class="problems"><tr><td><div style="float: right" id="m"></div></td></tr></table>'],
    [
      'data-oc-limits-row',
      '<table class="problems"><tr><td class="id"></td><td><div style="position: relative" id="m"></div></td></tr></table>',
    ],
    [
      'data-oc-contest-heading',
      '<div id="pageContent"><div style="text-align:center" id="m"><div class="contest-name"></div></div></div>',
    ],
    ['data-oc-standings-note', '<div id="pageContent"><div style="text-align:right;color:gray" id="m"></div></div>'],
    [
      'data-oc-button-row',
      '<div class="topic"><div class="ttypography"><p style="text-align: center" id="m"><a style="padding: 1em">Go</a></p></div></div>',
    ],
    ['data-oc-button-row', post('<center id="m"><a style="padding: 1em">Go</a></center>')],
    [
      'data-oc-button-label',
      post('<a style="background-color: green; padding: 1em"><span style="font-size: 30px" id="m">Go</span></a>'),
    ],
    ['data-oc-lead-float', post('<p id="m"><img style="float: right;width: 33.0%;"></p><p>Text</p>')],
    [
      'data-oc-inline-setting',
      '<div id="sidebar"><div class="setting-name" style="display: inline" id="m"></div></div>',
    ],
    ['data-oc-check-row', '<form id="gym-filter-form"><div style="position: relative" id="m"></div></form>'],
    [
      'data-oc-comment-head',
      '<table class="comment-table"><tr><td class="info"><div style="padding:0.5em" id="m"></div></td></tr></table>',
    ],
    ['data-oc-tag-item', '<span style="padding: 0 0.35em" id="m"><a class="tag">dp</a></span>'],
    [
      'data-oc-talk-status',
      '<div class="usertalks"><table><tr><td><div style="margin: 1em 0" id="m"></div></td></tr></table></div>',
    ],
    [
      'data-oc-sidebar-notice',
      '<div class="sidebox"><div style="text-align:center;border-bottom:1px" id="m"></div></div>',
    ],
  ])(
    'sets %s on the element its kit rules select, because those rules no longer test the inline style',
    (name, html) => {
      document.body.innerHTML = html;
      adaptAll(childMarkers);
      expect(document.querySelector(`[${name}]`)).toBe(document.querySelector('#m'));
    },
  );

  it.each([
    ['a centred row of plain links', '<center><a href="/a">One</a> <a href="/b">Two</a></center>'],
    ['a highlighted word with an emphasis in it', '<p><span style="background-color: yellow"><b>word</b></span></p>'],
    ['a floated picture after the first paragraph', '<p>Text</p><p><img style="float: right"></p>'],
    ['a first picture that does not float', '<p><img width="300"></p>'],
  ])('leaves %s in a post unmarked', (_case, body) => {
    document.body.innerHTML = post(body);
    adaptAll(childMarkers);
    expect(document.querySelector('[data-oc-button-row], [data-oc-button-label], [data-oc-lead-float]')).toBeNull();
  });

  it('leaves a comment under the post unmarked, because comments keep their own look', () => {
    document.body.innerHTML =
      '<div class="topic"><div class="content"></div><div class="comments"><div class="ttypography">' +
      '<p><img align="right"></p><center><a style="padding: 1em">Go</a></center></div></div></div>';
    adaptAll(childMarkers);
    expect(document.querySelector('[data-oc-button-row], [data-oc-lead-float]')).toBeNull();
  });

  it('marks a first paragraph with a floated picture and text too: a known limit, it loses its bottom margin', () => {
    document.body.innerHTML = post('<p id="m"><img align="left">Some text</p>');
    adaptAll(childMarkers);
    expect(document.querySelector('#m')?.hasAttribute('data-oc-lead-float')).toBe(true);
  });

  it('marks the star of a group row, and no star of another table', () => {
    const star = '<td><span><img class="toggle-favourite"></span></td>';
    document.body.innerHTML =
      `<table><tr id="group"><td><div><a class="groupName">G</a></div></td>${star}</tr>` +
      `<tr id="other"><td>Post</td>${star}</tr></table>`;
    adaptAll(childMarkers);
    expect(document.querySelector('#group span')?.hasAttribute('data-oc-group-star')).toBe(true);
    expect(document.querySelector('#other span')?.hasAttribute('data-oc-group-star')).toBe(false);
  });

  it('marks the Lists page by its "Create new list" action, and no other page with an action link', () => {
    const page = (address: string): string =>
      `<div id="pageContent"><div class="action-link"><div><a href="${address}">New</a></div></div><div></div></div>`;
    document.body.innerHTML = page('/lists/new');
    adaptAll(childMarkers);
    expect(document.querySelector('#pageContent')?.hasAttribute('data-oc-lists-page')).toBe(true);
    document.body.innerHTML = page('/groups/new');
    adaptAll(childMarkers);
    expect(document.querySelector('#pageContent')?.hasAttribute('data-oc-lists-page')).toBe(false);
  });

  it('marks a box without a class under a post, and not the text of the post', () => {
    document.body.innerHTML = '<div class="topic"><div class="content"><div>x</div></div><div id="files"></div></div>';
    adaptAll(childMarkers);
    expect([...document.querySelectorAll('[data-oc-attached]')].map((box) => box.id)).toEqual(['files']);
  });
});

describe('structure markers', () => {
  it('are data-oc attributes, never oc- classes, because the contrast guard skips everything under an oc- class', () => {
    const names = [TAB_ROW_ATTRIBUTE, ...CHILD_MARKERS.map((marker) => marker.attribute)];
    for (const name of names) expect(name).toMatch(/^data-oc-[a-z-]+$/);
  });

  it('add no oc- class to Codeforces elements', () => {
    document.body.innerHTML =
      '<div id="body"><br><div><div id="sidebar"><div class="roundbox"><div class="personal-sidebar"></div></div></div>' +
      '<div id="pageContent"><div class="second-level-menu"></div><div><span class="notice small"></span></div></div></div></div>';
    for (const adapter of [tabRowLayout, childMarkers]) adaptAll(adapter);
    const ownClasses = [...document.body.querySelectorAll('*')].flatMap((element) =>
      [...element.classList].filter((name) => name.startsWith('oc-')),
    );
    expect(ownClasses).toEqual([]);
    expect(document.querySelectorAll('[data-oc-tab-row], [data-oc-personal-box]')).toHaveLength(2);
  });
});
