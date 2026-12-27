import { asideActions, asideActionsMore, showActivity } from './aside-actions';

const HANDLE = '<a href="/profile/ada" title="Expert ada" class="rated-user user-blue">ada</a>';
const POST = '<a href="/blog/entry/7">How to read a <b>long</b> title</a>';
const COMMENT = '<img alt="New comment(s)" title="New comment(s)" src="/images/icons/comment-12x12.png">';
const OLD = '<img alt="Necropost" title="Necropost" src="/images/icons/hourglass.png">';

const home = (row: string): string =>
  `<div class="recent-actions"><ul><li><div id="row" style="font-size:0.9em;">${row}</div></li></ul></div>`;
const edu = (row: string): string =>
  `<div class="_EduRecentActionsSidebarFrame_entry"><div id="row" class="_EduRecentActionCommentEntryFrame_comment">${row}</div></div>`;

function draw(box: string): HTMLElement {
  document.body.innerHTML = `<div id="sidebar"><div class="roundbox sidebox">${box}</div></div>`;
  const entry = document.querySelector<HTMLElement>(asideActions.selector);
  if (!entry) throw new Error('no entry');
  asideActions.adapt(entry);
  return entry;
}

const part = (entry: Element, name: string): Element => {
  const cell = entry.querySelector(`:scope > .oc-aside-action__${name}`);
  if (!cell) throw new Error(`no ${name}`);
  return cell;
};
const titleOf = (entry: Element): Element | null => entry.querySelector(':scope > a');
const hrefs = (holder: Element): (string | null)[] =>
  [...holder.querySelectorAll('a')].map((link) => link.getAttribute('href'));

afterEach(() => {
  showActivity(new Map());
});

