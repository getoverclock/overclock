import { keepRest, nativeLineRest, nativeRest } from './native-rest';

const adapt = (html: string): HTMLElement => {
  document.body.innerHTML = html;
  for (const adapter of [nativeRest, nativeLineRest])
    for (const box of document.querySelectorAll<HTMLElement>(adapter.selector)) adapter.adapt(box);
  return document.body;
};
const hasRest = (selector: string): boolean => document.querySelector(selector)?.hasAttribute('data-oc-rest') ?? false;

const STAR = '<img class="toggle-favourite add-favourite" title="Add to favourites" src="star.png">';

describe('nativeRest', () => {
  afterEach(() => {
    for (const box of document.querySelectorAll<HTMLElement>(nativeRest.selector)) nativeRest.revert?.(box);
  });

  it('keeps the star of a post, which stands in an element without a name', () => {
    adapt(
      `<div class="topic"><div class="roundbox meta"><span style="top: 1px"><span>${STAR}</span></span><span>&nbsp;</span></div></div>`,
    );
    expect(hasRest('.meta > span')).toBe(true);
    expect(hasRest('.meta > span + span')).toBe(false);
  });

  it('lets a tab row go that holds links alone, and keeps a message of the site in it', () => {
    const tabs = (more = ''): string =>
      `<div id="pageContent"><div class="second-level-menu"><ul class="second-level-menu-list"><li><a href="/x">Problems</a></li></ul>${more}</div></div>`;
    adapt(tabs());
    expect(hasRest('.second-level-menu')).toBe(false);
    adapt(tabs('<b>Read only until 12:00</b>'));
    expect(hasRest('.second-level-menu')).toBe(true);
    expect(document.querySelector('ul')?.hasAttribute('data-oc-covered')).toBe(true);
    expect(document.querySelector('b')?.hasAttribute('data-oc-covered')).toBe(false);
  });

  it('sees a message that the site adds later, and its end', async () => {
    adapt(
      '<div class="roundbox menu-box"><ul class="menu-list main-menu-list"><li><a href="/">Home</a></li></ul></div>',
    );
    const menu = document.querySelector('.menu-box');
    const message = document.createElement('p');
    message.textContent = 'Codeforces goes down in 5 minutes';
    menu?.append(message);
    await vi.waitFor(() => {
      expect(hasRest('.menu-box')).toBe(true);
    });
    message.style.display = 'none';
    await vi.waitFor(() => {
      expect(hasRest('.menu-box')).toBe(false);
    });
  });

  it('takes its marks back', () => {
    const before = `<div class="topic"><div class="roundbox meta"><span><b>Draft</b></span></div></div>`;
    adapt(before);
    for (const box of document.querySelectorAll<HTMLElement>(nativeRest.selector)) nativeRest.revert?.(box);
    expect(document.body.innerHTML).toBe(before);
  });
});

describe('nativeLineRest', () => {
  const HEAD =
    '<div class="topic"><div class="info">By <a class="rated-user" href="/profile/a">a</a>, <a href="/topic/1/en8">history</a>, <span class="format-humantime">3 weeks ago</span>, draft</div></div>';

  it('keeps the words and links of a post head that the kit does not know', () => {
    const page = adapt(HEAD);
    const loose = [...page.querySelectorAll('[data-oc-rest-loose]')].map((part) => part.textContent.replace(/^, /, ''));
    expect(loose).toEqual(['history', 'draft']);
  });

  it('puts the line back as it was', () => {
    adapt(HEAD);
    for (const line of document.querySelectorAll<HTMLElement>(nativeLineRest.selector)) nativeLineRest.revert?.(line);
    expect(document.body.innerHTML).toBe(HEAD);
  });
});

describe('keepRest', () => {
  it('counts a field and an element with a tooltip as content, and hidden parts as nothing', () => {
    const box = document.createElement('div');
    box.innerHTML = '<input type="hidden" value="x"><span style="display: none">later</span><br>';
    expect(keepRest(box, '.known')).toBe(false);
    box.innerHTML = '<i title="How to write a filter"></i>';
    expect(keepRest(box, '.known')).toBe(true);
    box.innerHTML = '<div class="known"><input></div>';
    expect(keepRest(box, '.known')).toBe(false);
  });
});

it('changes nothing on a second run, and does not answer its own marks', () => {
  document.body.innerHTML =
    '<div id="box"><p><a href="/a">known</a></p><p>A message <b>of the site</b></p><p><a href="/b">known</a> and more</p></div>';
  const box = document.querySelector('#box')!;
  keepRest(box, 'a');
  const first = box.outerHTML;
  const changes = new MutationObserver(() => undefined);
  changes.observe(box, { childList: true, subtree: true, attributes: true, characterData: true });
  keepRest(box, 'a');
  expect(changes.takeRecords()).toEqual([]);
  expect(box.outerHTML).toBe(first);
  changes.disconnect();
});
