import { mountPageHead } from './page-head';

const frame = (): HTMLElement | null => document.querySelector<HTMLElement>('#body > div');

function page(tabs: string): void {
  document.body.innerHTML = `<div id="body"><div><div id="sidebar"></div><div id="pageContent">${tabs}</div></div></div>`;
}

describe('the page head row', () => {
  it('takes the line the kit keeps for it', () => {
    page('<div class="second-level-menu"><ul class="second-level-menu-list"><li><a href="/x/a">A</a></li></ul></div>');
    mountPageHead();
    expect(frame()?.firstElementChild?.className).toBe('oc-head');
    expect(frame()?.hasAttribute('data-oc-no-head')).toBe(false);
  });

  it('names the course on an Edu course page, under a link to the list of courses', () => {
    history.replaceState(null, '', '/edu/course/2');
    page('');
    document.body.insertAdjacentHTML(
      'afterbegin',
      '<ul class="main-menu-list"><li class="current"><a href="/edu/courses"><span>Edu</span></a></li></ul>',
    );
    document
      .querySelector('#sidebar')
      ?.insertAdjacentHTML(
        'beforeend',
        '<div class="_EduCourseAboutSidebarFrame_name">\nPilot course\n<style>a {}</style><span>12</span></div>',
      );
    mountPageHead();
    history.replaceState(null, '', '/');
    expect(document.querySelector('.oc-head__title')?.textContent).toBe('Pilot course');
    const path = document.querySelector('.oc-head__path');
    expect(path?.textContent).toBe('Edu');
    expect(path?.getAttribute('href')).toBe('/edu/courses');
  });

  it.each([
    ['/contests/2299,2300', 'Contests'],
    ['/contests/tourist', 'Profile'],
  ])('says for %s: %s', (path, title) => {
    history.replaceState(null, '', path);
    page('');
    mountPageHead();
    history.replaceState(null, '', '/');
    expect(document.querySelector('.oc-head__title')?.textContent).toBe(title);
  });

  it('gives that line back on a page with neither a title nor tabs', () => {
    page('');
    mountPageHead();
    expect(document.querySelector('.oc-head')).toBeNull();
    expect(frame()?.hasAttribute('data-oc-no-head')).toBe(true);
  });
});
