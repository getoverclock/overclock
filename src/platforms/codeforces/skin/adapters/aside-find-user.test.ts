import { isPaletteFindingPeople, startPalettePeopleSearch } from '@/platforms/codeforces/palette-people-search';
import { saveSettings } from '@/settings/settings';

import { asideBlocks, asideFindUser, asideShape } from './aside-blocks';

/** A page whose only box is "Find user", as a problem set gives it to an account without the other boxes. */
function drawPage(): { box: Element; body: Element; form: HTMLElement } {
  document.body.innerHTML = `<div id="body"><div><div id="sidebar"><div class="roundbox sidebox">
    <div class="caption titled">→ Find user</div><form class="handleForm"></form></div></div>
    <div id="pageContent"></div></div></div>`;
  const form = document.querySelector<HTMLElement>(asideFindUser.selector);
  const content = document.querySelector<HTMLElement>('#pageContent');
  const [box, body] = [document.querySelector('.sidebox'), document.querySelector('#body')];
  if (!form || !content || !box || !body) throw new Error('no page');
  expect(form.matches(asideBlocks.selector)).toBe(true);
  asideBlocks.adapt(form);
  asideFindUser.adapt(form);
  asideShape.adapt(content);
  return { box, body, form };
}

const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('"Find user" in the aside', () => {
  beforeEach(async () => {
    localStorage.clear();
    await saveSettings({ palette: true });
    startPalettePeopleSearch();
    await settled();
  });

  it('goes from every aside while the palette finds people, and leaves no empty column', () => {
    const { box, body } = drawPage();
    expect(box.getAttribute('data-oc-aside-off')).toBe('always');
    expect(box.getAttribute('data-oc-aside-block')).toBe('find-user');
    expect(body.hasAttribute('data-oc-aside-empty')).toBe(true);
  });

  it('comes back when the palette is switched off, on the open page and before the first paint of the next', async () => {
    const { box, body } = drawPage();
    await saveSettings({ palette: false });
    await settled();
    expect(box.hasAttribute('data-oc-aside-off')).toBe(false);
    expect(body.hasAttribute('data-oc-aside-empty')).toBe(false);

    await saveSettings({ palette: true });
    await settled();
    expect(box.getAttribute('data-oc-aside-off')).toBe('always');

    localStorage.setItem('oc-palette-off', '1');
    startPalettePeopleSearch();
    expect(isPaletteFindingPeople()).toBe(false);
  });

  it('is left alone once the page is drawn as Codeforces draws it', async () => {
    const { box, form } = drawPage();
    asideBlocks.revert?.(form);
    asideFindUser.revert?.(form);
    await saveSettings({ palette: false });
    await saveSettings({ palette: true });
    await settled();
    expect([...box.attributes].map(({ name }) => name)).toEqual(['class']);
  });
});
