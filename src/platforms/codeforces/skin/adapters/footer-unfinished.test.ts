import { readFileSync } from 'node:fs';

import { footerFinished, footerUnfinished } from './footer-unfinished';

const isHidden = (): boolean => document.querySelector('#footer[data-oc-footer-unfinished]') !== null;
const parse = (rest: string): HTMLElement => {
  vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
  document.body.innerHTML = `<div id="footer"><div>(c) Copyright</div>${rest}</div>`;
  const footer = document.querySelector<HTMLElement>('#footer')!;
  footerUnfinished.adapt(footer);
  return footer;
};

afterEach(() => {
  vi.restoreAllMocks();
});

it('shows the line once its logo is parsed', () => {
  const footer = parse('');
  expect(isHidden()).toBe(true);
  footer.insertAdjacentHTML('beforeend', '<div><a><img alt="Telegram"></a></div>');
  footerFinished.adapt(footer.querySelector('img')!);
  expect(isHidden()).toBe(false);
});

it('shows a footer without a logo at the end of the page', () => {
  parse('<div>The only programming contests Web 2.0 platform</div>');
  document.dispatchEvent(new Event('DOMContentLoaded'));
  expect(isHidden()).toBe(false);
});

it('hides nothing of a whole footer or on a page that is ready', () => {
  parse('<div><img alt="Telegram"></div>');
  expect(isHidden()).toBe(false);
  vi.restoreAllMocks();
  footerUnfinished.adapt(document.querySelector<HTMLElement>('#footer')!);
  expect(isHidden()).toBe(false);
});

it('hides every item of an unfinished line: no rule after it gives one a display', () => {
  const css = readFileSync('src/platforms/codeforces/skin/kit/footer.css', 'utf8');
  const afterHiding = css.split(':--oc-footer-line-unfinished {')[1]!.split('}').slice(1).join('}');
  expect(afterHiding).not.toContain('display:');
});
