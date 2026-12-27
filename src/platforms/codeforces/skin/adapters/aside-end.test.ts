import { asideShape } from './aside-blocks';
import { asideEnd } from './aside-end';

const box = (caption: string, body = 'Words'): string =>
  `<div class="roundbox sidebox"><div class="caption titled">→ ${caption}<div class="top-links"></div></div>${body}</div>`;
const STREAMS = box('Streams', '<div class="_StreamsSidebarFrame_frame"></div>');
const RECENT = box('Recent actions', '<div class="recent-actions"></div>');

function open(path: string, aside: string): Element {
  history.replaceState(null, '', path);
  document.body.innerHTML = `<div id="body"><div><div id="sidebar">${aside}</div><div id="pageContent"></div></div></div>`;
  asideShape.adapt(document.querySelector<HTMLElement>('#body')!);
  asideShape.adapt(document.querySelector<HTMLElement>('#pageContent')!);
  if (asideEnd.matches?.(new URL(location.href)))
    for (const part of document.querySelectorAll<HTMLElement>(asideEnd.selector)) asideEnd.adapt(part);
  return document.querySelector('#body')!;
}
const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.oc-end-row')];

describe('a page without an aside column', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it.each(['', STREAMS, RECENT + STREAMS, box('Lab survey')])('has none whatever Codeforces sends', (aside) => {
    for (const path of ['/profile/tourist', '/friends'])
      expect(open(path, aside).hasAttribute('data-oc-aside-empty')).toBe(true);
  });

  it('knows it before the aside is parsed', () => {
    history.replaceState(null, '', '/friends');
    document.body.innerHTML = '<div id="body"></div>';
    const body = document.querySelector<HTMLElement>('#body')!;
    asideShape.adapt(body);
    expect(body.hasAttribute('data-oc-aside-empty')).toBe(true);
  });

  it('puts an unknown box at its end, closed under a row with its name', () => {
    open('/friends', STREAMS + box('Lab survey') + '<script></script><form>token</form>');
    const [row, ...others] = rows();
    expect(others).toEqual([]);
    expect(row?.textContent).toBe('Lab survey');
    expect(row?.getAttribute('aria-expanded')).toBe('false');
    const survey = row?.nextElementSibling;
    expect(survey?.hasAttribute('data-oc-open')).toBe(false);
    row?.click();
    expect(row?.getAttribute('aria-expanded')).toBe('true');
    expect(survey?.hasAttribute('data-oc-open')).toBe(true);
  });

  it('names a box without a title, and puts everything back for Classic', () => {
    open('/friends', '<div class="roundbox sidebox">Words</div>');
    expect(rows()[0]?.textContent).toBe('More from Codeforces');
    asideEnd.revert?.(document.querySelector<HTMLElement>('.sidebox')!);
    expect(document.querySelector('#sidebar')?.innerHTML).toBe('<div class="roundbox sidebox">Words</div>');
    expect(document.querySelector('#sidebar')?.hasAttribute('data-oc-aside-end')).toBe(false);
  });
});

describe('a page with an aside column', () => {
  it('keeps an unknown box in the column, and Streams on home only', () => {
    const body = open('/contests', STREAMS + box('Lab survey'));
    expect(body.hasAttribute('data-oc-aside-empty')).toBe(false);
    expect(rows()).toEqual([]);
    expect([...document.querySelectorAll('.sidebox')].map((one) => one.hasAttribute('data-oc-aside-off'))).toEqual([
      true,
      false,
    ]);
    open('/', STREAMS);
    expect(document.querySelector('.sidebox')?.hasAttribute('data-oc-aside-off')).toBe(false);
  });
});
