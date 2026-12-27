import { ASIDE_WAITS_ATTRIBUTE, asideWait } from './aside-wait';

function parse(shell: string, ...ids: string[]): void {
  document.body.innerHTML = `<div id="body" ${shell}><div></div></div>`;
  for (const id of ids) {
    const part = document.createElement('div');
    part.id = id;
    document.querySelector(id === 'footer' ? '#body' : '#body > div')!.append(part);
    if (part.matches(asideWait.selector)) asideWait.adapt(part);
  }
}
const waits = () => document.querySelector('#sidebar')!.hasAttribute(ASIDE_WAITS_ATTRIBUTE);
const waitsFor = () => document.querySelector('#sidebar')!.getAttribute(ASIDE_WAITS_ATTRIBUTE);

describe('asideWait', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('waits only for its place once the content starts, and still at the footer, where tables may grow', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    parse('', 'sidebar');
    expect(waitsFor()).toBe('');
    parse('', 'sidebar', 'pageContent');
    expect(waitsFor()).toBe('place');
    parse('data-oc-shell="read"', 'sidebar', 'pageContent');
    expect(waitsFor()).toBe('reading-place');
    parse('', 'sidebar', 'pageContent', 'footer');
    expect(waitsFor()).toBe('place');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(waits()).toBe(false);
  });

  it.each([
    ['', 'place'],
    ['data-oc-shell="read"', 'reading-place'],
    ['data-oc-shell="full"', ''],
  ])('waits for its place when it arrives in one piece with the content, in the shell "%s"', (shell, waited) => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    document.body.innerHTML = `<div id="body" ${shell}><div id="sidebar"></div><div id="pageContent"></div></div>`;
    for (const part of document.querySelectorAll<HTMLElement>('#sidebar, #pageContent')) asideWait.adapt(part);
    expect(waitsFor()).toBe(waited);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(waits()).toBe(false);
  });

  it('draws an aside under a table of the whole width at the end of parsing', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    parse('data-oc-shell="full"', 'sidebar', 'pageContent');
    expect(waitsFor()).toBe('');
    parse('data-oc-shell="full"', 'sidebar', 'pageContent', 'footer');
    expect(waitsFor()).toBe('');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(waits()).toBe(false);
  });

  it('draws the aside at the end of parsing whatever the page holds, and never hides it later', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    parse('', 'sidebar');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(waits()).toBe(false);
    vi.restoreAllMocks();
    parse('', 'sidebar');
    expect(waits()).toBe(false);
  });
});
