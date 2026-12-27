import { homePostSearch } from './home-post-search';

const CONTESTS = `<div class="sidebox" id="contests"><div class="caption"></div><div><div><span class="contest-state-phase">Before contest</span></div></div></div>`;
const OTHER = '<div class="sidebox" id="other"></div>';

function open(aside: string): HTMLElement {
  document.body.innerHTML = `<div id="sidebar">${aside}</div><div id="pageContent"></div>`;
  for (const part of document.querySelectorAll<HTMLElement>(homePostSearch.selector)) homePostSearch.adapt(part);
  return document.querySelector<HTMLElement>('#sidebar')!;
}
const order = (aside: Element): string[] => [...aside.children].map((part) => part.id || part.className);

describe('the search of posts on home', () => {
  it('stands directly below the contests, once', () => {
    expect(order(open(OTHER + CONTESTS))).toEqual(['other', 'contests', 'oc oc-post-search']);
    expect(document.querySelectorAll('.oc-post-search')).toHaveLength(1);
  });

  it('comes first when no contest is ahead', () => {
    expect(order(open(OTHER))).toEqual(['oc oc-post-search', 'other']);
  });

  it("sends the query to Codeforces' search page", () => {
    const form = open(CONTESTS).querySelector('form')!;
    expect(form.getAttribute('action')).toBe('/search');
    expect(form.method).toBe('get');
    expect(form.querySelector('input')?.name).toBe('query');
  });

  it('is on home only, and goes with the look', () => {
    const on = (path: string): boolean => homePostSearch.matches!(new URL(path, 'https://codeforces.com'));
    expect(['/', '/profile/tourist', '/contests', '/search?query=dp'].map(on)).toEqual([true, false, false, false]);
    const aside = open(OTHER);
    homePostSearch.revert!(document.querySelector<HTMLElement>('#pageContent')!);
    expect(order(aside)).toEqual(['other']);
  });
});