describe('asideActions', () => {
  it('puts what happened first, then the title, the handle, the count and the time, with no arrow', () => {
    const entry = draw(home(`${HANDLE} &rarr; ${POST}&nbsp;&nbsp;${COMMENT} ${OLD}`));
    expect([...entry.childNodes].map((node) => (node as Element).className || node.nodeName)).toEqual([
      'oc-aside-action__icon',
      'A',
      'oc-aside-action__by',
      'oc-aside-action__new',
      'oc-aside-action__time',
    ]);
    expect(titleOf(entry)?.getAttribute('href')).toBe('/blog/entry/7');
    expect(titleOf(entry)?.getAttribute('title')).toBe('How to read a long title');
    expect(hrefs(part(entry, 'by'))).toEqual(['/profile/ada']);
    expect(entry.textContent).not.toMatch(/[→\u00a0]/);
  });

  it('shows one icon, the most telling one', () => {
    const marks = draw(home(`${HANDLE} &rarr; ${POST} ${COMMENT} ${OLD}`)).querySelectorAll('.oc-aside-action__mark');
    expect([...marks].map((mark) => mark.getAttribute('aria-label'))).toEqual(['New comment on an old post']);
  });

  it('makes the lesson the title of an Edu entry, with the course after the handle', () => {
    const course = '<a href="/edu/course/2">Pilot course</a>';
    const lesson = '<a href="/edu/course/2/lesson/4#comment-1">Segment Tree, part 1</a>';
    const entry = draw(edu(`${HANDLE} &rarr; ${course} &rarr; ${lesson}`));
    expect(titleOf(entry)?.textContent).toBe('Segment Tree, part 1');
    expect(hrefs(part(entry, 'by'))).toEqual(['/profile/ada', '/edu/course/2']);
    expect(entry.textContent).not.toContain('→');
  });

  it('keeps the link of a mark and names the picture inside it', () => {
    const entry = draw(home(`${HANDLE} &rarr; ${POST} <a href="/blog/entry/7#comment-9">${COMMENT}</a>`));
    const link = part(entry, 'icon').querySelector('a[href$="#comment-9"]');
    expect(link?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('New comments');
  });

  it('keeps the friend star with the handle, before and after', () => {
    const entry = draw(home(`${HANDLE}<oc-friend-mark></oc-friend-mark> &rarr; ${POST}`));
    const user = entry.querySelector('.rated-user');
    expect(user?.nextElementSibling?.localName).toBe('oc-friend-mark');
    asideActions.revert?.(entry);
    expect(user?.nextElementSibling?.localName).toBe('oc-friend-mark');
    expect(entry.querySelectorAll('oc-friend-mark')).toHaveLength(1);
  });

  it('writes the time and the new comments of the post once they are known', () => {
    const entry = draw(home(`${HANDLE} &rarr; ${POST} ${COMMENT}`));
    expect(part(entry, 'time').textContent).toBe('');
    const newestAt = Math.floor(Date.now() / 1000) - 240;
    showActivity(new Map([[7, { newestAt, newComments: 3 }]]));
    expect([part(entry, 'new').textContent, part(entry, 'time').textContent]).toEqual(['3 new', '4m']);
    expect(entry.hasAttribute('data-oc-new')).toBe(true);
    showActivity(new Map([[7, { newestAt, newComments: 0 }]]));
    expect([part(entry, 'new').textContent, entry.hasAttribute('data-oc-new')]).toEqual(['', false]);
  });

  it.each([
    ['a post', home(`${HANDLE} &rarr; ${POST}&nbsp;&nbsp;${COMMENT} ${OLD}`)],
    ['a mark with a link', home(`${HANDLE} &rarr; ${POST} <a href="/blog/entry/7#comment-9">${COMMENT}</a>`)],
  ])("moves the site's own nodes and puts every one back: %s", (_name, box) => {
    const entry = draw(box);
    asideActions.revert?.(entry);
    const native = document.body.innerHTML;
    const nodes = [...entry.querySelectorAll('*')];
    asideActions.adapt(entry);
    expect(nodes.every((node) => entry.contains(node))).toBe(true);
    asideActions.revert?.(entry);
    expect(document.body.innerHTML).toBe(native);
    expect(entry.textContent).toContain('→');
  });

  it('leaves an entry without a title alone', () => {
    const entry = draw(home(`${HANDLE} joined`));
    expect(entry.hasAttribute('data-oc-aside-action')).toBe(false);
    expect(entry.textContent).toBe('ada joined');
  });
});

describe('asideActionsMore', () => {
  function drawList(count: number): HTMLElement {
    const rows = Array.from(
      { length: count },
      (_, i) => `<li><div>${HANDLE} &rarr; <a href="/blog/entry/${String(i + 1)}">Post</a> ${COMMENT}</div></li>`,
    );
    document.body.innerHTML = `<div id="sidebar"><div class="roundbox sidebox"><div class="recent-actions"><ul>${rows.join('')}</ul></div></div></div>`;
    for (const entry of document.querySelectorAll<HTMLElement>(asideActions.selector)) asideActions.adapt(entry);
    const list = document.querySelector<HTMLElement>(asideActionsMore.selector);
    if (!list) throw new Error('no list');
    asideActionsMore.adapt(list);
    return list;
  }
  const drawnRows = (): number => document.querySelectorAll('[data-oc-aside-action]').length;

  it('draws ten rows, and the others with their times on a press', () => {
    const list = drawList(25);
    const button = list.querySelector<HTMLButtonElement>('.oc-aside-more');
    expect([button?.textContent, drawnRows()]).toEqual(['Show 15 more', 10]);
    showActivity(new Map([[25, { newestAt: Math.floor(Date.now() / 1000) - 120, newComments: 1 }]]));
    button?.click();
    expect(drawnRows()).toBe(25);
    expect(list.hasAttribute('data-oc-short-list')).toBe(false);
    expect(list.querySelector('.oc-aside-more')).toBeNull();
    expect(list.querySelector('li:last-child .oc-aside-action__time')?.textContent).toBe('2m');
  });

  it('adds no button to a short list, and leaves nothing behind', () => {
    expect(drawList(10).querySelector('.oc-aside-more')).toBeNull();
    const list = drawList(12);
    asideActionsMore.revert?.(list);
    expect(list.querySelector('.oc-aside-more')).toBeNull();
    expect(list.hasAttribute('data-oc-short-list')).toBe(false);
  });
});
