import { cutTextTips } from './cut-text-tips';

function page(title = ''): { body: HTMLElement; line: HTMLElement; link: HTMLElement } {
  document.body.innerHTML = `<div id="body"><div style="text-overflow: ellipsis"${title && ` title="${title}"`}>
    <a href="/x">A long  name</a></div></div>`;
  const body = document.querySelector<HTMLElement>('#body')!;
  const line = body.querySelector('div')!;
  Object.defineProperty(line, 'clientWidth', { value: 40, configurable: true });
  Object.defineProperty(line, 'scrollWidth', { value: 90, configurable: true });
  cutTextTips.adapt(body);
  return { body, line, link: line.querySelector('a')! };
}
const point = (element: Element): boolean => element.dispatchEvent(new Event('pointerover', { bubbles: true }));

afterEach(() => {
  const body = document.querySelector<HTMLElement>('#body');
  if (body) cutTextTips.revert?.(body);
});

describe('cutTextTips', () => {
  it('says a cut text in full, and stops once it fits', () => {
    const { line, link } = page();
    point(link);
    expect(line.title).toBe('A long name');
    Object.defineProperty(line, 'scrollWidth', { value: 40 });
    point(link);
    expect(line.hasAttribute('title')).toBe(false);
  });

  it('keeps a tooltip that says the text, and puts the text before one that does not', () => {
    const said = page('A long name, and more');
    point(said.link);
    expect(said.line.title).toBe('A long name, and more');
    const { body, line, link } = page('Group description');
    point(link);
    point(link);
    expect(line.title).toBe('A long name\nGroup description');
    cutTextTips.revert?.(body);
    expect(line.title).toBe('Group description');
  });

  it('leaves nothing behind in a look without it', () => {
    const { body, line, link } = page();
    point(link);
    cutTextTips.revert?.(body);
    expect(line.hasAttribute('title')).toBe(false);
    point(link);
    expect(line.hasAttribute('title')).toBe(false);
  });
});
